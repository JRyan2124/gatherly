begin;
create table public.gatherly_drink_items (
 id uuid primary key default gen_random_uuid(), activity uuid not null references public.gatherly_activities(id),
 title text not null check(char_length(trim(title)) between 1 and 120), kind text not null check(kind in ('Non-alcoholic drink','Ice','Cups','Snacks')),
 units text not null check(char_length(trim(units)) between 1 and 80), quantity integer not null check(quantity between 1 and 10000),
 buyer uuid references public.gatherly_members(id), obtained boolean not null default false
);
create table public.gatherly_drink_choices (
 item uuid not null references public.gatherly_drink_items(id), member uuid not null references public.gatherly_members(id),
 servings integer not null check(servings between 1 and 20), primary key(item,member)
);
create table public.gatherly_games (
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(trim(title)) between 1 and 120),
 instructions text not null check(char_length(trim(instructions)) between 1 and 1500),
 materials text not null check(char_length(materials)<=600), safety text not null check(char_length(safety)<=600),
 minutes integer not null check(minutes between 1 and 1200),
 min_players integer not null check(min_players between 1 and 1000), max_players integer not null check(max_players between min_players and 1000),
 itinerary_id uuid references public.gatherly_itinerary(id) on delete set null,
 finalized boolean not null default false
);
create table public.gatherly_game_poll (
 id integer primary key check(id=1), state text not null check(state in ('Draft','Open','Closed')),
 pick_limit integer not null check(pick_limit between 1 and 10)
);
insert into public.gatherly_game_poll values(1,'Draft',1);
create table public.gatherly_game_receipts (member uuid primary key references public.gatherly_members(id) on delete cascade);
create table public.gatherly_game_ballots (
 id uuid primary key default gen_random_uuid(), picks uuid[] not null check(cardinality(picks) between 1 and 10)
);
create table public.gatherly_scores (
 id uuid primary key default gen_random_uuid(), game uuid not null references public.gatherly_games(id),
 team text not null check(char_length(trim(team)) between 1 and 80),
 points integer not null check(points between -10000 and 10000 and points<>0),
 explanation text not null check(char_length(trim(explanation)) between 1 and 300),
 scorer uuid not null references public.gatherly_members(id), recorded timestamptz not null default now()
);
create table public.gatherly_prize_budget (
 id integer primary key check(id=1), materials integer not null default 0 check(materials between 0 and 100000000),
 prizes integer not null default 0 check(prizes between 0 and 100000000),
 contingency integer not null default 0 check(contingency between 0 and 100000000)
);
insert into public.gatherly_prize_budget(id) values(1);
create table public.gatherly_prize_entries (
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(trim(title)) between 1 and 120),
 category text not null check(category in ('Materials','Prizes','Contingency')),
 cents integer not null check(cents between 0 and 100000000),
 state text not null default 'Planned' check(state in ('Planned','Purchased','Awarded')),
 recipient text not null default '' check(char_length(recipient)<=120)
);
alter table public.gatherly_drink_items enable row level security;
alter table public.gatherly_drink_choices enable row level security;
alter table public.gatherly_games enable row level security;
alter table public.gatherly_game_poll enable row level security;
alter table public.gatherly_game_receipts enable row level security;
alter table public.gatherly_game_ballots enable row level security;
alter table public.gatherly_scores enable row level security;
alter table public.gatherly_prize_budget enable row level security;
alter table public.gatherly_prize_entries enable row level security;
revoke all on public.gatherly_drink_items,public.gatherly_drink_choices,public.gatherly_games,
 public.gatherly_game_poll,public.gatherly_game_receipts,public.gatherly_game_ballots,public.gatherly_scores,
 public.gatherly_prize_budget,public.gatherly_prize_entries from anon,authenticated;

