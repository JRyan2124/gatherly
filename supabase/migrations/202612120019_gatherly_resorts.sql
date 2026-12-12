begin;

alter table public.gatherly_venue_options
  add column if not exists cottage_options jsonb not null default '[]'::jsonb,
  add column if not exists amenities text[] not null default '{}'::text[],
  add column if not exists maps_url text not null default '',
  add column if not exists source_url text not null default '',
  add column if not exists contact_info text not null default '',
  add column if not exists rate_status text not null default 'estimated' check (rate_status in ('estimated','verified')),
  add column if not exists visible boolean not null default true,
  add column if not exists sort_order integer not null default 0;

alter table public.gatherly_venue_poll
  add column if not exists deadline timestamptz,
  add column if not exists finalized_option_id uuid references public.gatherly_venue_options(id) on delete set null,
  add column if not exists budget_php numeric(10,2) not null default 11000 check (budget_php >= 0),
  add column if not exists default_participants integer not null default 32 check (default_participants between 1 and 500),
  add column if not exists default_cottages integer not null default 2 check (default_cottages between 0 and 50),
  add column if not exists show_live_totals boolean not null default false;

alter table public.gatherly_venue_receipts
  add column if not exists option_id uuid references public.gatherly_venue_options(id) on delete set null;

alter table public.gatherly_venue_ballots
  drop constraint if exists gatherly_venue_ballots_option_id_fkey,
  add constraint gatherly_venue_ballots_option_id_fkey
    foreign key (option_id) references public.gatherly_venue_options(id) on delete cascade;

create table if not exists public.gatherly_venue_photos (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.gatherly_venue_options(id) on delete cascade,
  position integer not null default 0,
  caption text not null default '' check (char_length(caption) <= 160),
  source_url text not null default '' check (char_length(source_url) <= 400),
  photo text not null check (length(photo) <= 1398104 and photo ~ '^[A-Za-z0-9+/]+={0,2}$'),
  photo_type text not null check (photo_type in ('image/jpeg','image/png','image/webp')),
  created_at timestamptz not null default now()
);

alter table public.gatherly_venue_photos enable row level security;
revoke all on public.gatherly_venue_photos from anon, authenticated;

-- Seed the four official Marinduque resort options (idempotent by title)
insert into public.gatherly_venue_options
  (title, location, details, entrance, cottage, cottage_options, amenities, maps_url, source_url, contact_info, rate_status, visible, sort_order)
select v.title, v.location, v.details, v.entrance, v.cottage, v.cottage_options::jsonb, v.amenities, v.maps_url, v.source_url, v.contact_info, 'estimated', true, v.sort_order
from (values
  (
    'Freedom Eco Adventure Park',
    'Bunganay, Boac, Marinduque',
    'Eco-adventure and leisure park in Barangay Bunganay featuring swimming pools, open cottages, and recreational areas for group outings and year-end parties.',
    125.00, 800.00,
    '[{"label":"Small Cottage","price":800,"capacity":8},{"label":"Medium Cottage","price":1200,"capacity":12},{"label":"Large Cottage","price":1500,"capacity":18}]',
    array['Swimming pools','Cottages','Recreational areas'],
    'https://www.google.com/maps/search/?api=1&query=Freedom+Eco+Adventure+Park+Bunganay+Boac+Marinduque',
    'https://www.facebook.com/search/pages/?q=Freedom%20Eco%20Adventure%20Park%20Marinduque',
    'Inquire via official Facebook page',
    1
  ),
  (
    'Pinky''s Taha Beach Resort',
    'Dili, Gasan, Marinduque',
    'Coastal beach resort in Gasan offering swimming pool access, beachfront relaxation, cottages, and western sunset views ideal for group gatherings.',
    125.00, 800.00,
    '[{"label":"Small Cottage","price":800,"capacity":8},{"label":"Medium Cottage","price":1200,"capacity":12},{"label":"Large Cottage","price":1500,"capacity":18}]',
    array['Swimming pool','Beachfront','Cottages','Sunset view'],
    'https://www.google.com/maps/search/?api=1&query=Pinky''s+Taha+Beach+Resort+Dili+Gasan+Marinduque',
    'https://www.facebook.com/search/pages/?q=Pinky%27s%20Taha%20Beach%20Resort%20Marinduque',
    'Inquire via official Facebook page',
    2
  ),
  (
    'Sunflower Farm and Resort',
    'Mangiliol, Gasan, Marinduque',
    'Scenic garden and farm resort in Barangay Mangiliol with a swimming pool, flower gardens, nature views, and affordable cottages for day or group trips.',
    100.00, 500.00,
    '[{"label":"Small Cottage","price":500,"capacity":6},{"label":"Medium Cottage","price":800,"capacity":10},{"label":"Large Cottage","price":1200,"capacity":16}]',
    array['Swimming pool','Garden','Nature views','Cottages'],
    'https://www.google.com/maps/search/?api=1&query=Sunflower+Farm+and+Resort+Mangiliol+Gasan+Marinduque',
    'https://www.facebook.com/search/pages/?q=Sunflower%20Farm%20and%20Resort%20Mangiliol%20Gasan',
    'Inquire via official Facebook page',
    3
  ),
  (
    'AML''s Resort',
    'Poras, Boac, Marinduque',
    'Inland pool and cabana resort in Barangay Purok Rose, Poras (about 10–15 minutes from Boac town center), offering swimming pool access, cabanas, and a dedicated gathering area.',
    125.00, 500.00,
    '[{"label":"Small Cabana","price":500,"capacity":6},{"label":"Medium Cabana","price":700,"capacity":10},{"label":"Large Cabana","price":1000,"capacity":15}]',
    array['Swimming pool','Cabanas','Gathering area'],
    'https://www.google.com/maps/search/?api=1&query=AML''s+Resort+Poras+Boac+Marinduque',
    'https://www.facebook.com/search/pages/?q=AML%27s%20Resort%20Boac%20Marinduque',
    '+63 967 048 8812 · 9:00 AM – 9:00 PM',
    4
  )
) as v(title, location, details, entrance, cottage, cottage_options, amenities, maps_url, source_url, contact_info, sort_order)
where not exists (
  select 1 from public.gatherly_venue_options existing
  where lower(trim(existing.title)) = lower(trim(v.title))
);

