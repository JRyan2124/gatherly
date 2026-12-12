begin;
create table public.gatherly_charges (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(trim(title)) between 1 and 120),
 due date, cents integer not null check(cents between 1 and 100000000),
 created_by uuid not null references public.gatherly_members(id)
);
create table public.gatherly_dues (
 id uuid primary key default gen_random_uuid(),
 charge_id uuid not null references public.gatherly_charges(id),
 member_id uuid not null references public.gatherly_members(id),
 unique(charge_id,member_id)
);
create table public.gatherly_payments (
 id uuid primary key default gen_random_uuid(),
 payer uuid not null references public.gatherly_members(id),
 reference text unique not null check(reference ~ '^[A-Z0-9]{6,40}$'),
 paid_on date not null,
 cents integer not null check(cents between 1 and 100000000),
 status text not null default 'Pending' check(status in ('Pending','Verified','Rejected','Reversed')),
 receipt text not null check(length(receipt)<=1398104 and receipt ~ '^[A-Za-z0-9+/]+={0,2}$'),
 photo_type text not null check(photo_type in ('image/jpeg','image/png','image/webp')),
 reviewed_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.gatherly_allocations (
 payment_id uuid not null references public.gatherly_payments(id),
 due_id uuid not null references public.gatherly_dues(id),
 cents integer not null check(cents between 1 and 100000000),
 primary key(payment_id,due_id)
);
create table public.gatherly_payment_audit (
 id uuid primary key default gen_random_uuid(),
 payment_id uuid not null references public.gatherly_payments(id),
 reviewer uuid not null references public.gatherly_members(id),
 action text not null,
 note text not null check(char_length(trim(note)) between 1 and 500),
 recorded_at timestamptz not null default now()
);
alter table public.gatherly_charges enable row level security;
alter table public.gatherly_dues enable row level security;
alter table public.gatherly_payments enable row level security;
alter table public.gatherly_allocations enable row level security;
alter table public.gatherly_payment_audit enable row level security;
revoke all on public.gatherly_charges,public.gatherly_dues,public.gatherly_payments,public.gatherly_allocations,public.gatherly_payment_audit from anon,authenticated;

create function public.gatherly_finance_charge(label text, amount integer, deadline date, beneficiary uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare charge uuid; assigned integer;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 insert into public.gatherly_charges(title,cents,due,created_by) values(trim(label),amount,deadline,auth.uid()) returning id into charge;
 insert into public.gatherly_dues(charge_id,member_id)
 select charge,id from public.gatherly_members where state='active' and (beneficiary is null or id=beneficiary);
 get diagnostics assigned=row_count;
 if assigned=0 then raise exception 'No active beneficiaries'; end if;
 return assigned;
end;
$$;

create function public.gatherly_finance_submit(ref text, paid_date date, amount integer, image text, mime text, allocations jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare payment uuid; claimed bigint; entries integer; distinct_entries integer;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if jsonb_typeof(allocations) is distinct from 'array' or paid_date is null
   or paid_date > timezone('Asia/Manila',now())::date or amount is null or amount not between 1 and 100000000
 then return 'invalid'; end if;
 select count(*),count(distinct x.due_id),sum(x.cents) into entries,distinct_entries,claimed
 from jsonb_to_recordset(allocations) x(due_id uuid,cents integer);
 if entries not between 1 and 30 or entries<>distinct_entries or claimed is distinct from amount::bigint
   or exists(select 1 from jsonb_to_recordset(allocations) x(due_id uuid,cents integer)
    left join public.gatherly_dues d on d.id=x.due_id
    left join public.gatherly_members m on m.id=d.member_id
    where d.id is null or m.state<>'active' or x.cents is null or x.cents<=0)
 then return 'invalid'; end if;
 perform pg_advisory_xact_lock(23876501);
 if exists(select 1 from jsonb_to_recordset(allocations) x(due_id uuid,cents integer)
  join public.gatherly_dues d on d.id=x.due_id join public.gatherly_charges c on c.id=d.charge_id
  where x.cents > c.cents - coalesce((select sum(a.cents) from public.gatherly_allocations a
   join public.gatherly_payments p on p.id=a.payment_id where a.due_id=d.id and p.status='Verified'),0))
 then return 'exceeds'; end if;
 insert into public.gatherly_payments(payer,reference,paid_on,cents,receipt,photo_type)
 values(auth.uid(),regexp_replace(upper(ref),'[^A-Z0-9]','','g'),paid_date,amount,image,mime)
 on conflict(reference) do nothing returning id into payment;
 if payment is null then return 'duplicate'; end if;
 insert into public.gatherly_allocations(payment_id,due_id,cents)
 select payment,x.due_id,x.cents from jsonb_to_recordset(allocations) x(due_id uuid,cents integer);
 return 'saved';
end;
$$;

create function public.gatherly_finance_review(target uuid, outcome text, note text) returns text
language plpgsql security definer set search_path='' as $$
declare existing text;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if outcome is null or outcome not in ('Verified','Rejected','Reversed') or
   note is null or char_length(trim(note)) not between 1 and 500 then return 'invalid'; end if;
 perform pg_advisory_xact_lock(23876501);
 select status into existing from public.gatherly_payments where id=target;
 if not found then return 'missing'; end if;
 if existing=outcome then return 'saved'; end if;
 if not ((existing='Pending' and outcome in ('Verified','Rejected')) or
   (existing='Verified' and outcome='Reversed')) then return 'conflict'; end if;
 if outcome='Verified' and exists(select 1 from public.gatherly_allocations incoming
  join public.gatherly_dues d on d.id=incoming.due_id join public.gatherly_charges c on c.id=d.charge_id
  where incoming.payment_id=target and incoming.cents > c.cents - coalesce(
   (select sum(a.cents) from public.gatherly_allocations a join public.gatherly_payments p on p.id=a.payment_id
    where a.due_id=d.id and p.status='Verified'),0)) then return 'exceeds'; end if;
 update public.gatherly_payments set status=outcome,reviewed_at=now() where id=target;
 insert into public.gatherly_payment_audit(payment_id,reviewer,action,note) values(target,auth.uid(),outcome,trim(note));
 return 'saved';
end;
$$;

create function public.gatherly_finance_receipt(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('photo',p.receipt,'photo_type',p.photo_type)
 from public.gatherly_payments p where p.id=target and public.gatherly_active()
 and (p.payer=auth.uid() or public.gatherly_is_admin());
$$;

create function public.gatherly_finance_read(code uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare is_admin boolean := public.gatherly_is_admin();
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'dues',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'title',c.title,'cents',c.cents,'due',c.due,
  'member',case when is_admin then m.name end,'own',d.member_id=auth.uid(),
  'credited',coalesce((select sum(a.cents) from public.gatherly_allocations a join public.gatherly_payments p on p.id=a.payment_id where a.due_id=d.id and p.status='Verified'),0),
  'pending',coalesce((select sum(a.cents) from public.gatherly_allocations a join public.gatherly_payments p on p.id=a.payment_id where a.due_id=d.id and p.status='Pending'),0))
  order by c.due nulls last,c.title,d.id)
 from public.gatherly_dues d join public.gatherly_charges c on c.id=d.charge_id
 join public.gatherly_members m on m.id=d.member_id where is_admin or d.member_id=auth.uid() or d.id=code),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'reference',case when is_admin or p.payer=auth.uid() then p.reference end,
  'status',p.status,'cents',case when is_admin or p.payer=auth.uid() then p.cents else
    (select sum(a.cents) from public.gatherly_allocations a join public.gatherly_dues d on d.id=a.due_id where a.payment_id=p.id and d.member_id=auth.uid()) end,
  'payer',case when is_admin or p.payer=auth.uid() then m.name end,'paid_on',p.paid_on,
  'receipt_available',is_admin or p.payer=auth.uid(),
  'allocations',(select jsonb_agg(jsonb_build_object('title',c.title,'cents',a.cents,'member',case when is_admin then b.name end))
    from public.gatherly_allocations a join public.gatherly_dues d on d.id=a.due_id join public.gatherly_charges c on c.id=d.charge_id
    join public.gatherly_members b on b.id=d.member_id where a.payment_id=p.id and (is_admin or p.payer=auth.uid() or d.member_id=auth.uid())),
  'note',case when is_admin or p.payer=auth.uid() then
   (select n.note from public.gatherly_payment_audit n where n.payment_id=p.id order by n.recorded_at desc limit 1) end)
   order by p.created_at desc,p.id)
 from public.gatherly_payments p join public.gatherly_members m on m.id=p.payer
 where is_admin or p.payer=auth.uid() or exists(select 1 from public.gatherly_allocations a
  join public.gatherly_dues d on d.id=a.due_id where a.payment_id=p.id and d.member_id=auth.uid())),'[]'::jsonb));
end;
$$;

revoke all on function public.gatherly_finance_charge(text,integer,date,uuid),
 public.gatherly_finance_submit(text,date,integer,text,text,jsonb),public.gatherly_finance_review(uuid,text,text),
 public.gatherly_finance_receipt(uuid),public.gatherly_finance_read(uuid) from public,anon;
grant execute on function public.gatherly_finance_charge(text,integer,date,uuid),
 public.gatherly_finance_submit(text,date,integer,text,text,jsonb),public.gatherly_finance_review(uuid,text,text),
 public.gatherly_finance_receipt(uuid),public.gatherly_finance_read(uuid) to authenticated;
commit;
