begin;
create table public.gatherly_rides (
 id uuid primary key default gen_random_uuid(), driver uuid not null references public.gatherly_members(id),
 leg text not null check(leg in ('Outbound','Return')),
 vehicle text not null check(vehicle in ('Motorcycle','Car','Van')),
 seats integer not null check(seats between 1 and 15 and (vehicle<>'Motorcycle' or seats=1)),
 pickup text not null check(char_length(trim(pickup)) between 1 and 180), departure timestamp not null,
 cost text not null check(cost in ('Free','Shared fuel','To discuss')),
 helmet boolean not null default false check(vehicle<>'Motorcycle' or helmet),
 open boolean not null default true
);
create table public.gatherly_ride_requests (
 ride uuid not null references public.gatherly_rides(id),
 passenger uuid not null references public.gatherly_members(id),
 status text not null check(status in ('Pending','Accepted','Declined','Cancelled','Waitlisted')),
 primary key(ride,passenger)
);
create table public.gatherly_food_groups (
 id uuid primary key default gen_random_uuid(), leader uuid not null references public.gatherly_members(id),
 name text not null check(char_length(trim(name)) between 1 and 120),
 meal text not null check(meal in ('Breakfast','AM snack','Lunch','PM snack','Dinner','Midnight snack','Next-day breakfast')),
 capacity integer not null check(capacity between 1 and 200),
 menu text not null check(char_length(trim(menu)) between 1 and 1000)
);
create table public.gatherly_food_members (
 group_id uuid not null references public.gatherly_food_groups(id),
 member_id uuid not null references public.gatherly_members(id),
 primary key(group_id,member_id)
);
create table public.gatherly_food_tasks (
 id uuid primary key default gen_random_uuid(), group_id uuid not null references public.gatherly_food_groups(id),
 item text not null check(char_length(trim(item)) between 1 and 180),
 job text not null check(job in ('Purchase','Cook','Prepare','Deliver')),
 quantity text not null check(char_length(trim(quantity)) between 1 and 80),
 assignee uuid not null, foreign key(group_id,assignee) references public.gatherly_food_members(group_id,member_id),
 status text not null default 'Assigned' check(status in ('Assigned','Accepted','Preparing','Ready','Delivered'))
);
alter table public.gatherly_rides enable row level security;
alter table public.gatherly_ride_requests enable row level security;
alter table public.gatherly_food_groups enable row level security;
alter table public.gatherly_food_members enable row level security;
alter table public.gatherly_food_tasks enable row level security;
revoke all on public.gatherly_rides,public.gatherly_ride_requests,public.gatherly_food_groups,public.gatherly_food_members,public.gatherly_food_tasks from anon,authenticated;
create function public.gatherly_ride_offer(direction text, mode text, seats_available integer, point text, at_time timestamp, fuel text, helmet_ok boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(23876502);
 if at_time<=timezone('Asia/Manila',now()) or exists(select 1 from public.gatherly_rides r
 where r.driver=auth.uid() and r.leg=direction and r.open and r.departure>timezone('Asia/Manila',now()))
 or exists(select 1 from public.gatherly_ride_requests q join public.gatherly_rides r on r.id=q.ride
 where q.passenger=auth.uid() and q.status='Accepted' and r.leg=direction and r.departure>timezone('Asia/Manila',now()))
 then return false; end if;
 insert into public.gatherly_rides(driver,leg,vehicle,seats,pickup,departure,cost,helmet)
 values(auth.uid(),direction,mode,seats_available,trim(point),at_time,fuel,helmet_ok);
 return true;
end;
$$;
create function public.gatherly_ride_action(target uuid, person uuid, action text) returns boolean
language plpgsql security definer set search_path='' as $$
declare r public.gatherly_rides%rowtype;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(23876502);
 select * into r from public.gatherly_rides where id=target;
 if not found or not r.open or r.departure<=timezone('Asia/Manila',now()) then return false; end if;
 if action='Request' and r.driver<>auth.uid() and exists(select 1 from public.gatherly_members where id=r.driver and state='active') then
  insert into public.gatherly_ride_requests(ride,passenger,status) values(target,auth.uid(),
   case when (select count(*) from public.gatherly_ride_requests where ride=target and status='Accepted')>=r.seats then 'Waitlisted' else 'Pending' end)
  on conflict(ride,passenger) do update set status=excluded.status where gatherly_ride_requests.status in ('Cancelled','Declined');
  return found;
 elsif action='Cancel' then
  update public.gatherly_ride_requests set status='Cancelled' where ride=target and passenger=auth.uid() and status in ('Pending','Waitlisted','Accepted');
  return found;
 elsif action='Close' and r.driver=auth.uid() then
  update public.gatherly_rides set open=false where id=target;
  update public.gatherly_ride_requests set status='Cancelled' where ride=target and status in ('Pending','Waitlisted','Accepted');
  return true;
 elsif r.driver=auth.uid() and action in ('Accept','Decline') then
  if action='Accept' and ((select count(*) from public.gatherly_ride_requests where ride=target and status='Accepted')>=r.seats
   or not exists(select 1 from public.gatherly_members where id=person and state='active')
   or exists(select 1 from public.gatherly_ride_requests q join public.gatherly_rides other on other.id=q.ride
   where q.passenger=person and q.status='Accepted' and other.leg=r.leg and other.departure>timezone('Asia/Manila',now()))
   or exists(select 1 from public.gatherly_rides other where other.driver=person and other.leg=r.leg and other.open and other.departure>timezone('Asia/Manila',now())))
  then return false; end if;
  update public.gatherly_ride_requests set status=case when action='Accept' then 'Accepted' else 'Declined' end
  where ride=target and passenger=person and status in ('Pending','Waitlisted');
  return found;
 end if;
 return false;
end;
$$;
create function public.gatherly_rides_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'leg',r.leg,'vehicle',r.vehicle,
 'pickup',r.pickup,'departure',r.departure,'cost',r.cost,'open',r.open,'driver',m.name,'mine',r.driver=auth.uid(),
 'remaining',r.seats-(select count(*) from public.gatherly_ride_requests q where q.ride=r.id and q.status='Accepted'),
 'phone',case when exists(select 1 from public.gatherly_ride_requests q where q.ride=r.id and q.passenger=auth.uid() and q.status='Accepted') then m.phone end,
 'my_status',(select q.status from public.gatherly_ride_requests q where q.ride=r.id and q.passenger=auth.uid()),
 'requests',case when r.driver=auth.uid() then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'status',q.status,
 'phone',case when q.status='Accepted' then p.phone end) order by p.name,p.id)
 from public.gatherly_ride_requests q join public.gatherly_members p on p.id=q.passenger where q.ride=r.id),'[]'::jsonb) else '[]'::jsonb end)
 order by r.departure,r.id) from public.gatherly_rides r join public.gatherly_members m on m.id=r.driver
 where (m.state='active' and r.open and r.departure>timezone('Asia/Manila',now())) or r.driver=auth.uid()
 or exists(select 1 from public.gatherly_ride_requests q where q.ride=r.id and q.passenger=auth.uid())),'[]'::jsonb);
