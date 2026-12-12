begin;
create table public.gatherly_live_config(id integer primary key check(id=1), is_open boolean not null default false);
insert into public.gatherly_live_config(id) values(1);
create table public.gatherly_live_presence(
 member uuid primary key references public.gatherly_members(id), status text not null check(status in ('On the way','Arrived','Checked in','Checked out')),
 changed_at timestamptz not null default now()
);
create table public.gatherly_live_log(
 id uuid primary key default gen_random_uuid(), member uuid not null references public.gatherly_members(id),
 actor uuid not null references public.gatherly_members(id), status text not null, changed_at timestamptz not null default now()
);
create table public.gatherly_tournaments(
 id uuid primary key default gen_random_uuid(), game uuid unique not null references public.gatherly_games(id),
 format text not null check(format in ('Elimination','Round robin'))
);
create table public.gatherly_matches(
 tournament uuid not null references public.gatherly_tournaments(id), round_no integer not null, position integer not null,
 team_a text, team_b text, score_a integer check(score_a between 0 and 9999), score_b integer check(score_b between 0 and 9999),
 winner text, saved_at timestamptz, scorer uuid references public.gatherly_members(id), primary key(tournament,round_no,position)
);
create table public.gatherly_cash_entries(
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('Opening balance','Sponsorship','Fund expense','Reimbursement')),
 label text not null check(char_length(trim(label)) between 1 and 120), reference text not null unique check(char_length(trim(reference)) between 1 and 80),
 cents integer not null check(cents between 1 and 100000000), occurred date not null,
 actor uuid not null references public.gatherly_members(id), recorded timestamptz not null default now(),
 reversed_at timestamptz, reversed_by uuid references public.gatherly_members(id), reversal_note text check(char_length(reversal_note)<=500)
);
create unique index gatherly_one_opening on public.gatherly_cash_entries(kind) where kind='Opening balance' and reversed_at is null;
alter table public.gatherly_gallery add column recap_allowed boolean not null default false;
alter table public.gatherly_live_config enable row level security;
alter table public.gatherly_live_presence enable row level security;
alter table public.gatherly_live_log enable row level security;
alter table public.gatherly_tournaments enable row level security;
alter table public.gatherly_matches enable row level security;
alter table public.gatherly_cash_entries enable row level security;
revoke all on public.gatherly_live_config,public.gatherly_live_presence,public.gatherly_live_log,public.gatherly_tournaments,
 public.gatherly_matches,public.gatherly_cash_entries from anon,authenticated;

create function public.gatherly_live_write(person uuid, next_step text) returns boolean
language plpgsql security definer set search_path='' as $$
declare adm boolean := public.gatherly_is_admin(); old_state text; opened boolean;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select is_open into opened from public.gatherly_live_config where id=1 for update;
 if adm and next_step in ('Open','Close') then
  update public.gatherly_live_config set is_open=next_step='Open' where id=1; return true;
 end if;
 if not opened or person is null or not exists(select 1 from public.gatherly_members where id=person and state='active') then return false; end if;
 if not adm and (person<>auth.uid() or not exists(select 1 from public.gatherly_rsvps where member_id=person and status='Going')) then return false; end if;
 select status into old_state from public.gatherly_live_presence where member=person;
 if not (next_step in ('On the way','Arrived','Checked in','Checked out') and
  (adm or (next_step='On the way' and old_state is null) or (next_step='Arrived' and coalesce(old_state,'On the way')='On the way')
   or (next_step='Checked in' and coalesce(old_state,'Arrived') in ('On the way','Arrived'))
   or (next_step='Checked out' and old_state='Checked in'))) then return false; end if;
 if old_state=next_step then return true; end if;
 insert into public.gatherly_live_presence values(person,next_step,now())
 on conflict(member) do update set status=excluded.status,changed_at=excluded.changed_at;
 insert into public.gatherly_live_log(member,actor,status) values(person,auth.uid(),next_step);
 return true;
