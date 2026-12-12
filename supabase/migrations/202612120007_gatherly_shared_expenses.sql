begin;
create table public.gatherly_expenses (
 id uuid primary key default gen_random_uuid(),
 author uuid not null references public.gatherly_members(id),
 title text not null check(char_length(trim(title)) between 1 and 120),
 category text not null check(char_length(trim(category)) between 1 and 60),
 spent_on date not null,
 cents integer not null check(cents between 1 and 100000000),
 method text not null check(method in ('Equal','Exact','Percentage')),
 receipt text check(length(receipt)<=1398104 and receipt ~ '^[A-Za-z0-9+/]+={0,2}$'),
 mime text check(mime in ('image/jpeg','image/png','image/webp')),
 check((receipt is null)=(mime is null))
);
create table public.gatherly_expense_parts (
 expense_id uuid not null references public.gatherly_expenses(id),
 member_id uuid not null references public.gatherly_members(id),
 paid integer not null check(paid between 0 and 100000000),
 owed integer not null check(owed between 0 and 100000000),
 primary key(expense_id,member_id)
);
alter table public.gatherly_expenses enable row level security;
alter table public.gatherly_expense_parts enable row level security;
revoke all on public.gatherly_expenses,public.gatherly_expense_parts from anon,authenticated;

create function public.gatherly_expense_create(label text, tag text, spent date, total integer, split text, parts jsonb, image text, image_type text) returns uuid
language plpgsql security definer set search_path='' as $$
declare created uuid; n integer; unique_members integer; paid_total bigint; owed_total bigint;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if jsonb_typeof(parts) is distinct from 'array' or total is null or total not between 1 and 100000000
 or spent is null or spent>timezone('Asia/Manila',now())::date then raise exception 'Invalid expense'; end if;
 select count(*),count(distinct p.member_id),sum(p.paid),sum(p.owed) into n,unique_members,paid_total,owed_total
 from jsonb_to_recordset(parts) p(member_id uuid,paid integer,owed integer);
 if n not between 1 and 10000 or n<>unique_members or paid_total is distinct from total::bigint or owed_total is distinct from total::bigint
 or exists(select 1 from jsonb_to_recordset(parts) p(member_id uuid,paid integer,owed integer)
  left join public.gatherly_members m on m.id=p.member_id where m.state is distinct from 'active' or
  p.paid is null or p.owed is null or p.paid<0 or p.owed<0)
 or (not public.gatherly_is_admin() and not exists(select 1 from jsonb_to_recordset(parts) p(member_id uuid,paid integer,owed integer)
  where p.member_id=auth.uid() and p.paid>0))
 then raise exception 'Invalid expense allocation or payer'; end if;
 insert into public.gatherly_expenses(author,title,category,spent_on,cents,method,receipt,mime)
 values(auth.uid(),trim(label),trim(tag),spent,total,split,image,image_type) returning id into created;
 insert into public.gatherly_expense_parts(expense_id,member_id,paid,owed)
 select created,p.member_id,p.paid,p.owed from jsonb_to_recordset(parts) p(member_id uuid,paid integer,owed integer);
 return created;
end;
$$;
create function public.gatherly_expense_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object('members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'self',m.id=auth.uid()) order by m.name,m.id)
 from public.gatherly_members m where m.state='active'),'[]'::jsonb),
 'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'category',e.category,'date',e.spent_on,'cents',e.cents,
 'method',e.method,'has_receipt',e.receipt is not null,'parts', (select jsonb_agg(jsonb_build_object('name',m.name,'paid',p.paid,'owed',p.owed,'self',p.member_id=auth.uid()) order by m.name,m.id)
 from public.gatherly_expense_parts p join public.gatherly_members m on m.id=p.member_id where p.expense_id=e.id)) order by e.spent_on desc,e.id)
 from public.gatherly_expenses e where e.author=auth.uid() or exists(select 1 from public.gatherly_expense_parts p where p.expense_id=e.id and p.member_id=auth.uid())),'[]'::jsonb));
end;
$$;
create function public.gatherly_expense_receipt(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('photo',e.receipt,'photo_type',e.mime) from public.gatherly_expenses e
 where e.id=target and public.gatherly_active() and
 (e.author=auth.uid() or exists(select 1 from public.gatherly_expense_parts p where p.expense_id=e.id and p.member_id=auth.uid()));
$$;
revoke all on function public.gatherly_expense_create(text,text,date,integer,text,jsonb,text,text),
 public.gatherly_expense_read(), public.gatherly_expense_receipt(uuid) from public,anon;
grant execute on function public.gatherly_expense_create(text,text,date,integer,text,jsonb,text,text),
 public.gatherly_expense_read(), public.gatherly_expense_receipt(uuid) to authenticated;
commit;
