begin;

-- 1. Storage bucket for Gatherly visual assets (banners, food, activities, resorts, exchange gift)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gatherly-assets', 'gatherly-assets', true, 5242880, array['image/webp','image/jpeg','image/png','image/svg+xml'])
on conflict (id) do nothing;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='gatherly_assets_read') then
    create policy gatherly_assets_read on storage.objects for select using (bucket_id = 'gatherly-assets');
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='gatherly_assets_admin_write') then
    create policy gatherly_assets_admin_write on storage.objects for insert to authenticated
      with check (bucket_id = 'gatherly-assets' and public.gatherly_is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='gatherly_assets_admin_delete') then
    create policy gatherly_assets_admin_delete on storage.objects for delete to authenticated
      using (bucket_id = 'gatherly-assets' and public.gatherly_is_admin());
  end if;
end $$;

-- 2. Extend gatherly_event with editable planning metadata (leaving date, time, budget, contribution NULL until configured)
alter table public.gatherly_event
  add column if not exists event_name text not null default 'BSIT 4D Year-End Party 2026',
  add column if not exists event_description text not null default 'A year-end celebration and bonding activity for BSIT 4D students.',
  add column if not exists expected_participants integer not null default 32 check (expected_participants between 1 and 500),
  add column if not exists start_time time,
  add column if not exists end_time time,
  add column if not exists event_location text not null default 'Marinduque',
  add column if not exists event_status text not null default 'Planning' check (event_status in ('Planning','Ready','Ongoing','Completed','Archived')),
  add column if not exists timezone text not null default 'Asia/Manila',
  add column if not exists event_budget numeric(12,2) check (event_budget is null or event_budget >= 0),
  add column if not exists contribution_amount numeric(10,2) check (contribution_amount is null or contribution_amount >= 0),
  add column if not exists banner_url text not null default '';

update public.gatherly_event
set event_name = coalesce(nullif(event_name, ''), 'BSIT 4D Year-End Party 2026'),
    event_description = coalesce(nullif(event_description, ''), 'A year-end celebration and bonding activity for BSIT 4D students.'),
    event_location = coalesce(nullif(event_location, ''), 'Marinduque')
where id = 1;

-- Allow unconfigured budget (NULL) on venue poll while preserving existing value if admin set one
alter table public.gatherly_venue_poll
  alter column budget_php drop not null,
  alter column budget_php drop default;

-- 3. Preparation Milestones (12 editable milestones, initially pending)
create table if not exists public.gatherly_milestones (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (char_length(trim(title)) between 1 and 120),
  sort_order integer not null default 0,
  completed boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.gatherly_milestones enable row level security;
revoke all on public.gatherly_milestones from anon, authenticated;

insert into public.gatherly_milestones(title, sort_order, completed)
values
  ('Event date confirmation', 1, false),
  ('Attendance collection', 2, false),
  ('Venue research', 3, false),
  ('Venue voting', 4, false),
  ('Venue finalization', 5, false),
  ('Budget planning', 6, false),
  ('Contribution planning', 7, false),
  ('Food planning', 8, false),
  ('Games preparation', 9, false),
  ('Group assignments', 10, false),
  ('Itinerary finalization', 11, false),
  ('Event readiness', 12, false)
on conflict (title) do nothing;

-- 4. Food & Meal Planning Catalog (17 editable items, draft poll, NULL prices/quantities, 0 votes)
create table if not exists public.gatherly_food_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 120),
  category text not null check (category in ('Main Dishes','Side Dishes','Snacks and Desserts','Drinks')),
  description text not null default '',
  quantity_note text,
  estimated_price numeric(10,2),
  assigned_group text,
  status text not null default 'Draft',
  image_url text not null default '',
  sort_order integer not null default 0
);
alter table public.gatherly_food_catalog enable row level security;
revoke all on public.gatherly_food_catalog from anon, authenticated;