end;
$$;
create function public.gatherly_live_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare adm boolean := public.gatherly_is_admin(); t timestamp := timezone('Asia/Manila',now());
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object('open',(select is_open from public.gatherly_live_config where id=1),
 'own',(select status from public.gatherly_live_presence where member=auth.uid()),
 'going',exists(select 1 from public.gatherly_rsvps where member_id=auth.uid() and status='Going'),
 'count',(select count(*) from public.gatherly_live_presence p join public.gatherly_members m on m.id=p.member where p.status='Checked in' and m.state='active'),
 'schedule',coalesce((select jsonb_agg(to_jsonb(x) order by x.starts,x.id) from (
 select id,title,starts,location from public.gatherly_itinerary where starts>=t order by starts,id limit 3) x),'[]'::jsonb),
 'recent',(select jsonb_build_object('title',title,'starts',starts,'location',location) from public.gatherly_itinerary where starts<t order by starts desc,id limit 1),
 'members',case when adm then coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'status',p.status) order by m.name,m.id)
 from public.gatherly_members m left join public.gatherly_live_presence p on p.member=m.id where m.state='active'),'[]'::jsonb) else '[]'::jsonb end);
end;
$$;
create function public.gatherly_tournament_create(target uuid, style text, teams text[]) returns boolean
language plpgsql security definer set search_path='' as $$
declare bracket uuid; n integer := cardinality(teams); i integer; j integer; round_index integer:=1; width integer;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if n is null or n<2 or n>16 or style not in ('Elimination','Round robin') or (style='Elimination' and n not in (2,4,8,16))
 or (select count(distinct lower(trim(x))) from unnest(teams) x)<>n
 or exists(select 1 from unnest(teams) x where char_length(trim(x)) not between 1 and 80)
 or not exists(select 1 from public.gatherly_games where id=target and finalized) then return false; end if;
 insert into public.gatherly_tournaments(game,format) values(target,style) on conflict(game) do nothing returning id into bracket;
 if bracket is null then return false; end if;
 if style='Elimination' then
  width:=n/2;
  while width>=1 loop
   for i in 1..width loop
    insert into public.gatherly_matches(tournament,round_no,position,team_a,team_b)
    values(bracket,round_index,i,case when round_index=1 then trim(teams[2*i-1]) end,case when round_index=1 then trim(teams[2*i]) end);
   end loop;
   round_index:=round_index+1; width:=width/2;
  end loop;
 else
  width:=0;
  for i in 1..(n-1) loop
   for j in (i+1)..n loop
    width:=width+1;
    insert into public.gatherly_matches(tournament,round_no,position,team_a,team_b) values(bracket,1,width,trim(teams[i]),trim(teams[j]));
   end loop;
  end loop;
 end if;
 return true;
end;
$$;
create function public.gatherly_tournament_score(target uuid, round_id integer, slot integer, a integer, b integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare style text; entry public.gatherly_matches%rowtype; advances text;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 select format into style from public.gatherly_tournaments where id=target for update;
 if not found or a is null or b is null or a not between 0 and 9999 or b not between 0 and 9999 or (style='Elimination' and a=b) then return false; end if;
 select * into entry from public.gatherly_matches where tournament=target and round_no=round_id and position=slot;
 if not found or entry.saved_at is not null or entry.team_a is null or entry.team_b is null then return false; end if;
 advances:=case when a>b then entry.team_a when b>a then entry.team_b end;
 update public.gatherly_matches set score_a=a,score_b=b,winner=advances,saved_at=now(),scorer=auth.uid()
 where tournament=target and round_no=round_id and position=slot;
 if style='Elimination' then
 update public.gatherly_matches set team_a=case when mod(slot,2)=1 then advances else team_a end,
 team_b=case when mod(slot,2)=0 then advances else team_b end
 where tournament=target and round_no=round_id+1 and position=(slot+1)/2;
 end if;
 return true;
end;
$$;
create function public.gatherly_tournaments_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object('available',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'title',g.title) order by g.title,g.id)
 from public.gatherly_games g where public.gatherly_is_admin() and g.finalized and not exists(select 1 from public.gatherly_tournaments where game=g.id)),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',g.title,'format',t.format,'matches',
 (select jsonb_agg(to_jsonb(m)-'scorer' order by m.round_no,m.position) from public.gatherly_matches m where m.tournament=t.id))
 order by g.title,t.id) from public.gatherly_tournaments t join public.gatherly_games g on t.game=g.id),'[]'::jsonb));
