begin;
create table public.gatherly_event_settings(
 id integer primary key check(id=1), title text not null default 'Weekend getaway' check(char_length(trim(title)) between 1 and 120),
 description text not null default '' check(char_length(description)<=1500),
 state text not null default 'Published' check(state in ('Published','Completed','Archived')),
 modules text[] not null default array['activities','consultation','rides','food','preparation','gallery','event-tools','tournaments','live'],
 draft jsonb, modified timestamptz not null default now()
);
insert into public.gatherly_event_settings(id) values(1);
create table public.gatherly_archives(
 id uuid primary key default gen_random_uuid(), title text not null, venue text not null, event_date date,
 captured timestamptz not null default now(), actor uuid not null references public.gatherly_members(id),
 snapshot jsonb not null
);
create table public.gatherly_committees(
 id uuid primary key default gen_random_uuid(), name text not null check(char_length(trim(name)) between 1 and 120),
 coordinator uuid not null references public.gatherly_members(id)
);
create table public.gatherly_committee_members(
 committee uuid not null references public.gatherly_committees(id), member uuid not null references public.gatherly_members(id),
 primary key(committee,member)
);
create table public.gatherly_task_batches(
 id uuid primary key default gen_random_uuid(), committee uuid references public.gatherly_committees(id),
 title text not null, author uuid not null references public.gatherly_members(id), assigned_at timestamptz not null default now()
);
alter table public.gatherly_tasks add column batch uuid references public.gatherly_task_batches(id);

create table public.gatherly_target_notes(
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(trim(title)) between 1 and 120),
 message text not null check(char_length(trim(message)) between 1 and 1500),
 scope text not null check(scope in ('All','Going','Undecided','No response','Unpaid','Activity','Committee','Selected')),
 due timestamptz not null, destination text not null check(destination in ('Reminders','RSVP','Wallet','Activities','Preparation')),
 sender uuid not null references public.gatherly_members(id), created timestamptz not null default now(), cancelled boolean not null default false
);
create table public.gatherly_target_receipts(
 note uuid not null references public.gatherly_target_notes(id),
 member uuid not null references public.gatherly_members(id), acknowledged timestamptz,
 primary key(note,member)
);

alter table public.gatherly_event_settings enable row level security;
alter table public.gatherly_archives enable row level security;
alter table public.gatherly_committees enable row level security;
alter table public.gatherly_committee_members enable row level security;
alter table public.gatherly_task_batches enable row level security;
alter table public.gatherly_target_notes enable row level security;
alter table public.gatherly_target_receipts enable row level security;
revoke all on public.gatherly_event_settings,public.gatherly_archives,public.gatherly_committees,public.gatherly_committee_members,
 public.gatherly_task_batches,public.gatherly_target_notes,public.gatherly_target_receipts from anon,authenticated;

create function public.gatherly_event_config() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',s.title,'description',s.description,'state',s.state,'modules',s.modules,
 'draft',case when public.gatherly_is_admin() then s.draft end)
 from public.gatherly_event_settings s where s.id=1 and public.gatherly_active();
$$;
create function public.gatherly_event_config_write(action text, settings jsonb default '{}'::jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare current_row public.gatherly_event_settings%rowtype; next_title text; next_description text; next_modules text[]; 
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 select * into strict current_row from public.gatherly_event_settings where id=1 for update;
 if action='draft' then
  next_title:=trim(settings->>'title'); next_description:=trim(settings->>'description');
  select coalesce(array_agg(distinct x order by x),'{}'::text[]) into next_modules from jsonb_array_elements_text(settings->'modules') x;
  if char_length(coalesce(next_title,'')) not between 1 and 120 or char_length(coalesce(next_description,''))>1500 or
     not next_modules <@ array['activities','consultation','rides','food','preparation','gallery','event-tools','tournaments','live'] then return false; end if;
  if ('event-tools'=any(next_modules) and not 'activities'=any(next_modules)) or
     ('tournaments'=any(next_modules) and not 'event-tools'=any(next_modules)) then return false; end if;
  update public.gatherly_event_settings set draft=jsonb_build_object('title',next_title,'description',coalesce(next_description,''),'modules',next_modules) where id=1;
 elsif action='publish' and current_row.draft is not null and current_row.state<>'Archived' then
  update public.gatherly_event_settings set title=current_row.draft->>'title',description=current_row.draft->>'description',
   modules=array(select jsonb_array_elements_text(current_row.draft->'modules')),draft=null,modified=now() where id=1;
 elsif action='complete' and current_row.state='Published' then
  update public.gatherly_event_settings set state='Completed',modified=now() where id=1;
  update public.gatherly_live_config set is_open=false where id=1;
 elsif action='archive' and current_row.state='Completed' then
  insert into public.gatherly_archives(title,venue,event_date,actor,snapshot)
    select current_row.title,e.venue,e.outing_date,auth.uid(),
     jsonb_build_object('report',public.gatherly_report(),'cash',public.gatherly_cash_report()-'entries') from public.gatherly_event e where e.id=1;
  update public.gatherly_event_settings set state='Archived',modified=now() where id=1;
 elsif action='restore' and current_row.state='Archived' then
  update public.gatherly_event_settings set state='Published',modified=now() where id=1;
 else return false; end if;
 return true;
end;
$$;
create function public.gatherly_archives_read() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'venue',a.venue,'date',a.event_date,'captured',a.captured,
 'report',case when public.gatherly_is_admin() then a.snapshot->'report' else jsonb_build_object('attendance',a.snapshot->'report'->'attendance') end,
 'cash',case when public.gatherly_is_admin() then a.snapshot->'cash' end) order by a.captured desc,a.id),'[]'::jsonb)
 from public.gatherly_archives a where public.gatherly_active();