insert into public.gatherly_food_catalog(name, category, description, sort_order) values
  ('Pork barbecue', 'Main Dishes', 'Marinated skewered pork grilled fresh for group sharing.', 1),
  ('Chicken barbecue', 'Main Dishes', 'Savory grilled chicken skewers.', 2),
  ('Fried chicken', 'Main Dishes', 'Crispy party-tray fried chicken.', 3),
  ('Pork adobo', 'Main Dishes', 'Classic Filipino braised pork adobo.', 4),
  ('Pancit bihon', 'Main Dishes', 'Stir-fried rice noodles with vegetables and meat.', 5),
  ('Lumpiang Shanghai', 'Main Dishes', 'Crispy bite-sized Filipino spring rolls.', 6),
  ('Rice', 'Side Dishes', 'Steamed white rice for the group.', 7),
  ('Grilled hotdogs', 'Side Dishes', 'Party-style grilled hotdogs on skewers.', 8),
  ('Salted egg and tomato', 'Side Dishes', 'Fresh ensaladang itlog na maalat at kamatis.', 9),
  ('Chips', 'Snacks and Desserts', 'Assorted snack chips for merienda.', 10),
  ('Sandwiches', 'Snacks and Desserts', 'Easy-to-serve group sandwiches.', 11),
  ('Fruit salad', 'Snacks and Desserts', 'Chilled creamy Filipino fruit salad.', 12),
  ('Graham dessert', 'Snacks and Desserts', 'Chilled mango/graham icebox cake.', 13),
  ('Bottled water', 'Drinks', 'Chilled drinking water for everyone.', 14),
  ('Soft drinks', 'Drinks', 'Assorted sodas for meal pairing.', 15),
  ('Juice', 'Drinks', 'Refreshing fruit juice pitcher/packs.', 16),
  ('Iced tea', 'Drinks', 'Chilled iced tea for the outing.', 17)
on conflict (name) do nothing;

-- 5. Games & Activities Catalog (12 editable activities, prize budget NULL, 0 votes)
create table if not exists public.gatherly_game_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 120),
  description text not null default '',
  mechanics text not null default '',
  materials text not null default '',
  suggested_duration text not null default '20–30 mins',
  suggested_players text not null default 'All participants',
  prize_budget numeric(10,2),
  status text not null default 'Draft',
  image_url text not null default '',
  sort_order integer not null default 0
);
alter table public.gatherly_game_catalog enable row level security;
revoke all on public.gatherly_game_catalog from anon, authenticated;

insert into public.gatherly_game_catalog(name, description, mechanics, materials, suggested_duration, suggested_players, sort_order) values
  ('Pinoy Henyo', 'Classic word-guessing party game in pairs.', 'One player guesses the secret word using yes/no/maybe questions within 2 minutes.', 'Word cards, timer, headband/tape', '25 mins', 'Pairs / Teams', 1),
  ('Bring Me', 'Fast-paced scavenger rush for fun items.', 'Host calls out an item; first participant to bring it wins the round.', 'Host checklist, mic/speaker', '15 mins', 'All participants', 2),
  ('Hep Hep Hooray', 'High-energy reflex and rhythm elimination game.', 'Clap and shout Hep Hep or raise hands for Hooray following the host cue.', 'None (optional speaker)', '15 mins', 'All participants', 3),
  ('Charades', 'Silent acting team guessing game.', 'Act out movie, song, or course-related phrases without speaking.', 'Prompt slips, timer', '25 mins', '2–4 teams', 4),
  ('Human Bingo', 'Icebreaker mingling challenge.', 'Find classmates who match each bingo square to complete a line.', 'Printed bingo cards, pens', '20 mins', 'All participants', 5),
  ('Amazing Race', 'Multi-station team-building relay.', 'Teams complete mini-challenges at stations around the resort.', 'Station clues, cones, cups, rope', '45 mins', '4 teams', 6),
  ('Tug of War', 'Classic team strength challenge.', 'Two teams pull on opposite ends of a rope across the center marker.', 'Heavy rope, center marker', '20 mins', '2–4 teams', 7),
  ('Water Relay', 'Refreshing poolside or beachfront relay.', 'Pass water down the line using cups/sponges to fill the team bucket first.', 'Buckets, plastic cups/sponges', '25 mins', '2–4 teams', 8),
  ('Volleyball', 'Casual friendly team volleyball.', 'Friendly rally or mini-set matches between mixed teams.', 'Volleyball, portable net', '40 mins', '12+ players', 9),
  ('Swimming', 'Open swimming and pool/beach relaxation.', 'Free swim and group poolside bonding.', 'Swimwear, towels', 'Flexible', 'All participants', 10),
  ('Karaoke Challenge', 'Sing-off and group videoke session.', 'Participants sing crowd favorites or duet challenges.', 'Videoke/speaker & mic', '60 mins', 'All participants', 11),
  ('Guess the Song', 'Intro-clip music trivia showdown.', 'Play the first few seconds of a track; first team to name title/artist scores.', 'Playlist, Bluetooth speaker', '20 mins', 'Teams', 12)
on conflict (name) do nothing;

