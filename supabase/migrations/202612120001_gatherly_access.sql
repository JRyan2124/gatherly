begin;
create table public.gatherly_members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  phone text not null check (char_length(trim(phone)) between 1 and 120),
  origin text not null check (char_length(trim(origin)) between 1 and 120),
  transport text not null check (char_length(trim(transport)) between 1 and 120),
  role text not null default 'participant' check (role in ('participant','admin')),
  state text not null default 'pending' check (state in ('pending','active','blocked'))
);
create table public.gatherly_rsvps (
  member_id uuid primary key references public.gatherly_members(id) on delete cascade,
  status text not null check (status in ('Going','Undecided','Pass')),
  visibility text not null check (visibility in ('private','members')),
  reason text not null,
  check ((status = 'Going' and reason = '') or
    (status <> 'Going' and char_length(trim(reason)) between 1 and 500))
);
alter table public.gatherly_members enable row level security;
alter table public.gatherly_rsvps enable row level security;
revoke all on public.gatherly_members, public.gatherly_rsvps from anon, authenticated;
grant select on public.gatherly_members to authenticated;
grant select, insert, update on public.gatherly_rsvps to authenticated;

create function public.gatherly_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.gatherly_members
    where id=auth.uid() and state='active' and role='admin');
$$;
create policy members_read on public.gatherly_members for select to authenticated
  using (id=auth.uid() or (select public.gatherly_is_admin()));
create policy rsvps_read on public.gatherly_rsvps for select to authenticated
  using ((member_id=auth.uid() and exists(select 1 from public.gatherly_members where id=auth.uid() and state='active'))
    or (select public.gatherly_is_admin()));
create policy rsvps_insert on public.gatherly_rsvps for insert to authenticated
  with check (member_id=auth.uid() and exists(select 1 from public.gatherly_members where id=auth.uid() and state='active'));
create policy rsvps_update on public.gatherly_rsvps for update to authenticated
  using (member_id=auth.uid() and exists(select 1 from public.gatherly_members where id=auth.uid() and state='active'))
  with check (member_id=auth.uid() and exists(select 1 from public.gatherly_members where id=auth.uid() and state='active'));

create function public.gatherly_onboard(full_name text, contact text, starting_location text, vehicle text)
returns void language sql security definer set search_path = '' as $$
  insert into public.gatherly_members(id,name,phone,origin,transport)
  values (auth.uid(),trim(full_name),trim(contact),trim(starting_location),trim(vehicle))
  on conflict(id) do nothing;
$$;

create function public.gatherly_set_access(target uuid, next_state text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  update public.gatherly_members set state=next_state where id=target and role='participant';
  return found;
end;
$$;

create function public.gatherly_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.gatherly_members where id=auth.uid() and state='active')
  then raise insufficient_privilege; end if;
  return (select jsonb_build_object(
    'counts',jsonb_build_object(
      'Going',count(*) filter(where r.status='Going'),
      'Undecided',count(*) filter(where r.status='Undecided'),
      'Pass',count(*) filter(where r.status='Pass'),
      'No response',count(*) filter(where r.status is null)),
    'publicGoing',coalesce(jsonb_agg(m.name order by m.name,m.id)
      filter(where r.status='Going' and r.visibility='members'),'[]'::jsonb))
    from public.gatherly_members m left join public.gatherly_rsvps r on r.member_id=m.id
    where m.state='active');
end;
$$;

revoke all on function public.gatherly_is_admin(), public.gatherly_onboard(text,text,text,text),
  public.gatherly_set_access(uuid,text), public.gatherly_dashboard() from public, anon;
grant execute on function public.gatherly_is_admin(), public.gatherly_onboard(text,text,text,text),
  public.gatherly_set_access(uuid,text), public.gatherly_dashboard() to authenticated;
commit;