$$;
create function public.gatherly_committee_create(label text, lead uuid, roster uuid[]) returns boolean
language plpgsql security definer set search_path='' as $$
declare group_id uuid;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if lead is null or not exists(select 1 from public.gatherly_members where id=lead and state='active') or
 exists(select 1 from unnest(roster) u(member_id) left join public.gatherly_members m on m.id=u.member_id where m.state is distinct from 'active')
 then return false; end if;
 insert into public.gatherly_committees(name,coordinator) values(trim(label),lead) returning id into group_id;
 insert into public.gatherly_committee_members select group_id,id from unnest(array_append(roster,lead)) id on conflict do nothing;
 return true;
end;
$$;
create function public.gatherly_assign_batch(label text, details text, urgency text, due timestamp, confirmation boolean,
 team uuid, people uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare batch_id uuid; count_assigned integer; recipients uuid[];
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 select coalesce(array_agg(m.id),'{}'::uuid[]) into recipients from public.gatherly_members m where m.state='active'
 and (m.id=any(people) or exists(select 1 from public.gatherly_committee_members c where c.committee=team and c.member=m.id));
 if cardinality(recipients)=0 then return 0; end if;
 insert into public.gatherly_task_batches(committee,title,author) values(team,trim(label),auth.uid()) returning id into batch_id;
 insert into public.gatherly_tasks(label,instructions,priority,deadline,assignee,confirmation,status,batch)
 select trim(label),trim(details),urgency,due,id,confirmation,'Assigned',batch_id from unnest(recipients) id;
 get diagnostics count_assigned=row_count;
 return count_assigned;
end;
$$;
create function public.gatherly_assignments_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name) order by m.name,m.id) from public.gatherly_members m where m.state='active'),'[]'::jsonb),
 'committees',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'coordinator',m.name,'count',
 (select count(*) from public.gatherly_committee_members x where x.committee=c.id)) order by c.name,c.id)
 from public.gatherly_committees c join public.gatherly_members m on m.id=c.coordinator),'[]'::jsonb),
 'batches',coalesce((select jsonb_agg(jsonb_build_object('title',b.title,'committee',c.name,'created',b.assigned_at,
 'tasks',(select jsonb_agg(jsonb_build_object('name',m.name,'status',t.status) order by m.name,m.id)
  from public.gatherly_tasks t left join public.gatherly_members m on m.id=t.assignee where t.batch=b.id)) order by b.assigned_at desc,b.id)
 from public.gatherly_task_batches b left join public.gatherly_committees c on c.id=b.committee),'[]'::jsonb));
end;
$$;
create function public.gatherly_targets(scope text, target uuid, people uuid[]) returns table(id uuid)
language sql stable security definer set search_path='' as $$
 select m.id from public.gatherly_members m left join public.gatherly_rsvps a on a.member_id=m.id where m.state='active' and (
 scope='All' or scope='Going' and a.status='Going' or scope='Undecided' and a.status='Undecided'
 or scope='No response' and a.status is null or scope='Selected' and m.id=any(people)
 or scope='Activity' and public.gatherly_has_joined(target,m.id)
 or scope='Committee' and exists(select 1 from public.gatherly_committee_members c where c.committee=target and c.member=m.id)
 or scope='Unpaid' and exists(select 1 from public.gatherly_dues d join public.gatherly_charges c on c.id=d.charge_id
 where d.member_id=m.id and c.cents>coalesce((select sum(a.cents) from public.gatherly_allocations a
 join public.gatherly_payments p on p.id=a.payment_id where a.due_id=d.id and p.status='Verified'),0)));