-- 6. Draft Itinerary (15 editable suggested activities, no finalized times/date)
create table if not exists public.gatherly_draft_itinerary (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (char_length(trim(title)) between 1 and 120),
  description text not null default '',
  assigned_group text,
  status text not null default 'Draft',
  sort_order integer not null default 0
);
alter table public.gatherly_draft_itinerary enable row level security;
revoke all on public.gatherly_draft_itinerary from anon, authenticated;

insert into public.gatherly_draft_itinerary(title, description, sort_order) values
  ('Assembly and attendance checking', 'Meet at the designated assembly point and check attendance.', 1),
  ('Departure', 'Convoy departure toward the selected Marinduque resort.', 2),
  ('Resort arrival', 'Check-in, cottage setup, and settling in.', 3),
  ('Opening program', 'Short welcome message and group orientation.', 4),
  ('Group games', 'Icebreakers and team-building games.', 5),
  ('Swimming and free time', 'Pool/beach time and relaxation.', 6),
  ('Lunch', 'Shared group lunch prepared by the food committee.', 7),
  ('Bonding activities', 'Casual hangout, music, and photo sessions.', 8),
  ('Team-building activities', 'Relay and group challenges.', 9),
  ('Exchange gift', 'Optional unisex random gift exchange.', 10),
  ('Snacks', 'Afternoon merienda and refreshments.', 11),
  ('Awarding', 'Game winners and fun recognition awards.', 12),
  ('Group photographs', 'Official BSIT 4D batch and group photos.', 13),
  ('Cleanup', 'Pack up cottages and leave the venue spotless.', 14),
  ('Departure from resort', 'Safe trip back home.', 15)
on conflict (title) do nothing;

-- 7. Exchange Gift Configuration (Optional, Unisex, value NULL, random distribution — NO Monito Monita)
create table if not exists public.gatherly_exchange_gift (
  id integer primary key check (id = 1),
  participation text not null default 'Optional',
  gift_type text not null default 'Unisex',
  gift_value numeric(10,2),
  exchange_method text not null default 'Random gift distribution during the event',
  notes text not null default 'Only attendees who opt in need to bring a unisex gift. No predetermined Monito Monita recipients.',
  updated_at timestamptz not null default now()
);
alter table public.gatherly_exchange_gift enable row level security;
revoke all on public.gatherly_exchange_gift from anon, authenticated;

insert into public.gatherly_exchange_gift(id) values (1) on conflict (id) do nothing;

-- 8. Four Preparation Groups (0 assigned members initially)
create table if not exists public.gatherly_prep_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 120),
  description text not null default '',
  allow_join boolean not null default false,
  sort_order integer not null default 0
);
alter table public.gatherly_prep_groups enable row level security;
revoke all on public.gatherly_prep_groups from anon, authenticated;

insert into public.gatherly_prep_groups(name, description, sort_order) values
  ('Food and Preparation', 'Responsible for meal preparation, food distribution, and supplies.', 1),
  ('Games and Entertainment', 'Responsible for game mechanics, prizes, music, and entertainment.', 2),
  ('Logistics and Transportation', 'Responsible for transportation, venue coordination, and equipment.', 3),
  ('Documentation and Cleanup', 'Responsible for photographs, videos, documentation, and cleanup.', 4)
on conflict (name) do nothing;

-- 9. Editable Preparation Checklist Tasks (17 pending tasks, unassigned)
create table if not exists public.gatherly_prep_checklist (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (char_length(trim(title)) between 1 and 140),
  priority text not null default 'Normal' check (priority in ('Low','Normal','High')),
  status text not null default 'Pending' check (status in ('Pending','In Progress','Completed')),
  sort_order integer not null default 0
);
alter table public.gatherly_prep_checklist enable row level security;
revoke all on public.gatherly_prep_checklist from anon, authenticated;

insert into public.gatherly_prep_checklist(title, priority, sort_order) values
  ('Finalize event date', 'High', 1),
  ('Collect attendance responses', 'High', 2),
  ('Confirm resort rates', 'High', 3),
  ('Open venue voting', 'High', 4),
  ('Finalize selected venue', 'High', 5),
  ('Reserve cottages', 'High', 6),
  ('Discuss event budget', 'High', 7),
  ('Finalize contribution amount', 'High', 8),
  ('Finalize food menu', 'Normal', 9),
  ('Assign preparation groups', 'Normal', 10),
  ('Prepare game materials', 'Normal', 11),
  ('Prepare prizes', 'Normal', 12),
  ('Finalize transportation', 'Normal', 13),
  ('Finalize exchange gift mechanics', 'Low', 14),
  ('Finalize itinerary', 'Normal', 15),
  ('Prepare emergency supplies', 'Normal', 16),
  ('Confirm event readiness', 'High', 17)
