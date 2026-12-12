begin;
create table public.gatherly_settlements (
 id uuid primary key default gen_random_uuid(), expense_id uuid not null references public.gatherly_expenses(id),
 debtor uuid not null references public.gatherly_members(id), creditor uuid not null references public.gatherly_members(id),
 cents integer not null check(cents>0), reference text not null check(char_length(trim(reference)) between 1 and 100),
 status text not null default 'Pending' check(status in ('Pending','Confirmed','Declined')),
 created_at timestamptz not null default now(), reviewed_at timestamptz,
 check(debtor<>creditor)
);
create table public.gatherly_refunds (
 id uuid primary key default gen_random_uuid(),
 payment_id uuid not null, due_id uuid not null,
 foreign key(payment_id,due_id) references public.gatherly_allocations(payment_id,due_id),
 cents integer not null check(cents>0), 
 reason text not null check(char_length(trim(reason)) between 1 and 500),
 status text not null default 'Approved' check(status in ('Approved','Paid','Cancelled')),
 approved_by uuid not null references public.gatherly_members(id),
 created_at timestamptz not null default now(), completed_at timestamptz,
 completed_by uuid references public.gatherly_members(id),
 payout_reference text unique,
 completion_note text
);
alter table public.gatherly_settlements enable row level security;
alter table public.gatherly_refunds enable row level security;
revoke all on public.gatherly_settlements,public.gatherly_refunds from anon,authenticated;
create function public.gatherly_expense_pairs()
returns table(expense_id uuid,debtor uuid,creditor uuid,amount bigint)
language sql stable security definer set search_path='' as $$
 with deb as (select p.expense_id,p.member_id,p.owed-p.paid as amount,
    sum(p.owed-p.paid) over(partition by p.expense_id order by p.member_id) as hi
   from public.gatherly_expense_parts p where p.owed>p.paid),
 cred as (select p.expense_id,p.member_id,p.paid-p.owed as amount,
    sum(p.paid-p.owed) over(partition by p.expense_id order by p.member_id) as hi
   from public.gatherly_expense_parts p where p.paid>p.owed)
 select d.expense_id,d.member_id,c.member_id,least(d.hi,c.hi)-greatest(d.hi-d.amount,c.hi-c.amount)
 from deb d join cred c on c.expense_id=d.expense_id where least(d.hi,c.hi)>greatest(d.hi-d.amount,c.hi-c.amount);
$$;
create function public.gatherly_settlement_submit(target uuid, recipient uuid, amount integer, proof text) returns boolean
language plpgsql security definer set search_path='' as $$
declare allowed bigint;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if amount is null or amount<=0 or char_length(trim(coalesce(proof,''))) not between 1 and 100 then return false; end if;
 perform 1 from public.gatherly_expenses where id=target for update;
 select p.amount-coalesce((select sum(s.cents) from public.gatherly_settlements s
   where s.expense_id=target and s.debtor=auth.uid() and s.creditor=recipient and s.status in ('Pending','Confirmed')),0)
 into allowed from public.gatherly_expense_pairs() p where p.expense_id=target and p.debtor=auth.uid() and p.creditor=recipient;
 if allowed is null or amount>allowed then return false; end if;
 insert into public.gatherly_settlements(expense_id,debtor,creditor,cents,reference)
 values(target,auth.uid(),recipient,amount,trim(proof));
 return true;
end;
$$;
create function public.gatherly_settlement_review(target uuid, result text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if result not in ('Confirmed','Declined') then return false; end if;
 update public.gatherly_settlements set status=result,reviewed_at=now()
 where id=target and creditor=auth.uid() and status='Pending';
 return found;
end;
$$;
create function public.gatherly_settlement_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object('pairs',coalesce((select jsonb_agg(jsonb_build_object(
 'expense',e.title,'expense_id',e.id,'creditor',c.name,'creditor_id',c.id,'debtor',d.name,'outgoing',d.id=auth.uid(),
 'amount',p.amount,'confirmed',coalesce(s.confirmed,0),'pending',coalesce(s.pending,0)) order by e.spent_on desc,e.id)
 from public.gatherly_expense_pairs() p join public.gatherly_expenses e on e.id=p.expense_id
 join public.gatherly_members d on d.id=p.debtor join public.gatherly_members c on c.id=p.creditor
 left join lateral (select sum(a.cents) filter(where a.status='Confirmed') confirmed,
 sum(a.cents) filter(where a.status='Pending') pending from public.gatherly_settlements a
 where a.expense_id=p.expense_id and a.debtor=d.id and a.creditor=c.id) s on true
 where auth.uid() in (d.id,c.id)),'[]'::jsonb),
 'settlements',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'expense',e.title,'amount',s.cents,
 'reference',s.reference,'status',s.status,'can_review',s.creditor=auth.uid()) order by s.created_at desc)
 from public.gatherly_settlements s join public.gatherly_expenses e on e.id=s.expense_id
 where auth.uid() in(s.debtor,s.creditor)),'[]'::jsonb));
