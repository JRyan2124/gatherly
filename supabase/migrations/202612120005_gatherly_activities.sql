begin;
create table public.gatherly_activities (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(trim(title)) between 1 and 120),
 description text not null default '' check(char_length(description)<=1000),
 requirements text not null default '' check(char_length(requirements)<=1000),
 coordinator text not null default '' check(char_length(coordinator)<=120),
 starts timestamp,
 deadline timestamp,
 capacity integer check(capacity between 1 and 10000),
 estimate numeric(10,2) not null check(estimate>=0),
 enabled boolean not null default true,
 check(starts is null or deadline is null or deadline<=starts)
);
create table public.gatherly_activity_replies (
 activity_id uuid not null references public.gatherly_activities(id),
 member_id uuid not null references public.gatherly_members(id) on delete cascade,
 status text not null check(status in ('Join','Undecided','Pass')),
 reason text not null check((status='Join' and reason='') or (status<>'Join' and char_length(trim(reason)) between 1 and 500)),
 primary key(activity_id,member_id)
);
alter table public.gatherly_activities enable row level security;
alter table public.gatherly_activity_replies enable row level security;
revoke all on public.gatherly_activities,public.gatherly_activity_replies from anon,authenticated;
grant select,insert on public.gatherly_activities to authenticated;
grant update(enabled) on public.gatherly_activities to authenticated;
grant select on public.gatherly_activity_replies to authenticated;
grant execute on function public.gatherly_active() to authenticated;
create policy act_read on public.gatherly_activities for select to authenticated
 using((enabled and (select public.gatherly_active())) or (select public.gatherly_is_admin()));
create policy act_create on public.gatherly_activities for insert to authenticated
 with check((select public.gatherly_is_admin()));
create policy act_toggle on public.gatherly_activities for update to authenticated
 using((select public.gatherly_is_admin())) with check((select public.gatherly_is_admin()));
create policy act_reply_read on public.gatherly_activity_replies for select to authenticated
 using((member_id=auth.uid() and (select public.gatherly_active())) or (select public.gatherly_is_admin()));
create function public.gatherly_activity_reply(target uuid, reply text, explanation text) returns text
language plpgsql security definer set search_path='' as $$
declare a public.gatherly_activities%rowtype;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select * into a from public.gatherly_activities where id=target for update;
 if not found or not a.enabled or (a.deadline is not null and a.deadline <= timezone('Asia/Manila',now()))
 then return 'closed'; end if;
 if reply='Join' and a.capacity is not null and
  (select count(*) from public.gatherly_activity_replies r join public.gatherly_members m on m.id=r.member_id
   where r.activity_id=target and r.member_id<>auth.uid() and r.status='Join' and m.state='active')>=a.capacity
 then return 'full'; end if;
 insert into public.gatherly_activity_replies values(target,auth.uid(),reply,case when reply='Join' then '' else trim(explanation) end)
 on conflict(activity_id,member_id) do update set status=excluded.status,reason=excluded.reason;
 return 'saved';
end;
$$;
revoke all on function public.gatherly_activity_reply(uuid,text,text) from public,anon;
grant execute on function public.gatherly_activity_reply(uuid,text,text) to authenticated;
commit;
