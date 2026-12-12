begin;

create table if not exists public.gatherly_itinerary_days (
  id uuid primary key default gen_random_uuid(),
  day_number integer not null unique check (day_number >= 1),
  title text not null check (char_length(trim(title)) between 1 and 120),
  event_date date,
  description text not null default '',
  status text not null default 'Draft' check (status in ('Draft','Proposed','Published','Finalized')),
  sort_order integer not null default 1
);

create table if not exists public.gatherly_itinerary_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 60),
  color text not null default '#25D0C2',
  icon text not null default 'layers',
  sort_order integer not null default 0
);

create table if not exists public.gatherly_itinerary_items (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.gatherly_itinerary_days(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  description text not null default '',
  category text not null default 'Other',
  start_time time,
  end_time time,
  duration_mins integer not null default 30 check (duration_mins between 0 and 720),
  location text not null default '',
  assigned_group text not null default '',
  materials text not null default '',
  notes text not null default '',
  status text not null default 'Draft' check (status in ('Draft','Proposed','Confirmed','In Progress','Completed','Cancelled')),
  parallel_ok boolean not null default false,
  visible boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gatherly_itinerary_polls (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (char_length(trim(title)) between 1 and 140),
  question text not null check (char_length(trim(question)) between 1 and 300),
  category text not null default 'Schedule',
  options jsonb not null default '[]'::jsonb,
  max_choices integer not null default 1 check (max_choices between 1 and 10),
  status text not null default 'Draft' check (status in ('Draft','Open','Closed','Finalized')),
  winning_option text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.gatherly_itinerary_poll_votes (
  poll_id uuid not null references public.gatherly_itinerary_polls(id) on delete cascade,
  member_id uuid not null references public.gatherly_members(id) on delete cascade,
  choices text[] not null,
  updated_at timestamptz not null default now(),
  primary key (poll_id, member_id)
);

create table if not exists public.gatherly_itinerary_suggestions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.gatherly_members(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  description text not null check (char_length(trim(description)) between 1 and 1000),
  category text not null default 'Other',
  suggested_time text not null default '',
  suggested_duration text not null default '',
  reason text not null default '',
  status text not null default 'Pending Review' check (status in ('Pending Review','Approved','Rejected','Added to Itinerary')),
  admin_feedback text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.gatherly_itinerary_days enable row level security;
alter table public.gatherly_itinerary_categories enable row level security;
alter table public.gatherly_itinerary_items enable row level security;
alter table public.gatherly_itinerary_polls enable row level security;
alter table public.gatherly_itinerary_poll_votes enable row level security;
alter table public.gatherly_itinerary_suggestions enable row level security;

revoke all on
  public.gatherly_itinerary_days,
  public.gatherly_itinerary_categories,
  public.gatherly_itinerary_items,
  public.gatherly_itinerary_polls,
  public.gatherly_itinerary_poll_votes,
  public.gatherly_itinerary_suggestions
from anon, authenticated;

-- Seed 1 initial Draft Event Day (event_date NULL)
insert into public.gatherly_itinerary_days(day_number, title, event_date, description, status, sort_order)
values (1, 'Event Day', null, 'Proposed schedule for the year-end party.', 'Draft', 1)
on conflict (day_number) do nothing;

-- Seed 9 Activity Categories
insert into public.gatherly_itinerary_categories(name, color, icon, sort_order) values
  ('Preparation', '#38BDF8', 'clipboard', 1),
  ('Travel', '#A78BFA', 'bus', 2),
  ('Logistics', '#2DD4BF', 'pin', 3),
  ('Program', '#FACC15', 'megaphone', 4),
  ('Games', '#34D399', 'gamepad', 5),
  ('Recreation', '#22D3EE', 'waves', 6),
  ('Meal', '#FB923C', 'utensils', 7),
  ('Documentation', '#C084FC', 'camera', 8),
  ('Other', '#94A3B8', 'layers', 9)
on conflict (name) do nothing;

-- Seed 15 Provisional Draft Itinerary Activities (7:30 AM – 6:00 PM) idempotently
do $$
declare
  day1 uuid;
begin
  select id into day1 from public.gatherly_itinerary_days where day_number = 1;
  if day1 is not null and not exists (select 1 from public.gatherly_itinerary_items where day_id = day1) then
    insert into public.gatherly_itinerary_items
      (day_id, title, description, category, start_time, end_time, duration_mins, location, assigned_group, status, sort_order)
    values
      (day1, 'Assembly and Attendance Checking', 'Participants gather at the designated meeting area for attendance checking, preparation, and final instructions before departure.', 'Preparation', '07:30', '08:00', 30, 'Assembly area (to be announced)', 'Logistics and Transportation', 'Draft', 1),
      (day1, 'Departure', 'Participants travel together to the selected resort.', 'Travel', '08:00', '09:00', 60, 'Departure point (to be announced)', 'Logistics and Transportation', 'Draft', 2),
      (day1, 'Resort Arrival and Preparation', 'Participants arrive at the selected resort, organize their belongings, prepare cottages, and familiarize themselves with the facilities.', 'Logistics', '09:00', '09:30', 30, 'Selected resort (once finalized)', 'Logistics and Transportation', 'Draft', 3),
      (day1, 'Opening Program', 'Conduct welcoming remarks, event orientation, reminders, and an overview of the day''s activities.', 'Program', '09:30', '10:00', 30, 'Resort activity area', 'Games and Entertainment', 'Draft', 4),
      (day1, 'Group Games and Activities', 'Participate in interactive group games selected through the Games & Activities module.', 'Games', '10:00', '11:00', 60, 'Resort grounds', 'Games and Entertainment', 'Draft', 5),
      (day1, 'Swimming and Free Time', 'Allow participants to enjoy available resort facilities, relax, swim, and socialize.', 'Recreation', '11:00', '12:00', 60, 'Swimming pool / beach area', '', 'Draft', 6),
      (day1, 'Lunch', 'Gather for lunch and enjoy the meals prepared or arranged by the assigned food group.', 'Meal', '12:00', '13:00', 60, 'Cottage / dining area', 'Food and Preparation', 'Draft', 7),
      (day1, 'Free Time and Bonding', 'Provide flexible time for conversations, relaxation, recreational activities, and informal bonding.', 'Recreation', '13:00', '14:00', 60, 'Resort facilities', '', 'Draft', 8),
      (day1, 'Team-Building Activities', 'Conduct collaborative games and activities designed to encourage teamwork and class bonding.', 'Games', '14:00', '15:00', 60, 'Resort grounds', 'Games and Entertainment', 'Draft', 9),
      (day1, 'Exchange Gift', 'Conduct a random gift distribution activity among attendees who voluntarily participate. Gift items must be unisex; no predetermined Monito Monita recipients.', 'Program', '15:00', '15:30', 30, 'Gathering area', 'Games and Entertainment', 'Draft', 10),
      (day1, 'Afternoon Snacks', 'Provide time for snacks, refreshments, and a short rest.', 'Meal', '15:30', '16:00', 30, 'Cottage / dining area', 'Food and Preparation', 'Draft', 11),
      (day1, 'Awarding and Recognition', 'Recognize game winners and acknowledge participants who contributed to event preparations.', 'Program', '16:00', '16:30', 30, 'Gathering area', 'Games and Entertainment', 'Draft', 12),
      (day1, 'Group Photos and Documentation', 'Capture group photographs, videos, and memorable moments from the year-end celebration.', 'Documentation', '16:30', '17:00', 30, 'Scenic resort spot', 'Documentation and Cleanup', 'Draft', 13),
      (day1, 'Cleanup and Packing', 'Collect personal belongings, organize equipment, dispose of waste properly, and prepare for departure.', 'Preparation', '17:00', '17:30', 30, 'Cottages & resort grounds', 'Documentation and Cleanup', 'Draft', 14),
      (day1, 'Departure from Resort', 'Depart from the resort and travel to the agreed return destination.', 'Travel', '17:30', '18:00', 30, 'Return route', 'Logistics and Transportation', 'Draft', 15);
  end if;
end $$;

-- Seed 6 Draft Schedule & Activity Polls (0 votes, Draft status)
insert into public.gatherly_itinerary_polls(title, question, category, options, max_choices, status, sort_order) values
  ('Preferred Assembly Time', 'What time should we meet before leaving for the resort?', 'Schedule', '["6:30 AM","7:00 AM","7:30 AM","8:00 AM"]'::jsonb, 1, 'Draft', 1),
  ('Preferred Departure Time', 'What time should we leave for the resort?', 'Schedule', '["7:00 AM","7:30 AM","8:00 AM","8:30 AM"]'::jsonb, 1, 'Draft', 2),
  ('Preferred Event Activities', 'Which activities would you like to include in our year-end party?', 'Activities', '["Group games","Swimming","Karaoke","Team-building activities","Exchange gift","Group photos","Free time and bonding"]'::jsonb, 3, 'Draft', 3),
  ('Preferred Lunch Schedule', 'What time should we have lunch?', 'Meal', '["11:30 AM","12:00 PM","12:30 PM","1:00 PM"]'::jsonb, 1, 'Draft', 4),
  ('Preferred Exchange Gift Mechanics', 'How should we distribute our exchange gifts? (Unisex gifts, optional participation)', 'Exchange Gift', '["Random number draw","Pick a random gift","Musical gift passing","Random name draw during the event"]'::jsonb, 1, 'Draft', 5),
  ('Preferred Event Flow', 'What kind of event schedule would you prefer?', 'Schedule', '["More games and activities","Balanced activities and free time","More swimming and relaxation","Flexible schedule"]'::jsonb, 1, 'Draft', 6)
on conflict (title) do nothing;

-- RPCs
create or replace function public.gatherly_itinerary_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  adm boolean := public.gatherly_is_admin();
  evt public.gatherly_event%rowtype;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into evt from public.gatherly_event where id = 1;

  return jsonb_build_object(
    'event', jsonb_build_object(
      'name', coalesce(evt.event_name, 'BSIT 4D Year-End Party 2026'),
      'description', coalesce(evt.event_description, ''),
      'location', coalesce(evt.event_location, 'Marinduque'),
      'outing_date', evt.outing_date,
      'expected_participants', coalesce(evt.expected_participants, 32),
      'status', coalesce(evt.event_status, 'Planning'),
      'venue', coalesce(evt.venue, ''),
      'banner_url', coalesce(evt.banner_url, '')
    ),
    'days', coalesce((select jsonb_agg(to_jsonb(d) order by d.sort_order, d.day_number) from public.gatherly_itinerary_days d), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order, c.name) from public.gatherly_itinerary_categories c), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(g.name order by g.sort_order, g.name) from public.gatherly_prep_groups g), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(to_jsonb(i) order by i.sort_order, i.start_time nulls last, i.id)
      from public.gatherly_itinerary_items i
      join public.gatherly_itinerary_days d on d.id = i.day_id
      where adm or (i.visible and d.status in ('Proposed','Published','Finalized'))
    ), '[]'::jsonb),
    'polls', coalesce((
      select jsonb_agg(
        to_jsonb(p) || jsonb_build_object(
          'total_votes', (select count(*)::integer from public.gatherly_itinerary_poll_votes v where v.poll_id = p.id),
          'own_choices', coalesce((select to_jsonb(v.choices) from public.gatherly_itinerary_poll_votes v where v.poll_id = p.id and v.member_id = auth.uid()), '[]'::jsonb),
          'tallies', coalesce((
            select jsonb_object_agg(opt, cnt)
            from (
              select unnest(v.choices) as opt, count(*)::integer as cnt
              from public.gatherly_itinerary_poll_votes v
              where v.poll_id = p.id
              group by 1
            ) t
          ), '{}'::jsonb)
        ) order by p.sort_order, p.id
      )
      from public.gatherly_itinerary_polls p
      where adm or p.status <> 'Draft'
    ), '[]'::jsonb),
    'suggestions', coalesce((
      select jsonb_agg(
        to_jsonb(s) || jsonb_build_object('author', m.name)
        order by s.created_at desc
      )
      from public.gatherly_itinerary_suggestions s
      join public.gatherly_members m on m.id = s.member_id
      where adm or s.member_id = auth.uid()
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.gatherly_itinerary_item_upsert(doc jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target_id uuid;
  day_ref uuid := (doc->>'day_id')::uuid;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if day_ref is null then
    select id into day_ref from public.gatherly_itinerary_days order by sort_order, day_number limit 1;
  end if;

  if doc ? 'id' and nullif(doc->>'id','') is not null then
    target_id := (doc->>'id')::uuid;
    update public.gatherly_itinerary_items
    set day_id = day_ref,
        title = trim(doc->>'title'),
        description = coalesce(trim(doc->>'description'), ''),
        category = coalesce(nullif(trim(doc->>'category'),''), 'Other'),
        start_time = nullif(doc->>'start_time','')::time,
        end_time = nullif(doc->>'end_time','')::time,
        duration_mins = coalesce((doc->>'duration_mins')::integer, 30),
        location = coalesce(trim(doc->>'location'), ''),
        assigned_group = coalesce(trim(doc->>'assigned_group'), ''),
        materials = coalesce(trim(doc->>'materials'), ''),
        notes = coalesce(trim(doc->>'notes'), ''),
        status = coalesce(nullif(doc->>'status',''), 'Draft'),
        parallel_ok = coalesce((doc->>'parallel_ok')::boolean, false),
        visible = coalesce((doc->>'visible')::boolean, true),
        updated_at = now()
    where id = target_id
    returning id into target_id;
  else
    insert into public.gatherly_itinerary_items
      (day_id, title, description, category, start_time, end_time, duration_mins, location, assigned_group, materials, notes, status, parallel_ok, visible, sort_order)
    values (
      day_ref,
      trim(doc->>'title'),
      coalesce(trim(doc->>'description'), ''),
      coalesce(nullif(trim(doc->>'category'),''), 'Other'),
      nullif(doc->>'start_time','')::time,
      nullif(doc->>'end_time','')::time,
      coalesce((doc->>'duration_mins')::integer, 30),
      coalesce(trim(doc->>'location'), ''),
      coalesce(trim(doc->>'assigned_group'), ''),
      coalesce(trim(doc->>'materials'), ''),
      coalesce(trim(doc->>'notes'), ''),
      coalesce(nullif(doc->>'status',''), 'Draft'),
      coalesce((doc->>'parallel_ok')::boolean, false),
      coalesce((doc->>'visible')::boolean, true),
      coalesce((select max(sort_order) + 1 from public.gatherly_itinerary_items where day_id = day_ref), 1)
    )
    returning id into target_id;
  end if;
  return target_id;
end;
$$;

create or replace function public.gatherly_itinerary_item_delete(target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  delete from public.gatherly_itinerary_items where id = target;
  return found;
end;
$$;

create or replace function public.gatherly_itinerary_item_move(target uuid, direction text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  cur public.gatherly_itinerary_items%rowtype;
  neighbor public.gatherly_itinerary_items%rowtype;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  select * into cur from public.gatherly_itinerary_items where id = target for update;
  if not found then return false; end if;
  if direction = 'up' then
    select * into neighbor from public.gatherly_itinerary_items
      where day_id = cur.day_id and sort_order < cur.sort_order
      order by sort_order desc limit 1 for update;
  elsif direction = 'down' then
    select * into neighbor from public.gatherly_itinerary_items
      where day_id = cur.day_id and sort_order > cur.sort_order
      order by sort_order asc limit 1 for update;
  else return false; end if;
  if neighbor.id is not null then
    update public.gatherly_itinerary_items set sort_order = neighbor.sort_order where id = cur.id;
    update public.gatherly_itinerary_items set sort_order = cur.sort_order where id = neighbor.id;
  end if;
  return true;
end;
$$;

create or replace function public.gatherly_itinerary_day_status(target uuid, next_status text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if next_status not in ('Draft','Proposed','Published','Finalized') then return false; end if;
  update public.gatherly_itinerary_days set status = next_status where id = target;
  if found and next_status in ('Published','Finalized') and to_regclass('public.gatherly_announcements') is not null then
    insert into public.gatherly_announcements(title, body, pinned, author)
    values (
      case when next_status = 'Finalized' then 'Final Event Itinerary Announced' else 'Proposed Event Schedule Published' end,
      'The event itinerary has been updated to ' || next_status || '. Open Itinerary & Schedule to review the timeline.',
      false,
      auth.uid()
    );
  end if;
  return found;
end;
$$;

create or replace function public.gatherly_itinerary_poll_phase(target uuid, next_status text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if next_status not in ('Draft','Open','Closed','Finalized') then return false; end if;
  update public.gatherly_itinerary_polls set status = next_status where id = target;
  return found;
end;
$$;

create or replace function public.gatherly_itinerary_poll_vote(target uuid, chosen text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  p public.gatherly_itinerary_polls%rowtype;
  allowed text[];
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;
  select * into p from public.gatherly_itinerary_polls where id = target;
  if not found or p.status <> 'Open' then return false; end if;
  select coalesce(array_agg(x), '{}'::text[]) into allowed from jsonb_array_elements_text(p.options) x;
  if cardinality(chosen) < 1 or cardinality(chosen) > p.max_choices or not (chosen <@ allowed) then return false; end if;
  insert into public.gatherly_itinerary_poll_votes(poll_id, member_id, choices, updated_at)
  values (target, auth.uid(), chosen, now())
  on conflict (poll_id, member_id) do update set choices = excluded.choices, updated_at = now();
  return true;
end;
$$;

create or replace function public.gatherly_itinerary_suggestion_submit(doc jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;
  insert into public.gatherly_itinerary_suggestions(member_id, title, description, category, suggested_time, suggested_duration, reason)
  values (
    auth.uid(),
    trim(doc->>'title'),
    trim(doc->>'description'),
    coalesce(nullif(trim(doc->>'category'),''), 'Other'),
    coalesce(trim(doc->>'suggested_time'), ''),
    coalesce(trim(doc->>'suggested_duration'), ''),
    coalesce(trim(doc->>'reason'), '')
  )
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.gatherly_itinerary_suggestion_review(target uuid, next_status text, feedback text default '') returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if next_status not in ('Pending Review','Approved','Rejected','Added to Itinerary') then return false; end if;
  update public.gatherly_itinerary_suggestions
  set status = next_status, admin_feedback = coalesce(trim(feedback),''), updated_at = now()
  where id = target;
  return found;
end;
$$;

revoke all on function
  public.gatherly_itinerary_read(),
  public.gatherly_itinerary_item_upsert(jsonb),
  public.gatherly_itinerary_item_delete(uuid),
  public.gatherly_itinerary_item_move(uuid, text),
  public.gatherly_itinerary_day_status(uuid, text),
  public.gatherly_itinerary_poll_phase(uuid, text),
  public.gatherly_itinerary_poll_vote(uuid, text[]),
  public.gatherly_itinerary_suggestion_submit(jsonb),
  public.gatherly_itinerary_suggestion_review(uuid, text, text) from public, anon;

grant execute on function
  public.gatherly_itinerary_read(),
  public.gatherly_itinerary_item_upsert(jsonb),
  public.gatherly_itinerary_item_delete(uuid),
  public.gatherly_itinerary_item_move(uuid, text),
  public.gatherly_itinerary_day_status(uuid, text),
  public.gatherly_itinerary_poll_phase(uuid, text),
  public.gatherly_itinerary_poll_vote(uuid, text[]),
  public.gatherly_itinerary_suggestion_submit(jsonb),
  public.gatherly_itinerary_suggestion_review(uuid, text, text) to authenticated;

commit;