create function public.gatherly_fun_write(action text, p jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare phase text; limit_picks integer; selections uuid[]; target uuid; drink public.gatherly_drink_items%rowtype;
 prize public.gatherly_prize_entries%rowtype; cap integer;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if action not in ('drink_choice','drink_obtained','game_vote') and not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 target:=(p->>'target')::uuid;
 if action='drink_add' then
  insert into public.gatherly_drink_items(activity,title,kind,units,quantity,buyer)
  values(target,trim(p->>'title'),p->>'kind',trim(p->>'units'),(p->>'quantity')::integer,(p->>'buyer')::uuid);
 elsif action='drink_choice' then
  select * into drink from public.gatherly_drink_items where id=target;
  if not found or drink.kind<>'Non-alcoholic drink' or not public.gatherly_has_joined(drink.activity,auth.uid()) then return false; end if;
  if (p->>'servings')::integer=0 then delete from public.gatherly_drink_choices where item=target and member=auth.uid();
  else insert into public.gatherly_drink_choices values(target,auth.uid(),(p->>'servings')::integer)
  on conflict(item,member) do update set servings=excluded.servings; end if;
 elsif action='drink_obtained' then
  update public.gatherly_drink_items set obtained=true where id=target and (buyer=auth.uid() or public.gatherly_is_admin());
  return found;
 elsif action='game_add' then
  select state into phase from public.gatherly_game_poll where id=1 for update;
  if phase<>'Draft' then return false; end if;
  insert into public.gatherly_games(title,instructions,materials,safety,minutes,min_players,max_players)
  values(trim(p->>'title'),trim(p->>'instructions'),trim(p->>'materials'),trim(p->>'safety'),(p->>'minutes')::integer,(p->>'min')::integer,(p->>'max')::integer);
 elsif action='game_phase' then
  update public.gatherly_game_poll g set state=p->>'phase',pick_limit=case when g.state='Draft' then (p->>'limit')::integer else g.pick_limit end
  where g.id=1 and ((g.state='Draft' and p->>'phase'='Open' and (select count(*) from public.gatherly_games)>=greatest(2,(p->>'limit')::integer))
  or (g.state='Open' and p->>'phase'='Closed'));
  return found;
 elsif action='game_vote' then
  select state,pick_limit into phase,limit_picks from public.gatherly_game_poll where id=1 for update;
  select array_agg(distinct raw::uuid) into selections from jsonb_array_elements_text(p->'choices') raw;
  if phase<>'Open' or selections is null or cardinality(selections)>limit_picks
   or exists(select 1 from unnest(selections) pick where not exists(select 1 from public.gatherly_games where id=pick))
  then return false; end if;
  insert into public.gatherly_game_receipts values(auth.uid()) on conflict do nothing;
  if not found then return false; end if;
  insert into public.gatherly_game_ballots(picks) values(selections);
 elsif action='game_finalize' then
  update public.gatherly_games set finalized=true,itinerary_id=(p->>'itinerary')::uuid
  where id=target and (select state from public.gatherly_game_poll where id=1)<>'Open';
  return found;
 elsif action='game_score' then
  if not exists(select 1 from public.gatherly_games where id=target and finalized) then return false; end if;
  insert into public.gatherly_scores(game,team,points,explanation,scorer)
  values(target,trim(p->>'team'),(p->>'points')::integer,trim(p->>'note'),auth.uid());
 elsif action='prize_budget' then
  perform 1 from public.gatherly_prize_budget where id=1 for update;
  if exists(select 1 from public.gatherly_prize_entries group by category having sum(cents)>(p->>lower(category))::integer) then return false; end if;
  update public.gatherly_prize_budget set materials=(p->>'materials')::integer,prizes=(p->>'prizes')::integer,
  contingency=(p->>'contingency')::integer where id=1;
 elsif action='prize_add' then
  select case p->>'category' when 'Materials' then materials when 'Prizes' then prizes when 'Contingency' then contingency end into cap
  from public.gatherly_prize_budget where id=1 for update;
  if cap is null or coalesce((select sum(cents) from public.gatherly_prize_entries where category=p->>'category'),0)+(p->>'cents')::integer>cap then return false; end if;
  insert into public.gatherly_prize_entries(title,category,cents) values(trim(p->>'title'),p->>'category',(p->>'cents')::integer);
 elsif action='prize_step' then
  update public.gatherly_prize_entries set state=p->>'state',recipient=case when p->>'state'='Awarded' then trim(p->>'recipient') else '' end
  where id=target and (state='Planned' and p->>'state'='Purchased'
  or state='Purchased' and category='Prizes' and p->>'state'='Awarded' and trim(p->>'recipient')<>'');
  return found;
 else return false; end if;
 return true;
end;
$$;

create function public.gatherly_fun_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare adm boolean := public.gatherly_is_admin(); poll public.gatherly_game_poll%rowtype; results boolean;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select * into strict poll from public.gatherly_game_poll where id=1;
 results:=poll.state='Closed' and (select count(*) from public.gatherly_game_ballots)>=3;
 return jsonb_build_object(
 'activities',case when adm then coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by title)
 from public.gatherly_activities where enabled),'[]'::jsonb) else '[]'::jsonb end,
 'members',case when adm then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name)
 from public.gatherly_members where state='active'),'[]'::jsonb) else '[]'::jsonb end,
 'itinerary',case when adm then coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by starts,id)
 from public.gatherly_itinerary),'[]'::jsonb) else '[]'::jsonb end,
 'drinks',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'kind',i.kind,'activity',a.title,'units',i.units,
 'quantity',i.quantity,'buyer',case when adm or i.buyer=auth.uid() then m.name end,'mine',i.buyer=auth.uid(),
 'obtained',i.obtained,'joined',public.gatherly_has_joined(i.activity,auth.uid()),
 'servings',coalesce((select c.servings from public.gatherly_drink_choices c where c.item=i.id and c.member=auth.uid()),0),
 'demand',case when adm or i.buyer=auth.uid() then coalesce((select sum(c.servings) from public.gatherly_drink_choices c
 where c.item=i.id and public.gatherly_has_joined(i.activity,c.member)),0) end) order by a.title,i.title,i.id)
 from public.gatherly_drink_items i join public.gatherly_activities a on a.id=i.activity left join public.gatherly_members m on m.id=i.buyer
 where a.enabled or adm),'[]'::jsonb),
 'poll',jsonb_build_object('state',poll.state,'limit',poll.pick_limit,'results',results,
 'voted',exists(select 1 from public.gatherly_game_receipts where member=auth.uid())),
 'games',coalesce((select jsonb_agg(to_jsonb(g)||jsonb_build_object('itinerary',i.title,
 'votes',case when results then (select count(*) from public.gatherly_game_ballots b where g.id=any(b.picks)) end,
 'scores',coalesce((select jsonb_agg(to_jsonb(t) order by t.points desc,t.team) from (
  select team,sum(points) points from public.gatherly_scores where game=g.id group by team) t),'[]'::jsonb),
 'history',case when adm then coalesce((select jsonb_agg(jsonb_build_object('team',s.team,'points',s.points,'reason',s.explanation) order by s.recorded desc,s.id)
 from public.gatherly_scores s where s.game=g.id),'[]'::jsonb) else '[]'::jsonb end) order by g.title,g.id)
 from public.gatherly_games g left join public.gatherly_itinerary i on i.id=g.itinerary_id
 where adm or poll.state<>'Draft' or g.finalized),'[]'::jsonb),
 'budget',(select to_jsonb(b)-'id' from public.gatherly_prize_budget b where id=1),
 'prizes',coalesce((select jsonb_agg(to_jsonb(p) order by p.category,p.title,p.id) from public.gatherly_prize_entries p),'[]'::jsonb));
end;
$$;
revoke all on function public.gatherly_fun_write(text,jsonb),public.gatherly_fun_read() from public,anon;
grant execute on function public.gatherly_fun_write(text,jsonb),public.gatherly_fun_read() to authenticated;
commit;
