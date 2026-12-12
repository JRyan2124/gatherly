-- 202612120028_gatherly_strict_one_vote.sql
-- Enforces Strict One Member, One Vote Policy across all Gatherly polls at the database level.

begin;

-- 1. Enforce strict single-choice (max_choices = 1) on itinerary polls
update public.gatherly_itinerary_polls set max_choices = 1 where max_choices <> 1;

alter table public.gatherly_itinerary_polls
  drop constraint if exists gatherly_itinerary_polls_single_choice_chk;
alter table public.gatherly_itinerary_polls
  add constraint gatherly_itinerary_polls_single_choice_chk check (max_choices = 1);

-- Trim any multi-choice rows if present and enforce cardinality(choices) = 1
update public.gatherly_itinerary_poll_votes
  set choices = array[choices[1]]
  where cardinality(choices) > 1;
delete from public.gatherly_itinerary_poll_votes where cardinality(choices) < 1;

alter table public.gatherly_itinerary_poll_votes
  drop constraint if exists gatherly_itinerary_poll_votes_one_choice_chk;
alter table public.gatherly_itinerary_poll_votes
  add constraint gatherly_itinerary_poll_votes_one_choice_chk check (cardinality(choices) = 1);

-- 2. Atomic single-choice itinerary poll vote/change RPC
create or replace function public.gatherly_itinerary_poll_toggle(target uuid, opt text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.gatherly_itinerary_polls%rowtype;
  allowed text[];
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into p from public.gatherly_itinerary_polls where id = target;
  if not found or p.status <> 'Open' then return 'closed'; end if;

  select coalesce(array_agg(x), '{}'::text[]) into allowed from jsonb_array_elements_text(p.options) x;
  if not (opt = any(allowed)) then return 'invalid'; end if;

  insert into public.gatherly_itinerary_poll_votes(poll_id, member_id, choices, updated_at)
  values (target, auth.uid(), array[opt], now())
  on conflict (poll_id, member_id) do update
    set choices = excluded.choices, updated_at = now();

  return 'saved';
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
  if cardinality(chosen) <> 1 then return false; end if;

  select * into p from public.gatherly_itinerary_polls where id = target;
  if not found or p.status <> 'Open' then return false; end if;

  select coalesce(array_agg(x), '{}'::text[]) into allowed from jsonb_array_elements_text(p.options) x;
  if not (chosen <@ allowed) then return false; end if;

  insert into public.gatherly_itinerary_poll_votes(poll_id, member_id, choices, updated_at)
  values (target, auth.uid(), chosen, now())
  on conflict (poll_id, member_id) do update
    set choices = excluded.choices, updated_at = now();
  return true;
end;
$$;

-- 3. Atomic single-choice financial poll vote/change RPC
create or replace function public.gatherly_finance_poll_toggle(target uuid, opt text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.gatherly_finance_polls%rowtype;
  allowed text[];
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into p from public.gatherly_finance_polls where id = target;
  if not found or p.status <> 'Open' then return 'closed'; end if;

  select coalesce(array_agg(x), '{}'::text[]) into allowed from jsonb_array_elements_text(p.options) x;
  if not (opt = any(allowed)) then return 'invalid'; end if;

  insert into public.gatherly_finance_poll_votes(poll_id, member_id, choice, updated_at)
  values (target, auth.uid(), opt, now())
  on conflict (poll_id, member_id) do update
    set choice = excluded.choice, updated_at = now();

  return 'saved';
end;
$$;

commit;
