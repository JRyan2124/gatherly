begin;
create table public.gatherly_equipment (
 id uuid primary key default gen_random_uuid(), label text not null check(char_length(trim(label)) between 1 and 120),
 needed integer not null check(needed between 1 and 10000),
 instructions text not null check(char_length(instructions)<=1000)
);
create table public.gatherly_equipment_offers (
 id uuid primary key default gen_random_uuid(), item uuid not null references public.gatherly_equipment(id),
 volunteer uuid not null references public.gatherly_members(id), offered integer not null check(offered between 1 and 10000),
 condition text not null check(char_length(trim(condition)) between 1 and 300),
 available text not null check(char_length(trim(available)) between 1 and 300),
 status text not null default 'Offered' check(status in ('Offered','Assigned','Delivered','Returned','Cancelled'))
);
create table public.gatherly_tasks (
 id uuid primary key default gen_random_uuid(), label text not null check(char_length(trim(label)) between 1 and 120),
 instructions text not null check(char_length(instructions)<=1000),
 priority text not null check(priority in ('Low','Normal','High')), deadline timestamp,
 assignee uuid references public.gatherly_members(id),
 confirmation boolean not null default false,
 status text not null check(status in ('Unassigned','Assigned','Accepted','In Progress','Awaiting Confirmation','Completed','Reassignment Requested')),
 note text not null default '' check(char_length(note)<=500),
 check((assignee is null)=(status='Unassigned'))
);
create table public.gatherly_personal_items (
 id uuid primary key default gen_random_uuid(), member_id uuid not null references public.gatherly_members(id) on delete cascade,
 label text not null check(char_length(trim(label)) between 1 and 120),
 note text not null check(char_length(note)<=500), done boolean not null default false
);
create table public.gatherly_packing_marks (
 member_id uuid not null references public.gatherly_members(id) on delete cascade,
 activity_id uuid not null references public.gatherly_activities(id), done boolean not null,
 primary key(member_id,activity_id)
);
alter table public.gatherly_equipment enable row level security;
alter table public.gatherly_equipment_offers enable row level security;
alter table public.gatherly_tasks enable row level security;
alter table public.gatherly_personal_items enable row level security;
alter table public.gatherly_packing_marks enable row level security;
revoke all on public.gatherly_equipment, public.gatherly_equipment_offers, public.gatherly_tasks, public.gatherly_personal_items,
 public.gatherly_packing_marks from anon,authenticated;