on conflict (title) do nothing;

-- 10. Five Unpublished Draft Announcements (never auto-published)
create table if not exists public.gatherly_draft_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (char_length(trim(title)) between 1 and 120),
  body text not null default '',
  category text not null default 'General',
  published boolean not null default false,
  sort_order integer not null default 0
);
alter table public.gatherly_draft_announcements enable row level security;
revoke all on public.gatherly_draft_announcements from anon, authenticated;

insert into public.gatherly_draft_announcements(title, body, category, sort_order) values
  ('Welcome to Gatherly', 'Welcome to our BSIT 4D Year-End Party 2026 planner! Confirm your attendance and explore the resort options.', 'General', 1),
  ('Attendance confirmation', 'Please submit your attendance (Going, Undecided, or Pass) so we can finalize our headcount.', 'Attendance', 2),
  ('Venue selection', 'Review the four Marinduque resort options and cast your vote once venue voting opens.', 'Venue', 3),
  ('Food and activity planning', 'Check out the proposed food menu, games, and optional unisex exchange gift.', 'Planning', 4),
  ('Event preparation reminders', 'Review your tasks, packing list, and ride arrangements before the outing.', 'Preparation', 5)
on conflict (title) do nothing;

-- 11. Dashboard Overview RPC (real data only — zero fake members/votes/payments)
create or replace function public.gatherly_home_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  evt public.gatherly_event%rowtype;
  adm boolean := public.gatherly_is_admin();
  reg_count integer;
  ms_total integer;
  ms_done integer;
  ann_rows jsonb := '[]'::jsonb;
  collected_cents bigint := 0;
  expenses_cents bigint := 0;
begin
  if not exists(select 1 from public.gatherly_members where id=auth.uid() and state='active')
  then raise insufficient_privilege; end if;

  select * into evt from public.gatherly_event where id = 1;
  select count(*)::integer into reg_count from public.gatherly_members where state = 'active';
  select count(*)::integer, count(*) filter (where completed)::integer into ms_total, ms_done from public.gatherly_milestones;

  if to_regclass('public.gatherly_announcements') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'body',a.body,'pinned',a.pinned,'published',a.created_at)
        order by a.pinned desc, a.created_at desc), '[]'::jsonb)
      from (select id, title, body, pinned, created_at from public.gatherly_announcements order by pinned desc, created_at desc limit 5) a
    $q$ into ann_rows;
  end if;

  return jsonb_build_object(
    'event', jsonb_build_object(
      'name', evt.event_name,
      'description', evt.event_description,
      'expected_participants', evt.expected_participants,
      'outing_date', evt.outing_date,
      'start_time', evt.start_time,
      'end_time', evt.end_time,
      'location', evt.event_location,
      'venue', evt.venue,
      'status', evt.event_status,
      'timezone', evt.timezone,
      'budget', evt.event_budget,
      'contribution', evt.contribution_amount,
      'banner_url', evt.banner_url
    ),
    'registered_members', reg_count,
    'collected_cents', collected_cents,
    'expenses_cents', expenses_cents,
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'completed',completed) order by sort_order, id) from public.gatherly_milestones), '[]'::jsonb),
    'milestone_pct', case when ms_total > 0 then round((ms_done::numeric / ms_total::numeric) * 100)::integer else 0 end,
    'announcements', ann_rows,
    'exchange_gift', (select jsonb_build_object('participation',participation,'gift_type',gift_type,'gift_value',gift_value,'exchange_method',exchange_method,'notes',notes) from public.gatherly_exchange_gift where id = 1),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description) order by sort_order, id) from public.gatherly_prep_groups), '[]'::jsonb),
    'counts', jsonb_build_object(
      'food', (select count(*)::integer from public.gatherly_food_catalog),
      'games', (select count(*)::integer from public.gatherly_game_catalog),
      'itinerary_draft', (select count(*)::integer from public.gatherly_draft_itinerary),
      'tasks_pending', (select count(*)::integer from public.gatherly_prep_checklist where status <> 'Completed'),
      'draft_announcements', case when adm then (select count(*)::integer from public.gatherly_draft_announcements where not published) else 0 end
    )
  );
end;
$$;

create or replace function public.gatherly_milestone_toggle(target uuid, done boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  update public.gatherly_milestones set completed = done, updated_at = now() where id = target;
  return found;
end;
$$;

revoke all on function public.gatherly_home_overview(), public.gatherly_milestone_toggle(uuid, boolean) from public, anon;
grant execute on function public.gatherly_home_overview(), public.gatherly_milestone_toggle(uuid, boolean) to authenticated;

commit;
