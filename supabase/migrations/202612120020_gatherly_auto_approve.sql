begin;

alter table public.gatherly_members
  alter column state set default 'active';

update public.gatherly_members
  set state = 'active'
  where state = 'pending';

create or replace function public.gatherly_onboard(full_name text, contact text, starting_location text, vehicle text)
returns void language sql security definer set search_path = '' as $$
  insert into public.gatherly_members(id,name,phone,origin,transport,state)
  values (auth.uid(),trim(full_name),trim(contact),trim(starting_location),trim(vehicle),'active')
  on conflict(id) do nothing;
$$;

commit;
