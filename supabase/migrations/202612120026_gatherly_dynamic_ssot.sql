-- 202612120026_gatherly_dynamic_ssot.sql
-- Global System Correction: Single Source of Truth for Dynamic Participant Statistics
-- Removes all remaining hardcoded participant targets (32) and sample budgets (11000) across all RPCs.

begin;

-- 1. Drop legacy CHECK constraints on deprecated target columns so NULL is always valid
do $$
declare c record;
begin
  for c in
    select conname, conrelid::regclass as tbl
    from pg_constraint
    where contype = 'c'
      and (
        (conrelid = 'public.gatherly_event'::regclass and pg_get_constraintdef(oid) ilike '%expected_participants%')
        or (conrelid = 'public.gatherly_attendance_settings'::regclass and pg_get_constraintdef(oid) ilike '%expected_target%')
        or (conrelid = 'public.gatherly_venue_poll'::regclass and pg_get_constraintdef(oid) ilike '%default_participants%')
      )
  loop
    execute format('alter table %s drop constraint if exists %I', c.tbl, c.conname);
  end loop;
end $$;

update public.gatherly_event set expected_participants = null where expected_participants is not null;
update public.gatherly_attendance_settings set expected_target = null where expected_target is not null;
update public.gatherly_venue_poll set default_participants = null where default_participants is not null;

-- 2. Single Source of Truth: public.gatherly_participant_stats()
-- Excludes admin-only accounts from participant counts; derives No Response from absence of an RSVP row.
create or replace function public.gatherly_participant_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  reg_count integer := 0;
  going_count integer := 0;
  pass_count integer := 0;
  undecided_count integer := 0;
  no_resp_count integer := 0;
  responded_count integer := 0;
  resp_rate integer := 0;
begin
  select count(*)::integer into reg_count
    from public.gatherly_members
    where state = 'active' and role <> 'admin';

  select
    count(*) filter (where r.status = 'Going')::integer,
    count(*) filter (where r.status = 'Pass')::integer,
    count(*) filter (where r.status = 'Undecided')::integer
  into going_count, pass_count, undecided_count
  from public.gatherly_rsvps r
  join public.gatherly_members m on m.id = r.member_id
  where m.state = 'active' and m.role <> 'admin';

  going_count := coalesce(going_count, 0);
  pass_count := coalesce(pass_count, 0);
  undecided_count := coalesce(undecided_count, 0);
  responded_count := going_count + pass_count + undecided_count;
  no_resp_count := greatest(0, reg_count - responded_count);
  resp_rate := case when reg_count > 0 then round((responded_count::numeric / reg_count::numeric) * 100)::integer else 0 end;

  return jsonb_build_object(
    'registered', reg_count,
    'going', going_count,
    'pass', pass_count,
    'undecided', undecided_count,
    'no_response', no_resp_count,
    'responded', responded_count,
    'response_rate', resp_rate
  );
end;
$$;

-- 3. Update gatherly_home_overview() to use SSOT stats + live Budget & Finance totals
create or replace function public.gatherly_home_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  evt public.gatherly_event%rowtype;
  adm boolean := public.gatherly_is_admin();
  stats jsonb := public.gatherly_participant_stats();
  ms_total integer := 0;
  ms_done integer := 0;
  ann_rows jsonb := '[]'::jsonb;
  planned_budget numeric := null;
  contrib_amt numeric := null;
  collected_cents bigint := 0;
  expenses_cents bigint := 0;
  itinerary_cnt integer := 0;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into evt from public.gatherly_event where id = 1;
  select count(*)::integer, count(*) filter (where completed)::integer into ms_total, ms_done from public.gatherly_milestones;

  if to_regclass('public.gatherly_finance_settings') is not null then
    select
      case when planned_budget_centavos is not null then round(planned_budget_centavos / 100.0, 2) else null end,
      case when finalized_contribution_centavos is not null then round(finalized_contribution_centavos / 100.0, 2) else null end
    into planned_budget, contrib_amt
    from public.gatherly_finance_settings where id = 1;
  end if;

  if to_regclass('public.gatherly_finance_transactions') is not null then
    select coalesce(sum(amount_centavos), 0) into collected_cents
      from public.gatherly_finance_transactions where status = 'Active' and tx_type in ('Contribution','Other Funding');
    select coalesce(sum(amount_centavos), 0) into expenses_cents
      from public.gatherly_finance_transactions where status = 'Active' and tx_type = 'Expense';
  end if;

  if to_regclass('public.gatherly_itinerary_items') is not null then
    select count(*)::integer into itinerary_cnt from public.gatherly_itinerary_items;
  end if;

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
      'outing_date', evt.outing_date,
      'start_time', evt.start_time,
      'end_time', evt.end_time,
      'location', evt.event_location,
      'venue', evt.venue,
      'status', evt.event_status,
      'timezone', evt.timezone,
      'budget', planned_budget,
      'contribution', contrib_amt,
      'banner_url', evt.banner_url
    ),
    'stats', stats,
    'registered_members', (stats->>'registered')::integer,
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
      'itinerary', itinerary_cnt,
      'tasks_pending', (select count(*)::integer from public.gatherly_prep_checklist where status <> 'Completed'),
      'draft_announcements', case when adm then (select count(*)::integer from public.gatherly_draft_announcements where not published) else 0 end
    )
  );