create function public.gatherly_equipment_add(label text, needed integer, instructions text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 insert into public.gatherly_equipment(label,needed,instructions) values(trim(label),needed,trim(instructions));
 return true;
end;
$$;
create function public.gatherly_equipment_offer(target uuid, amount integer, condition text, available text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 perform 1 from public.gatherly_equipment where id=target for update;
 if not found or amount is null or amount<=0 or amount>10000 or exists(select 1 from public.gatherly_equipment_offers
  where item=target and volunteer=auth.uid() and status in ('Offered','Assigned','Delivered')) then return false; end if;
 insert into public.gatherly_equipment_offers(item,volunteer,offered,condition,available)
 values(target,auth.uid(),amount,trim(condition),trim(available));
 return true;
end;
$$;
create function public.gatherly_equipment_step(target uuid, next_step text) returns boolean
language plpgsql security definer set search_path='' as $$
declare entry public.gatherly_equipment_offers%rowtype; parent public.gatherly_equipment%rowtype;
 adm boolean := public.gatherly_is_admin();
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select i.* into parent from public.gatherly_equipment i join public.gatherly_equipment_offers o on o.item=i.id where o.id=target for update of i;
 if not found then return false; end if;
 select * into entry from public.gatherly_equipment_offers where id=target;
 if entry.volunteer<>auth.uid() and not adm then return false; end if;
 if next_step='Assigned' and entry.status='Offered' and adm then
  if entry.offered+coalesce((select sum(offered) from public.gatherly_equipment_offers
    where item=parent.id and status in ('Assigned','Delivered','Returned')),0)>parent.needed then return false; end if;
 elsif not (next_step='Cancelled' and entry.status in ('Offered','Assigned')
     or next_step='Delivered' and entry.status='Assigned'
     or next_step='Returned' and entry.status='Delivered') then return false; end if;
 update public.gatherly_equipment_offers set status=next_step where id=target;
 return true;
end;
$$;
create function public.gatherly_task_add(label text, instructions text, urgency text, deadline timestamp, person uuid, confirm_required boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if person is not null and not exists(select 1 from public.gatherly_members where id=person and state='active') then return false; end if;
 insert into public.gatherly_tasks(label,instructions,priority,deadline,assignee,confirmation,status)
 values(trim(label),trim(instructions),urgency,deadline,person,confirm_required,case when person is null then 'Unassigned' else 'Assigned' end);
 return true;
end;
$$;
create function public.gatherly_task_step(target uuid, next_step text, message text, person uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare entry public.gatherly_tasks%rowtype; adm boolean := public.gatherly_is_admin();
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select * into entry from public.gatherly_tasks where id=target for update;
 if not found or (not adm and entry.assignee is distinct from auth.uid()) then return false; end if;
 if next_step='Assign' and adm and entry.status in ('Unassigned','Assigned','Reassignment Requested') then
  if not exists(select 1 from public.gatherly_members where id=person and state='active') then return false; end if;
  update public.gatherly_tasks set assignee=person,status='Assigned',note='' where id=target;
  return true;
 end if;
 if next_step='Completed' and adm and entry.status='Awaiting Confirmation' then
  update public.gatherly_tasks set status='Completed' where id=target;
  return true;
 end if;
 if entry.assignee is distinct from auth.uid() then return false; end if;
 if next_step='Reassignment Requested' and entry.status in ('Assigned','Accepted','In Progress') then
  if char_length(trim(coalesce(message,''))) not between 1 and 500 then return false; end if;
 elsif not (next_step='Accepted' and entry.status='Assigned'
  or next_step='In Progress' and entry.status='Accepted'
  or next_step='Completed' and entry.status='In Progress') then return false; end if;
 update public.gatherly_tasks set status=case when next_step='Completed' and confirmation then 'Awaiting Confirmation' else next_step end,
 note=case when next_step='Reassignment Requested' then trim(message) else note end where id=target;
 return true;
end;
$$;
create function public.gatherly_prep_mark(kind text, target uuid, label text, note text, complete boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if kind='Create' then
  insert into public.gatherly_personal_items(member_id,label,note) values(auth.uid(),trim(label),trim(note));
 elsif kind='Personal' then
  update public.gatherly_personal_items set done=complete where id=target and member_id=auth.uid();
 elsif kind='Remove' then
  delete from public.gatherly_personal_items where id=target and member_id=auth.uid();
 elsif kind='Activity' then
  if not exists(select 1 from public.gatherly_activity_replies r join public.gatherly_activities a on a.id=r.activity_id
  where a.id=target and a.enabled and r.member_id=auth.uid() and r.status='Join' and trim(a.requirements)<>'') then return false; end if;
  insert into public.gatherly_packing_marks values(auth.uid(),target,complete)
  on conflict(member_id,activity_id) do update set done=excluded.done;
 else return false; end if;
 return found;
end;
$$;
create function public.gatherly_preparation() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare adm boolean := public.gatherly_is_admin();
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'members',case when adm then coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name) order by m.name,m.id)
  from public.gatherly_members m where m.state='active'),'[]'::jsonb) else '[]'::jsonb end,
 'inventory',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'label',i.label,'needed',i.needed,'instructions',i.instructions,
  'allocated',coalesce((select sum(o.offered) from public.gatherly_equipment_offers o where o.item=i.id and o.status in ('Assigned','Delivered','Returned')),0),
  'offers',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'own',o.volunteer=auth.uid(),'name',m.name,
  'offered',o.offered,'condition',o.condition,'available',o.available,'status',o.status) order by m.name,o.id)
  from public.gatherly_equipment_offers o join public.gatherly_members m on m.id=o.volunteer
  where o.item=i.id and (adm or o.volunteer=auth.uid())),'[]'::jsonb)) order by i.label,i.id)
  from public.gatherly_equipment i),'[]'::jsonb),
 'tasks',coalesce((select jsonb_agg((to_jsonb(t)-'assignee')||jsonb_build_object('member',m.name,'own',t.assignee=auth.uid())
  order by t.deadline nulls last,t.label,t.id) from public.gatherly_tasks t left join public.gatherly_members m on m.id=t.assignee
  where adm or t.assignee=auth.uid()),'[]'::jsonb),
 'packing',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'label',p.label,'note',p.note,'done',p.done) order by p.label,p.id)
  from public.gatherly_personal_items p where p.member_id=auth.uid()),'[]'::jsonb),
 'activity_items',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.title,'note',a.requirements,'done',coalesce(p.done,false)) order by a.title,a.id)
  from public.gatherly_activities a join public.gatherly_activity_replies r on r.activity_id=a.id
  left join public.gatherly_packing_marks p on p.activity_id=a.id and p.member_id=auth.uid()
  where a.enabled and r.member_id=auth.uid() and r.status='Join' and trim(a.requirements)<>''),'[]'::jsonb),
 'food_items',coalesce((select jsonb_agg(jsonb_build_object('label',t.job||' '||t.item,'note',t.quantity,'status',t.status) order by t.item,t.id)
  from public.gatherly_food_tasks t where t.assignee=auth.uid()),'[]'::jsonb),
 'ride_items',coalesce((select jsonb_agg(jsonb_build_object('label',r.leg||' pickup','note',r.pickup,'departure',r.departure) order by r.departure,r.id)
  from public.gatherly_rides r join public.gatherly_ride_requests q on q.ride=r.id
  where r.open and q.passenger=auth.uid() and q.status='Accepted'),'[]'::jsonb));
end;
$$;
revoke all on function public.gatherly_equipment_add(text,integer,text),public.gatherly_equipment_offer(uuid,integer,text,text),
 public.gatherly_equipment_step(uuid,text),public.gatherly_task_add(text,text,text,timestamp,uuid,boolean),
 public.gatherly_task_step(uuid,text,text,uuid),public.gatherly_prep_mark(text,uuid,text,text,boolean),public.gatherly_preparation() from public,anon;
grant execute on function public.gatherly_equipment_add(text,integer,text),public.gatherly_equipment_offer(uuid,integer,text,text),
 public.gatherly_equipment_step(uuid,text),public.gatherly_task_add(text,text,text,timestamp,uuid,boolean),
 public.gatherly_task_step(uuid,text,text,uuid),public.gatherly_prep_mark(text,uuid,text,text,boolean),public.gatherly_preparation() to authenticated;
commit;
