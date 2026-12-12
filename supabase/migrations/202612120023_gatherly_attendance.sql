begin;

alter table public.gatherly_rsvps
  add column if not exists reason_category text not null default '' check (char_length(reason_category) <= 80),
  add column if not exists submitted_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.gatherly_attendance_settings (
  id integer primary key check (id = 1),
  is_open boolean not null default true,
  deadline timestamptz,
  allow_updates boolean not null default true,
  allow_anonymous boolean not null default true,
  expected_target integer not null default 32 check (expected_target between 1 and 500),
  updated_at timestamptz not null default now()
);

alter table public.gatherly_attendance_settings enable row level security;
revoke all on public.gatherly_attendance_settings from anon, authenticated;

insert into public.gatherly_attendance_settings(id) values (1) on conflict (id) do nothing;

create or replace function public.gatherly_attendance_submit(
  next_status text,
  next_visibility text,
  next_category text default '',
  next_reason text default ''
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  cfg public.gatherly_attendance_settings%rowtype;
  cleaned_reason text := trim(coalesce(next_reason, ''));
  cleaned_cat text := trim(coalesce(next_category, ''));
  existing_row public.gatherly_rsvps%rowtype;
  effective_vis text;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into cfg from public.gatherly_attendance_settings where id = 1;
  if not cfg.is_open or (cfg.deadline is not null and cfg.deadline <= now()) then
    return 'closed';
  end if;

  if next_status not in ('Going', 'Pass', 'Undecided') then
    return 'invalid_status';
  end if;
  if next_visibility not in ('private', 'members') then
    return 'invalid_visibility';
  end if;

  effective_vis := case when not cfg.allow_anonymous then 'members' else next_visibility end;

  if next_status = 'Going' then
    cleaned_reason := '';
    cleaned_cat := '';
  else
    if cleaned_reason = '' and cleaned_cat <> '' and lower(cleaned_cat) <> 'other' then
      cleaned_reason := cleaned_cat;
    end if;
    if char_length(cleaned_reason) < 1 or char_length(cleaned_reason) > 500 then
      return 'reason_required';
    end if;
  end if;

  select * into existing_row from public.gatherly_rsvps where member_id = auth.uid();
  if found and not cfg.allow_updates then
    return 'updates_locked';
  end if;

  insert into public.gatherly_rsvps(member_id, status, visibility, reason_category, reason, submitted_at, updated_at)
  values (auth.uid(), next_status, effective_vis, cleaned_cat, cleaned_reason, now(), now())
  on conflict (member_id) do update
  set status = excluded.status,
      visibility = excluded.visibility,
      reason_category = excluded.reason_category,
      reason = excluded.reason,
      updated_at = now();

  return 'saved';
end;
$$;

create or replace function public.gatherly_attendance_settings_write(cfg jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  update public.gatherly_attendance_settings
  set is_open = coalesce((cfg->>'is_open')::boolean, is_open),
      deadline = case when cfg ? 'deadline' then nullif(cfg->>'deadline', '')::timestamptz else deadline end,
      allow_updates = coalesce((cfg->>'allow_updates')::boolean, allow_updates),
      allow_anonymous = coalesce((cfg->>'allow_anonymous')::boolean, allow_anonymous),
      expected_target = coalesce((cfg->>'expected_target')::integer, expected_target),
      updated_at = now()
  where id = 1;
  return found;
end;
$$;

create or replace function public.gatherly_attendance_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  adm boolean := public.gatherly_is_admin();
  cfg public.gatherly_attendance_settings%rowtype;
  evt public.gatherly_event%rowtype;
  effective_open boolean;
  total_eligible integer;
  c_going integer;
  c_pass integer;
  c_undecided integer;
  c_none integer;
  c_anon integer;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into cfg from public.gatherly_attendance_settings where id = 1;
  select * into evt from public.gatherly_event where id = 1;
  effective_open := cfg.is_open and (cfg.deadline is null or cfg.deadline > now());

  select
    count(*)::integer,
    count(*) filter (where r.status = 'Going')::integer,
    count(*) filter (where r.status = 'Pass')::integer,
    count(*) filter (where r.status = 'Undecided')::integer,
    count(*) filter (where r.status is null)::integer,
    count(*) filter (where r.visibility = 'private')::integer
  into total_eligible, c_going, c_pass, c_undecided, c_none, c_anon
  from public.gatherly_members m
  left join public.gatherly_rsvps r on r.member_id = m.id
  where m.state = 'active';

  return jsonb_build_object(
    'event', jsonb_build_object(
      'name', coalesce(evt.event_name, 'BSIT 4D Year-End Party 2026'),
      'outing_date', evt.outing_date,
      'location', coalesce(evt.event_location, 'Marinduque'),
      'banner_url', coalesce(evt.banner_url, '')
    ),
    'settings', jsonb_build_object(
      'is_open', cfg.is_open,
      'effective_open', effective_open,
      'deadline', cfg.deadline,
      'allow_updates', cfg.allow_updates,
      'allow_anonymous', cfg.allow_anonymous,
      'expected_target', cfg.expected_target
    ),
    'counts', jsonb_build_object(
      'eligible', total_eligible,
      'going', c_going,
      'pass', c_pass,
      'undecided', c_undecided,
      'no_response', c_none,
      'responded', c_going + c_pass + c_undecided,
      'anonymous', case when adm then c_anon else null end
    ),
    'own', (
      select jsonb_build_object(
        'status', r.status,
        'visibility', r.visibility,
        'reason_category', r.reason_category,
        'reason', r.reason,
        'submitted_at', r.submitted_at,
        'updated_at', r.updated_at
      )
      from public.gatherly_rsvps r where r.member_id = auth.uid()
    ),
    'participants', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'name', m.name,
          'origin', m.origin,
          'transport', m.transport,
          'role', m.role,
          'status', case when adm or r.visibility = 'members' then coalesce(r.status, 'No Response') else null end,
          'anonymous', case when adm then (r.visibility = 'private') else false end,
          'reason_category', case when adm then r.reason_category else null end,
          'reason', case when adm then r.reason else null end,
          'submitted_at', case when adm then r.submitted_at else null end,
          'updated_at', case when adm then r.updated_at else null end
        )
        order by m.name, m.id
      )
      from public.gatherly_members m
      left join public.gatherly_rsvps r on r.member_id = m.id
      where m.state = 'active'
        and (adm or r.visibility = 'members')
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function
  public.gatherly_attendance_submit(text, text, text, text),
  public.gatherly_attendance_settings_write(jsonb),
  public.gatherly_attendance_read() from public, anon;

grant execute on function
  public.gatherly_attendance_submit(text, text, text, text),
  public.gatherly_attendance_settings_write(jsonb),
  public.gatherly_attendance_read() to authenticated;

commit;