$$;
create function public.gatherly_target_preview(scope text, target uuid, people uuid[]) returns integer
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 return (select count(*)::integer from public.gatherly_targets(scope,target,people));
end;
$$;
create function public.gatherly_target_send(heading text, body text, audience text, target uuid, people uuid[], send_at timestamptz, destination text, expected integer)
returns integer language plpgsql security definer set search_path='' as $$
declare created uuid; recipients uuid[];
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if send_at is null or send_at>now()+interval '1 year' then return 0; end if;
 select coalesce(array_agg(id),'{}'::uuid[]) into recipients from public.gatherly_targets(audience,target,people);
 if cardinality(recipients)=0 or cardinality(recipients)<>expected then return 0; end if;
 insert into public.gatherly_target_notes(title,message,scope,due,destination,sender)
 values(trim(heading),trim(body),audience,greatest(now(),send_at),destination,auth.uid()) returning id into created;
 insert into public.gatherly_target_receipts(note,member) select created,id from unnest(recipients) id;
 insert into public.gatherly_push_jobs(device,dedupe,due)
 select d.id,'target:'||created::text,greatest(now(),send_at) from public.gatherly_push_devices d where d.member=any(recipients)
 on conflict do nothing;
 return cardinality(recipients);
end;
$$;
create function public.gatherly_target_cancel(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 update public.gatherly_target_notes set cancelled=true where id=target and due>now() and not cancelled;
 if not found then return false; end if;
 update public.gatherly_push_jobs set status='Failed' where dedupe='target:'||target::text and status='Queued';
 return true;
end;
$$;
create function public.gatherly_target_ack(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 update public.gatherly_target_receipts r set acknowledged=coalesce(acknowledged,now()) from public.gatherly_target_notes n
 where r.note=target and n.id=r.note and r.member=auth.uid() and n.due<=now() and not n.cancelled;
 return found;
end;
$$;
create function public.gatherly_target_inbox() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.message,'destination',n.destination,
 'read',r.acknowledged is not null,'published',n.due) order by n.due desc,n.id),'[]'::jsonb)
 from public.gatherly_target_notes n join public.gatherly_target_receipts r on r.note=n.id
 where public.gatherly_active() and r.member=auth.uid() and n.due<=now() and not n.cancelled;
$$;
create function public.gatherly_target_admin() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 return jsonb_build_object('choices',public.gatherly_assignments_read()-'batches',
 'activities',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title) order by title,id) from public.gatherly_activities where enabled),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'scope',n.scope,'due',n.due,
 'cancelled',n.cancelled,'scheduled',n.due>now(),'count',(select count(*) from public.gatherly_target_receipts where note=n.id),
 'ack',(select count(*) from public.gatherly_target_receipts where note=n.id and acknowledged is not null),
 'sent',(select count(*) from public.gatherly_push_jobs where dedupe='target:'||n.id::text and status='Sent'),
 'failed',(select count(*) from public.gatherly_push_jobs where dedupe='target:'||n.id::text and status='Failed')) order by n.created desc,n.id)
 from public.gatherly_target_notes n),'[]'::jsonb));
end;
$$;
revoke all on function public.gatherly_targets(text,uuid,uuid[]) from public,anon,authenticated;
revoke all on function public.gatherly_event_config(),public.gatherly_event_config_write(text,jsonb),public.gatherly_archives_read(),
 public.gatherly_committee_create(text,uuid,uuid[]),public.gatherly_assign_batch(text,text,text,timestamp,boolean,uuid,uuid[]),public.gatherly_assignments_read(),
 public.gatherly_target_preview(text,uuid,uuid[]),public.gatherly_target_send(text,text,text,uuid,uuid[],timestamptz,text,integer),
 public.gatherly_target_cancel(uuid),public.gatherly_target_ack(uuid),public.gatherly_target_inbox(),public.gatherly_target_admin() from public,anon;
grant execute on function public.gatherly_event_config(),public.gatherly_event_config_write(text,jsonb),public.gatherly_archives_read(),
 public.gatherly_committee_create(text,uuid,uuid[]),public.gatherly_assign_batch(text,text,text,timestamp,boolean,uuid,uuid[]),public.gatherly_assignments_read(),
 public.gatherly_target_preview(text,uuid,uuid[]),public.gatherly_target_send(text,text,text,uuid,uuid[],timestamptz,text,integer),
 public.gatherly_target_cancel(uuid),public.gatherly_target_ack(uuid),public.gatherly_target_inbox(),public.gatherly_target_admin() to authenticated;
commit;