create or replace function public.gatherly_venue_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  poll_row public.gatherly_venue_poll%rowtype;
  adm boolean := public.gatherly_is_admin();
  total_ballots integer;
  results_available boolean;
  effective_state text;
  own_option uuid;
  going_total integer;
begin
  if not exists(select 1 from public.gatherly_members where id=auth.uid() and state='active')
  then raise insufficient_privilege; end if;

  select * into poll_row from public.gatherly_venue_poll where id=1;
  effective_state := case
    when poll_row.state = 'open' and poll_row.deadline is not null and poll_row.deadline <= now() then 'closed'
    else poll_row.state
  end;

  select count(*)::integer into total_ballots from public.gatherly_venue_ballots;
  results_available := (effective_state = 'closed' and total_ballots >= 3)
    or (poll_row.show_live_totals and total_ballots >= 3)
    or (poll_row.finalized_option_id is not null and total_ballots >= 1);

  select option_id into own_option from public.gatherly_venue_receipts where member_id = auth.uid();
  select count(*)::integer into going_total
    from public.gatherly_rsvps r
    join public.gatherly_members m on m.id = r.member_id
    where m.state = 'active' and r.status = 'Going';

  return jsonb_build_object(
    'state', effective_state,
    'raw_state', poll_row.state,
    'deadline', poll_row.deadline,
    'finalized_option_id', poll_row.finalized_option_id,
    'budget_php', poll_row.budget_php,
    'default_participants', poll_row.default_participants,
    'default_cottages', poll_row.default_cottages,
    'show_live_totals', poll_row.show_live_totals,
    'going_count', going_total,
    'total_votes', case when results_available then total_ballots else 0 end,
    'results_available', results_available,
    'voted', exists(select 1 from public.gatherly_venue_receipts where member_id=auth.uid()),
    'own_choice', own_option,
    'options', coalesce((
      select jsonb_agg(
        (to_jsonb(o) - 'photo' - 'photo_type') || jsonb_build_object(
          'photo_available', o.photo is not null,
          'gallery', coalesce((
            select jsonb_agg(jsonb_build_object('id', gp.id, 'caption', gp.caption, 'source_url', gp.source_url, 'position', gp.position) order by gp.position, gp.created_at, gp.id)
            from public.gatherly_venue_photos gp where gp.option_id = o.id
          ), '[]'::jsonb),
          'votes', case when results_available then
            (select count(*)::integer from public.gatherly_venue_ballots b where b.option_id=o.id) end
        )
        order by o.sort_order, o.title, o.id
      )
      from public.gatherly_venue_options o
      where (adm or o.visible)
        and (effective_state <> 'draft' or adm)
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.gatherly_venue_photo_item(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('photo', gp.photo, 'photo_type', gp.photo_type)
  from public.gatherly_venue_photos gp
  join public.gatherly_venue_options o on o.id = gp.option_id
  cross join public.gatherly_venue_poll p
  where gp.id = target and p.id = 1
    and (public.gatherly_is_admin() or (o.visible and p.state <> 'draft'))
    and exists(select 1 from public.gatherly_members where id=auth.uid() and state='active');
$$;

create or replace function public.gatherly_venue_upsert(option_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  target_id uuid;
  cottage_arr jsonb;
  amenity_arr text[];
  base_cottage numeric(10,2);
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;

  cottage_arr := coalesce(option_data->'cottage_options', '[]'::jsonb);
  select coalesce(array_agg(x), '{}'::text[]) into amenity_arr
    from jsonb_array_elements_text(coalesce(option_data->'amenities', '[]'::jsonb)) x;
  base_cottage := coalesce((option_data->>'cottage')::numeric, 0);

  if option_data ? 'id' and nullif(option_data->>'id', '') is not null then
    target_id := (option_data->>'id')::uuid;
    update public.gatherly_venue_options
    set title = trim(option_data->>'title'),
        location = trim(option_data->>'location'),
        details = coalesce(trim(option_data->>'details'), ''),
        entrance = (option_data->>'entrance')::numeric,
        cottage = base_cottage,
        cottage_options = cottage_arr,
        amenities = amenity_arr,
        maps_url = coalesce(trim(option_data->>'maps_url'), ''),
        source_url = coalesce(trim(option_data->>'source_url'), ''),
        contact_info = coalesce(trim(option_data->>'contact_info'), ''),
        rate_status = case when option_data->>'rate_status' = 'verified' then 'verified' else 'estimated' end,
        visible = coalesce((option_data->>'visible')::boolean, true),
        photo = case when option_data ? 'photo' then option_data->>'photo' else photo end,
        photo_type = case when option_data ? 'photo_type' then option_data->>'photo_type' else photo_type end
    where id = target_id
    returning id into target_id;
  else
    insert into public.gatherly_venue_options
      (title, location, details, entrance, cottage, cottage_options, amenities, maps_url, source_url, contact_info, rate_status, visible, photo, photo_type, sort_order)
    values (
      trim(option_data->>'title'),
      trim(option_data->>'location'),
      coalesce(trim(option_data->>'details'), ''),
      (option_data->>'entrance')::numeric,
      base_cottage,
      cottage_arr,
      amenity_arr,
      coalesce(trim(option_data->>'maps_url'), ''),
      coalesce(trim(option_data->>'source_url'), ''),
      coalesce(trim(option_data->>'contact_info'), ''),
      case when option_data->>'rate_status' = 'verified' then 'verified' else 'estimated' end,
      coalesce((option_data->>'visible')::boolean, true),
      option_data->>'photo',
      option_data->>'photo_type',
      coalesce((select max(sort_order) + 1 from public.gatherly_venue_options), 1)
    )
    returning id into target_id;
  end if;

  return target_id;
end;
$$;

create or replace function public.gatherly_venue_delete(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  delete from public.gatherly_venue_options where id = target;
  return found;
end;
$$;

create or replace function public.gatherly_venue_photo_add(option_target uuid, photo_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  new_id uuid;
  next_pos integer;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if not exists(select 1 from public.gatherly_venue_options where id = option_target) then return null; end if;
  select coalesce(max(position) + 1, 0) into next_pos from public.gatherly_venue_photos where option_id = option_target;
  insert into public.gatherly_venue_photos(option_id, position, caption, source_url, photo, photo_type)
  values (
    option_target,
    next_pos,
    coalesce(trim(photo_data->>'caption'), ''),
    coalesce(trim(photo_data->>'source_url'), ''),
    photo_data->>'photo',
    photo_data->>'photo_type'
  )
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.gatherly_venue_photo_manage(action text, photo_target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  cur public.gatherly_venue_photos%rowtype;
  neighbor public.gatherly_venue_photos%rowtype;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  select * into cur from public.gatherly_venue_photos where id = photo_target for update;
  if not found then return false; end if;

  if action = 'delete' then
    delete from public.gatherly_venue_photos where id = photo_target;
    return true;
  elsif action = 'move_up' then
    select * into neighbor from public.gatherly_venue_photos
      where option_id = cur.option_id and (position < cur.position or (position = cur.position and created_at < cur.created_at))
      order by position desc, created_at desc limit 1 for update;
  elsif action = 'move_down' then
    select * into neighbor from public.gatherly_venue_photos
      where option_id = cur.option_id and (position > cur.position or (position = cur.position and created_at > cur.created_at))
      order by position asc, created_at asc limit 1 for update;
  else
    return false;
  end if;

  if neighbor.id is not null then
    update public.gatherly_venue_photos set position = neighbor.position where id = cur.id;
    update public.gatherly_venue_photos set position = cur.position where id = neighbor.id;
  end if;
  return true;
end;
$$;

create or replace function public.gatherly_venue_phase(target text) returns boolean
language plpgsql security definer set search_path='' as $$
declare phase text;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  select state into phase from public.gatherly_venue_poll where id=1 for update;
  if target = 'open' and phase in ('draft','closed') and (select count(*) from public.gatherly_venue_options where visible) >= 2 then
    update public.gatherly_venue_poll set state='open', finalized_option_id=null where id=1;
    return true;
  elsif target = 'closed' and phase = 'open' then
    update public.gatherly_venue_poll set state='closed' where id=1;
    return true;
  elsif target = 'reset' then
    delete from public.gatherly_venue_receipts;
    delete from public.gatherly_venue_ballots;
    update public.gatherly_venue_poll set state='draft', finalized_option_id=null where id=1;
    return true;
  end if;
  return false;
end;
$$;

create or replace function public.gatherly_venue_settings(cfg jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  update public.gatherly_venue_poll
  set budget_php = coalesce((cfg->>'budget_php')::numeric, budget_php),
      default_participants = coalesce((cfg->>'default_participants')::integer, default_participants),
      default_cottages = coalesce((cfg->>'default_cottages')::integer, default_cottages),
      deadline = case when cfg ? 'deadline' then nullif(cfg->>'deadline','')::timestamptz else deadline end,
      show_live_totals = coalesce((cfg->>'show_live_totals')::boolean, show_live_totals)
  where id = 1;
  return found;
end;
$$;

create or replace function public.gatherly_venue_finalize(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  chosen public.gatherly_venue_options%rowtype;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  select * into chosen from public.gatherly_venue_options where id = target;
  if not found then return false; end if;

  update public.gatherly_venue_poll
    set state = 'closed', finalized_option_id = chosen.id
    where id = 1;

  update public.gatherly_event
    set venue = chosen.title || ' — ' || chosen.location,
        details = chosen.details
    where id = 1;

  -- Notify all participants via the existing announcements/notification system
  if to_regclass('public.gatherly_announcements') is not null then
    insert into public.gatherly_announcements(title, body, pinned, author)
    values (
      'Official Outing Venue: ' || chosen.title,
      'The official venue has been finalized: ' || chosen.title || ' (' || chosen.location || '). Estimated entrance fee: PHP ' || to_char(chosen.entrance, 'FM999,990.00') || ' per person. Rates are estimated and subject to confirmation.',
      true,
      auth.uid()
    );
  end if;

  return true;
end;
$$;

create or replace function public.gatherly_venue_vote(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  poll_row public.gatherly_venue_poll%rowtype;
  prev_option uuid;
begin
  if not exists(select 1 from public.gatherly_members where id=auth.uid() and state='active')
  then raise insufficient_privilege; end if;

  select * into poll_row from public.gatherly_venue_poll where id=1 for update;
  if poll_row.state <> 'open'
     or (poll_row.deadline is not null and poll_row.deadline <= now())
     or not exists(select 1 from public.gatherly_venue_options where id=target and visible)
  then return false; end if;

  select option_id into prev_option from public.gatherly_venue_receipts where member_id = auth.uid() for update;
  if found then
    if prev_option = target then return true; end if;
    if prev_option is not null then
      delete from public.gatherly_venue_ballots
        where id = (select id from public.gatherly_venue_ballots where option_id = prev_option limit 1);
    end if;
    update public.gatherly_venue_receipts set option_id = target where member_id = auth.uid();
    insert into public.gatherly_venue_ballots(option_id) values(target);
    return true;
  end if;

  insert into public.gatherly_venue_receipts(member_id, option_id) values(auth.uid(), target);
  insert into public.gatherly_venue_ballots(option_id) values(target);
  return true;
end;
$$;

revoke all on function
  public.gatherly_venue_read(),
  public.gatherly_venue_photo_item(uuid),
  public.gatherly_venue_upsert(jsonb),
  public.gatherly_venue_delete(uuid),
  public.gatherly_venue_photo_add(uuid, jsonb),
  public.gatherly_venue_photo_manage(text, uuid),
  public.gatherly_venue_phase(text),
  public.gatherly_venue_settings(jsonb),
  public.gatherly_venue_finalize(uuid),
  public.gatherly_venue_vote(uuid) from public, anon;

grant execute on function
  public.gatherly_venue_read(),
  public.gatherly_venue_photo_item(uuid),
  public.gatherly_venue_upsert(jsonb),
  public.gatherly_venue_delete(uuid),
  public.gatherly_venue_photo_add(uuid, jsonb),
  public.gatherly_venue_photo_manage(text, uuid),
  public.gatherly_venue_phase(text),
  public.gatherly_venue_settings(jsonb),
  public.gatherly_venue_finalize(uuid),
  public.gatherly_venue_vote(uuid) to authenticated;

commit;