end;
$$;

-- 4. Update gatherly_venue_poll() & gatherly_venue_settings() to use SSOT stats & real configured budget
create or replace function public.gatherly_venue_poll() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  poll_row public.gatherly_venue_poll%rowtype;
  adm boolean := public.gatherly_is_admin();
  stats jsonb := public.gatherly_participant_stats();
  effective_state text;
  total_ballots integer;
  results_available boolean;
  own_option uuid;
  live_budget numeric := null;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into poll_row from public.gatherly_venue_poll where id = 1;
  effective_state := case
    when poll_row.state = 'open' and poll_row.deadline is not null and poll_row.deadline <= now() then 'closed'
    else poll_row.state
  end;

  if to_regclass('public.gatherly_finance_settings') is not null then
    select case when planned_budget_centavos is not null then round(planned_budget_centavos / 100.0, 2) else null end
      into live_budget from public.gatherly_finance_settings where id = 1;
  end if;

  select count(*)::integer into total_ballots from public.gatherly_venue_ballots;
  results_available := (effective_state = 'closed' and total_ballots >= 3)
    or (poll_row.show_live_totals and total_ballots >= 3)
    or (poll_row.finalized_option_id is not null and total_ballots >= 1);

  select option_id into own_option from public.gatherly_venue_receipts where member_id = auth.uid();

  return jsonb_build_object(
    'state', effective_state,
    'raw_state', poll_row.state,
    'deadline', poll_row.deadline,
    'finalized_option_id', poll_row.finalized_option_id,
    'budget_php', coalesce(live_budget, poll_row.budget_php),
    'default_cottages', coalesce(poll_row.default_cottages, 1),
    'show_live_totals', poll_row.show_live_totals,
    'going_count', (stats->>'going')::integer,
    'eligible_voters', (stats->>'registered')::integer,
    'total_votes', case when results_available then total_ballots else 0 end,
    'results_available', results_available,
    'voted', exists(select 1 from public.gatherly_venue_receipts where member_id = auth.uid()),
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
            (select count(*)::integer from public.gatherly_venue_ballots b where b.option_id = o.id) end
        )
        order by o.sort_order, o.title, o.id
      )
      from public.gatherly_venue_options o
      where (adm or o.visible)
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.gatherly_venue_settings(cfg jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  update public.gatherly_venue_poll
  set budget_php = case when nullif(cfg->>'budget_php','') is not null then (cfg->>'budget_php')::numeric else null end,
      default_participants = null,
      default_cottages = coalesce((cfg->>'default_cottages')::integer, default_cottages),
      deadline = case when nullif(cfg->>'deadline','') is not null then (cfg->>'deadline')::timestamptz else null end,
      show_live_totals = coalesce((cfg->>'show_live_totals')::boolean, show_live_totals)
  where id = 1;
  return true;
end;
$$;

-- 5. Update gatherly_attendance_settings_write() so it never writes expected_target
create or replace function public.gatherly_attendance_settings_write(cfg jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  update public.gatherly_attendance_settings
  set is_open = coalesce((cfg->>'is_open')::boolean, is_open),
      allow_updates = coalesce((cfg->>'allow_updates')::boolean, allow_updates),
      allow_anonymous = coalesce((cfg->>'allow_anonymous')::boolean, allow_anonymous),
      expected_target = null,
      deadline = case when nullif(cfg->>'deadline','') is not null then (cfg->>'deadline')::timestamptz else null end,
      updated_at = now()
  where id = 1;
  return true;
end;
$$;

-- 6. Update gatherly_itinerary_read() to return dynamic registered_count & confirmed_count (no expected_participants)
create or replace function public.gatherly_itinerary_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  adm boolean := public.gatherly_is_admin();
  evt record;
  stats jsonb := public.gatherly_participant_stats();
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;
  select * into evt from public.gatherly_event where id = 1;

  return jsonb_build_object(
    'event', jsonb_build_object(
      'name', coalesce(evt.event_name, evt.title, 'BSIT 4D Year-End Party 2026'),
      'description', coalesce(evt.event_description, ''),
      'location', coalesce(evt.location, evt.event_location, 'Marinduque'),
      'outing_date', evt.outing_date,
      'registered_count', (stats->>'registered')::integer,
      'confirmed_count', (stats->>'going')::integer,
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

revoke all on function public.gatherly_participant_stats() from public, anon;
grant execute on function public.gatherly_participant_stats() to authenticated;

commit;
