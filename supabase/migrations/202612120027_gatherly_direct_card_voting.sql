-- 202612120027_gatherly_direct_card_voting.sql
-- Direct Card Voting System: Atomic vote submission, switching, multi-choice toggling, and vote withdrawal.

begin;

-- 1. Venue Poll: Withdraw own vote while poll is open
create or replace function public.gatherly_venue_vote_withdraw() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  poll_row public.gatherly_venue_poll%rowtype;
  prev_opt uuid;
  ballot_ctid tid;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into poll_row from public.gatherly_venue_poll where id = 1 for update;
  if poll_row.state <> 'open' or (poll_row.deadline is not null and poll_row.deadline <= now()) then
    return false;
  end if;

  delete from public.gatherly_venue_receipts
  where member_id = auth.uid()
  returning option_id into prev_opt;

  if prev_opt is null then
    return false;
  end if;

  select ctid into ballot_ctid
  from public.gatherly_venue_ballots
  where option_id = prev_opt
  limit 1;

  if ballot_ctid is not null then
    delete from public.gatherly_venue_ballots where ctid = ballot_ctid;
  end if;

  return true;
end;
$$;

-- 2. Itinerary Polls: Atomic single-choice replace/withdraw & multi-choice card toggle
create or replace function public.gatherly_itinerary_poll_toggle(target uuid, opt text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.gatherly_itinerary_polls%rowtype;
  allowed text[];
  cur text[];
  next_choices text[];
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into p from public.gatherly_itinerary_polls where id = target;
  if not found or p.status <> 'Open' then return 'closed'; end if;

  select coalesce(array_agg(x), '{}'::text[]) into allowed from jsonb_array_elements_text(p.options) x;
  if not (opt = any(allowed)) then return 'invalid'; end if;

  select choices into cur
  from public.gatherly_itinerary_poll_votes
  where poll_id = target and member_id = auth.uid()
  for update;

  cur := coalesce(cur, '{}'::text[]);

  if opt = any(cur) then
    next_choices := array_remove(cur, opt);
    if cardinality(next_choices) = 0 then
      delete from public.gatherly_itinerary_poll_votes where poll_id = target and member_id = auth.uid();
    else
      update public.gatherly_itinerary_poll_votes
      set choices = next_choices, updated_at = now()
      where poll_id = target and member_id = auth.uid();
    end if;
    return 'removed';
  end if;

  if p.max_choices <= 1 then
    next_choices := array[opt];
  else
    if cardinality(cur) >= p.max_choices then
      return 'limit';
    end if;
    next_choices := array_append(cur, opt);
  end if;

  insert into public.gatherly_itinerary_poll_votes(poll_id, member_id, choices, updated_at)
  values (target, auth.uid(), next_choices, now())
  on conflict (poll_id, member_id) do update set choices = excluded.choices, updated_at = now();

  return 'saved';
end;
$$;

-- 3. Finance Polls: Atomic single-choice vote / switch / withdraw
create or replace function public.gatherly_finance_poll_toggle(target uuid, opt text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.gatherly_finance_polls%rowtype;
  allowed text[];
  cur text;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into p from public.gatherly_finance_polls where id = target;
  if not found or p.status <> 'Open' then return 'closed'; end if;

  select coalesce(array_agg(x), '{}'::text[]) into allowed from jsonb_array_elements_text(p.options) x;
  if not (opt = any(allowed)) then return 'invalid'; end if;

  select choice into cur
  from public.gatherly_finance_poll_votes
  where poll_id = target and member_id = auth.uid()
  for update;

  if cur = opt then
    delete from public.gatherly_finance_poll_votes where poll_id = target and member_id = auth.uid();
    return 'removed';
  end if;

  insert into public.gatherly_finance_poll_votes(poll_id, member_id, choice, updated_at)
  values (target, auth.uid(), opt, now())
  on conflict (poll_id, member_id) do update set choice = excluded.choice, updated_at = now();

  return 'saved';
end;
$$;

revoke all on function
  public.gatherly_venue_vote_withdraw(),
  public.gatherly_itinerary_poll_toggle(uuid, text),
  public.gatherly_finance_poll_toggle(uuid, text) from public, anon;

grant execute on function
  public.gatherly_venue_vote_withdraw(),
  public.gatherly_itinerary_poll_toggle(uuid, text),
  public.gatherly_finance_poll_toggle(uuid, text) to authenticated;

commit;