end;
$$;
create function public.gatherly_cash_write(kind text, label text, ref text, amount integer, occurred date) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if occurred>timezone('Asia/Manila',now())::date then return false; end if;
 insert into public.gatherly_cash_entries(kind,label,reference,cents,occurred,actor)
 values(kind,trim(label),upper(trim(ref)),amount,occurred,auth.uid()) on conflict do nothing; return found;
end;
$$;
create function public.gatherly_cash_reverse(target uuid,note text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if char_length(trim(coalesce(note,''))) not between 1 and 500 then return false; end if;
 update public.gatherly_cash_entries set reversed_at=now(),reversed_by=auth.uid(),reversal_note=trim(note)
 where id=target and reversed_at is null;
 return found;
end;
$$;
create function public.gatherly_cash_report() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare opening bigint; money_in bigint; receipts bigint; returned bigint; outgoing bigint; reimburse bigint;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 select coalesce(sum(cents) filter(where kind='Opening balance'),0),coalesce(sum(cents) filter(where kind='Sponsorship'),0),
 coalesce(sum(cents) filter(where kind='Fund expense'),0),coalesce(sum(cents) filter(where kind='Reimbursement'),0)
 into opening,money_in,outgoing,reimburse from public.gatherly_cash_entries where reversed_at is null;
 select coalesce(sum(cents),0) into receipts from public.gatherly_payments where status='Verified';
 select coalesce(sum(cents),0) into returned from public.gatherly_refunds where status='Paid';
 return jsonb_build_object('opening',opening,'sponsorship',money_in,'collections',receipts,'refunds',returned,
 'expenses',outgoing,'reimbursements',reimburse,'remaining',opening+money_in+receipts-returned-outgoing-reimburse,
 'entries',coalesce((select jsonb_agg(to_jsonb(c)-'actor'-'reversed_by' order by occurred desc,recorded desc,id) from public.gatherly_cash_entries c),'[]'::jsonb));
end;
$$;
create function public.gatherly_recap_consent(target uuid, allowed boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 update public.gatherly_gallery set recap_allowed=allowed where id=target and shared and owner_id=auth.uid(); return found;
end;
$$;
create function public.gatherly_recap_photos(mine boolean default false) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'path',g.object_path,'caption',g.caption) order by g.added,g.id),'[]'::jsonb)
 from public.gatherly_gallery g where public.gatherly_active() and g.shared and (case when mine then g.owner_id=auth.uid() else g.recap_allowed end);
$$;
revoke all on function public.gatherly_live_write(uuid,text),public.gatherly_live_read(),
 public.gatherly_tournament_create(uuid,text,text[]),public.gatherly_tournament_score(uuid,integer,integer,integer,integer),public.gatherly_tournaments_read(),
 public.gatherly_cash_write(text,text,text,integer,date),public.gatherly_cash_reverse(uuid,text),public.gatherly_cash_report(),
 public.gatherly_recap_consent(uuid,boolean),public.gatherly_recap_photos(boolean) from public,anon;
grant execute on function public.gatherly_live_write(uuid,text),public.gatherly_live_read(),
 public.gatherly_tournament_create(uuid,text,text[]),public.gatherly_tournament_score(uuid,integer,integer,integer,integer),public.gatherly_tournaments_read(),
 public.gatherly_cash_write(text,text,text,integer,date),public.gatherly_cash_reverse(uuid,text),public.gatherly_cash_report(),
 public.gatherly_recap_consent(uuid,boolean),public.gatherly_recap_photos(boolean) to authenticated;
commit;
