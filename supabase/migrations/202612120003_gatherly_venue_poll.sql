begin;
create table public.gatherly_venue_options (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  location text not null check (char_length(trim(location)) between 1 and 180),
  details text not null default '' check (char_length(details) <= 1500),
  entrance numeric(10,2) not null check(entrance >= 0),
  cottage numeric(10,2) not null check(cottage >= 0),
  photo text check (length(photo)<=1398104 and photo ~ '^[A-Za-z0-9+/]+={0,2}$'),
  photo_type text check (photo_type in ('image/jpeg','image/png','image/webp')),
  check ((photo is null)=(photo_type is null))
);
create table public.gatherly_venue_poll (
  id integer primary key check(id=1),
  state text not null check(state in ('draft','open','closed'))
);
insert into public.gatherly_venue_poll values(1,'draft');
create table public.gatherly_venue_receipts (
  member_id uuid primary key references public.gatherly_members(id) on delete cascade
);
create table public.gatherly_venue_ballots (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.gatherly_venue_options(id)
);
alter table public.gatherly_venue_options enable row level security;
alter table public.gatherly_venue_poll enable row level security;
alter table public.gatherly_venue_receipts enable row level security;
alter table public.gatherly_venue_ballots enable row level security;
revoke all on public.gatherly_venue_options, public.gatherly_venue_poll,
 public.gatherly_venue_receipts, public.gatherly_venue_ballots from anon, authenticated;

create function public.gatherly_venue_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  phase text;
  results_available boolean;
begin
  if not exists(select 1 from public.gatherly_members where id=auth.uid() and state='active')
  then raise insufficient_privilege; end if;
  select state into phase from public.gatherly_venue_poll where id=1;
  results_available := phase='closed' and (select count(*) from public.gatherly_venue_ballots)>=3;
  return jsonb_build_object('state', phase, 'results_available', results_available,
    'voted', exists(select 1 from public.gatherly_venue_receipts where member_id=auth.uid()),
    'options', coalesce((select jsonb_agg(
      (to_jsonb(o) - 'photo' - 'photo_type') || jsonb_build_object(
        'photo_available', o.photo is not null,
        'votes', case when results_available then
          (select count(*) from public.gatherly_venue_ballots b where b.option_id=o.id) end
      ) order by o.title, o.id)
      from public.gatherly_venue_options o
      where phase<>'draft' or public.gatherly_is_admin()),'[]'::jsonb));
end;
$$;

create function public.gatherly_venue_photo(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('photo',o.photo,'photo_type',o.photo_type)
  from public.gatherly_venue_options o cross join public.gatherly_venue_poll p
  where o.id=target and p.id=1 and (p.state<>'draft' or public.gatherly_is_admin())
    and exists(select 1 from public.gatherly_members where id=auth.uid() and state='active');
$$;

create function public.gatherly_venue_add(option_data jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare phase text;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  select state into phase from public.gatherly_venue_poll where id=1 for update;
  if phase<>'draft' then return false; end if;
  insert into public.gatherly_venue_options(title,location,details,entrance,cottage,photo,photo_type)
  values(option_data->>'title',option_data->>'location',option_data->>'details',
    (option_data->>'entrance')::numeric,(option_data->>'cottage')::numeric,option_data->>'photo',option_data->>'photo_type');
  return true;
end;
$$;

create function public.gatherly_venue_phase(target text) returns boolean
language plpgsql security definer set search_path='' as $$
declare phase text;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  select state into phase from public.gatherly_venue_poll where id=1 for update;
  if (target='open' and phase='draft' and (select count(*) from public.gatherly_venue_options)>=2)
     or (target='closed' and phase='open') then
    update public.gatherly_venue_poll set state=target where id=1;
    return true;
  end if;
  return false;
end;
$$;

create function public.gatherly_venue_vote(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare phase text;
begin
  if not exists(select 1 from public.gatherly_members where id=auth.uid() and state='active')
  then raise insufficient_privilege; end if;
  select state into phase from public.gatherly_venue_poll where id=1 for update;
  if phase<>'open' or not exists(select 1 from public.gatherly_venue_options where id=target)
  then return false; end if;
  insert into public.gatherly_venue_receipts values(auth.uid()) on conflict do nothing;
  if not found then return false; end if;
  insert into public.gatherly_venue_ballots(option_id) values(target);
  return true;
end;
$$;

revoke all on function public.gatherly_venue_read(),public.gatherly_venue_photo(uuid),
  public.gatherly_venue_add(jsonb),public.gatherly_venue_phase(text),public.gatherly_venue_vote(uuid) from public,anon;
grant execute on function public.gatherly_venue_read(),public.gatherly_venue_photo(uuid),
  public.gatherly_venue_add(jsonb),public.gatherly_venue_phase(text),public.gatherly_venue_vote(uuid) to authenticated;
commit;