end;
$$;
create function public.gatherly_refund_approve(target uuid, due uuid, amount integer, explanation text) returns boolean
language plpgsql security definer set search_path='' as $$
declare available bigint;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(23876501);
 select a.cents-coalesce((select sum(r.cents) from public.gatherly_refunds r
 where r.payment_id=target and r.due_id=due and r.status<>'Cancelled'),0) into available
 from public.gatherly_allocations a join public.gatherly_payments p on p.id=a.payment_id
 where p.id=target and p.status='Verified' and a.due_id=due;
 if available is null or amount is null or amount<=0 or amount>available or
 char_length(trim(coalesce(explanation,''))) not between 1 and 500 then return false; end if;
 insert into public.gatherly_refunds(payment_id,due_id,cents,reason,approved_by)
 values(target,due,amount,trim(explanation),auth.uid());
 return true;
end;
$$;
create function public.gatherly_refund_complete(target uuid, outcome text, ref text, note text) returns boolean
language plpgsql security definer set search_path='' as $$
declare normalized text := regexp_replace(upper(coalesce(ref,'')),'[^A-Z0-9]','','g');
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if outcome not in ('Paid','Cancelled') or char_length(trim(coalesce(note,''))) not between 1 and 500 or
 (outcome='Paid' and char_length(normalized) not between 6 and 40) then return false; end if;
 perform pg_advisory_xact_lock(23876501);
 if outcome='Paid' and exists(select 1 from public.gatherly_refunds where payout_reference=normalized) then return false; end if;
 update public.gatherly_refunds r set status=outcome,payout_reference=case when outcome='Paid' then normalized end,
 completion_note=trim(note),completed_by=auth.uid(),completed_at=now()
 where r.id=target and r.status='Approved' and exists(select 1 from public.gatherly_payments p where p.id=r.payment_id and p.status='Verified');
 return found;
end;
$$;
create function public.gatherly_refund_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare admin boolean := public.gatherly_is_admin();
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object('eligible',case when admin then coalesce((select jsonb_agg(jsonb_build_object(
 'payment',p.id,'due',a.due_id,'title',c.title,'payer',m.name,'reference',p.reference,
 'amount',a.cents-coalesce(s.reserved,0)) order by p.paid_on desc,p.id,a.due_id)
 from public.gatherly_allocations a join public.gatherly_payments p on p.id=a.payment_id
 join public.gatherly_dues d on d.id=a.due_id join public.gatherly_charges c on c.id=d.charge_id
 join public.gatherly_members m on m.id=p.payer
 left join lateral(select sum(r.cents) reserved from public.gatherly_refunds r
 where r.payment_id=p.id and r.due_id=a.due_id and r.status<>'Cancelled') s on true
 where p.status='Verified' and a.cents>coalesce(s.reserved,0)),'[]'::jsonb) else '[]'::jsonb end,
 'refunds',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'cents',r.cents,
 'title',c.title,'payer',case when admin then m.name end,'reason',r.reason,'status',r.status,
 'payout_reference',case when admin or p.payer=auth.uid() then r.payout_reference end,
 'note',r.completion_note) order by r.created_at desc,r.id)
 from public.gatherly_refunds r join public.gatherly_payments p on p.id=r.payment_id
 join public.gatherly_dues d on d.id=r.due_id join public.gatherly_charges c on c.id=d.charge_id
 join public.gatherly_members m on m.id=p.payer
 where admin or p.payer=auth.uid() or d.member_id=auth.uid()),'[]'::jsonb));
end;
$$;
create function public.gatherly_refund_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status='Verified' and new.status='Reversed' and exists(select 1 from public.gatherly_refunds
 where payment_id=old.id and status in ('Approved','Paid')) then raise exception 'Payment has a refund'; end if;
 return new;
end;
$$;
create trigger gatherly_refund_guard before update of status on public.gatherly_payments
for each row execute function public.gatherly_refund_guard();
revoke all on function public.gatherly_refund_guard(),public.gatherly_expense_pairs() from public,anon,authenticated;
revoke all on function public.gatherly_settlement_submit(uuid,uuid,integer,text),public.gatherly_settlement_review(uuid,text),
 public.gatherly_settlement_read(),public.gatherly_refund_approve(uuid,uuid,integer,text),
 public.gatherly_refund_complete(uuid,text,text,text),public.gatherly_refund_read() from public,anon;
grant execute on function public.gatherly_settlement_submit(uuid,uuid,integer,text),public.gatherly_settlement_review(uuid,text),
 public.gatherly_settlement_read(),public.gatherly_refund_approve(uuid,uuid,integer,text),
 public.gatherly_refund_complete(uuid,text,text,text),public.gatherly_refund_read() to authenticated;
commit;