end;
$$;
create function public.gatherly_food_create(label text, slot text, cap integer, dishes text) returns boolean
language plpgsql security definer set search_path='' as $$
declare new_group uuid;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 insert into public.gatherly_food_groups(leader,name,meal,capacity,menu) values(auth.uid(),trim(label),slot,cap,trim(dishes)) returning id into new_group;
 insert into public.gatherly_food_members values(new_group,auth.uid());
 return true;
end;
$$;
create function public.gatherly_food_join(target uuid, joining boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare g public.gatherly_food_groups%rowtype;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select * into g from public.gatherly_food_groups where id=target for update;
 if not found then return false; end if;
 if joining then
   if (select count(*) from public.gatherly_food_members where group_id=target)>=g.capacity then return false; end if;
   insert into public.gatherly_food_members values(target,auth.uid()) on conflict do nothing;
 else
   if g.leader=auth.uid() or exists(select 1 from public.gatherly_food_tasks where group_id=target and assignee=auth.uid()) then return false; end if;
   delete from public.gatherly_food_members where group_id=target and member_id=auth.uid();
 end if;
 return found;
end;
$$;
create function public.gatherly_food_assign(target uuid, person uuid, label text, work text, units text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if not exists(select 1 from public.gatherly_food_groups where id=target and (leader=auth.uid() or public.gatherly_is_admin()))
 or not exists(select 1 from public.gatherly_food_members f join public.gatherly_members m on m.id=f.member_id where f.group_id=target and f.member_id=person and m.state='active') then return false; end if;
 insert into public.gatherly_food_tasks(group_id,item,job,quantity,assignee) values(target,trim(label),work,trim(units),person);
 return true;
end;
$$;
create function public.gatherly_food_progress(target uuid, next_step text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 update public.gatherly_food_tasks set status=next_step
 where id=target and assignee=auth.uid() and next_step=case status when 'Assigned' then 'Accepted'
 when 'Accepted' then 'Preparing' when 'Preparing' then 'Ready' when 'Ready' then 'Delivered' end;
 return found;
end;
$$;
create function public.gatherly_food_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'meal',g.meal,'menu',g.menu,
 'leader',l.name,'capacity',g.capacity,'count',(select count(*) from public.gatherly_food_members m where m.group_id=g.id),
 'can_assign',g.leader=auth.uid() or public.gatherly_is_admin(),'leader_self',g.leader=auth.uid(),
 'joined',exists(select 1 from public.gatherly_food_members m where m.group_id=g.id and m.member_id=auth.uid()),
 'members',case when g.leader=auth.uid() or public.gatherly_is_admin() then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name,p.id)
 from public.gatherly_food_members m join public.gatherly_members p on p.id=m.member_id where m.group_id=g.id and p.state='active'),'[]'::jsonb) else '[]'::jsonb end,
 'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'label',t.item,'job',t.job,'quantity',t.quantity,'status',t.status,'mine',t.assignee=auth.uid(),'assignee',p.name) order by t.item,t.id)
 from public.gatherly_food_tasks t join public.gatherly_members p on p.id=t.assignee where t.group_id=g.id
 and (public.gatherly_is_admin() or exists(select 1 from public.gatherly_food_members m where m.group_id=g.id and m.member_id=auth.uid()))),'[]'::jsonb))
 order by g.meal,g.name,g.id) from public.gatherly_food_groups g join public.gatherly_members l on l.id=g.leader),'[]'::jsonb);
end;
$$;
revoke all on function public.gatherly_ride_offer(text,text,integer,text,timestamp,text,boolean),public.gatherly_ride_action(uuid,uuid,text),
 public.gatherly_rides_read(),public.gatherly_food_create(text,text,integer,text),public.gatherly_food_join(uuid,boolean),
 public.gatherly_food_assign(uuid,uuid,text,text,text),public.gatherly_food_progress(uuid,text),public.gatherly_food_read() from public,anon;
grant execute on function public.gatherly_ride_offer(text,text,integer,text,timestamp,text,boolean),public.gatherly_ride_action(uuid,uuid,text),
 public.gatherly_rides_read(),public.gatherly_food_create(text,text,integer,text),public.gatherly_food_join(uuid,boolean),
 public.gatherly_food_assign(uuid,uuid,text,text,text),public.gatherly_food_progress(uuid,text),public.gatherly_food_read() to authenticated;
commit;
