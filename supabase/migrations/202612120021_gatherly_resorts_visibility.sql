begin;

-- Ensure dedicated resort-images storage bucket exists with safe public-read / admin-write policies
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resort-images', 'resort-images', true, 5242880, array['image/webp','image/jpeg','image/png'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'resort_images_read'
  ) then
    create policy resort_images_read on storage.objects for select
      using (bucket_id = 'resort-images');
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'resort_images_admin_write'
  ) then
    create policy resort_images_admin_write on storage.objects for insert to authenticated
      with check (bucket_id = 'resort-images' and public.gatherly_is_admin());
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'resort_images_admin_delete'
  ) then
    create policy resort_images_admin_delete on storage.objects for delete to authenticated
      using (bucket_id = 'resort-images' and public.gatherly_is_admin());
  end if;
end $$;

-- Update gatherly_venue_read so visible resorts always show to eligible participants
-- (even while poll is in draft, with voting disabled until admin opens it),
-- and include eligible_voters count for real voting analytics.
create or replace function public.gatherly_venue_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  poll_row public.gatherly_venue_poll%rowtype;
  adm boolean := public.gatherly_is_admin();
  total_ballots integer;
  eligible_total integer;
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
  select count(*)::integer into eligible_total from public.gatherly_members where state='active';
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
    'eligible_voters', eligible_total,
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
    ), '[]'::jsonb)
  );
end;
$$;

commit;
