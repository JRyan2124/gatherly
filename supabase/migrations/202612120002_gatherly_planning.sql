begin;
create table public.gatherly_event (
  id integer primary key check (id = 1),
  venue text not null default '' check (char_length(venue) <= 180),
  details text not null default '' check (char_length(details) <= 1500),
  outing_date date,
  photo text check (length(photo) <= 1398104 and photo ~ '^[A-Za-z0-9+/]+={0,2}$'),
  photo_type text check (photo_type in ('image/jpeg','image/png','image/webp')),
  check ((photo is null) = (photo_type is null))
);
insert into public.gatherly_event(id) values (1);
create table public.gatherly_itinerary (
  id uuid primary key default gen_random_uuid(),
  starts timestamp without time zone not null,
  title text not null check (char_length(trim(title)) between 1 and 120),
  location text not null default '' check (char_length(location) <= 180),
  notes text not null default '' check (char_length(notes) <= 800)
);
alter table public.gatherly_event enable row level security;
alter table public.gatherly_itinerary enable row level security;
revoke all on public.gatherly_event, public.gatherly_itinerary from anon, authenticated;
grant select, update on public.gatherly_event to authenticated;
grant select, insert, delete on public.gatherly_itinerary to authenticated;
create policy event_read on public.gatherly_event for select to authenticated
  using (exists(select 1 from public.gatherly_members where id=auth.uid() and state='active'));
create policy event_edit on public.gatherly_event for update to authenticated
  using ((select public.gatherly_is_admin())) with check ((select public.gatherly_is_admin()));
create policy itinerary_read on public.gatherly_itinerary for select to authenticated
  using (exists(select 1 from public.gatherly_members where id=auth.uid() and state='active'));
create policy itinerary_add on public.gatherly_itinerary for insert to authenticated
  with check ((select public.gatherly_is_admin()));
create policy itinerary_remove on public.gatherly_itinerary for delete to authenticated
  using ((select public.gatherly_is_admin()));
commit;
