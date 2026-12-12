begin;
create table public.gatherly_faculty_poll (
  id integer primary key check(id=1),
  state text not null default 'draft' check(state in ('draft','open','closed')),
  decision text check(decision in ('Invite','Do not invite')),
  coordinator text not null default '' check(char_length(coordinator)<=120)
);
insert into public.gatherly_faculty_poll(id) values(1);
create table public.gatherly_faculty_receipts (member_id uuid primary key references public.gatherly_members(id) on delete cascade);
create table public.gatherly_faculty_ballots (
  id uuid primary key default gen_random_uuid(),
  choice text not null check(choice in ('Yes','Undecided','No')),
  reason text not null check((choice='Yes' and reason='') or (choice<>'Yes' and char_length(trim(reason)) between 1 and 500))
);
create table public.gatherly_suggestions (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references public.gatherly_members(id) on delete set null,
  anonymous boolean not null default false,
  scope text not null check(scope in ('Event','Group')),
  category text not null check(category in ('General','Venue','Activities','Food','Transport','Budget')),
  idea text not null check(char_length(trim(idea)) between 1 and 1500),
  status text not null default 'Submitted' check(status in ('Submitted','Under Review','Approved','Declined','Implemented')),
  response text not null default '' check(char_length(response)<=1000)
);
alter table public.gatherly_faculty_poll enable row level security;
alter table public.gatherly_faculty_receipts enable row level security;
alter table public.gatherly_faculty_ballots enable row level security;
alter table public.gatherly_suggestions enable row level security;
revoke all on public.gatherly_faculty_poll,public.gatherly_faculty_receipts,
 public.gatherly_faculty_ballots,public.gatherly_suggestions from anon,authenticated;

create function public.gatherly_active() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.gatherly_members where id=auth.uid() and state='active');
$$;
create function public.gatherly_consultation() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare poll public.gatherly_faculty_poll%rowtype;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select * into strict poll from public.gatherly_faculty_poll where id=1;
 return jsonb_build_object('faculty', jsonb_build_object('state',poll.state,
  'decision',poll.decision,'coordinator',poll.coordinator,
  'voted',exists(select 1 from public.gatherly_faculty_receipts where member_id=auth.uid()),
  'counts',case when poll.state='closed' then (select case when count(*)>=3 then jsonb_build_object(
   'Yes',count(*) filter(where choice='Yes'),'Undecided',count(*) filter(where choice='Undecided'),
   'No',count(*) filter(where choice='No')) end from public.gatherly_faculty_ballots) end),
  'suggestions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'scope',s.scope,
   'category',s.category,'idea',s.idea,'author',case when not s.anonymous and m.state='active' then m.name end,
   'status',s.status,'response',s.response) order by s.id)
   from public.gatherly_suggestions s left join public.gatherly_members m on m.id=s.author_id),'[]'::jsonb));
end;
$$;
create function public.gatherly_faculty_vote(answer text, explanation text) returns boolean
language plpgsql security definer set search_path='' as $$
declare phase text;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select state into phase from public.gatherly_faculty_poll where id=1 for update;
 if phase<>'open' then return false; end if;
 insert into public.gatherly_faculty_receipts values(auth.uid()) on conflict do nothing;
 if not found then return false; end if;
 insert into public.gatherly_faculty_ballots(choice,reason) values(answer,case when answer='Yes' then '' else trim(explanation) end);
 return true;
end;
$$;
create function public.gatherly_faculty_phase(target text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 update public.gatherly_faculty_poll set state=target
 where id=1 and ((state='draft' and target='open') or (state='open' and target='closed'));
 return found;
end;
$$;
create function public.gatherly_faculty_decide(outcome text, assigned text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 update public.gatherly_faculty_poll set decision=outcome,coordinator=case when outcome='Invite' then trim(assigned) else '' end
 where id=1 and state='closed';
 return found;
end;
$$;
create function public.gatherly_suggest(board text, topic text, message text, hide_name boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 insert into public.gatherly_suggestions(author_id,anonymous,scope,category,idea)
 values(case when hide_name then null else auth.uid() end, hide_name,board,topic,trim(message));
 return true;
end;
$$;
create function public.gatherly_review_suggestion(target uuid, next_status text, reply text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 update public.gatherly_suggestions set status=next_status,response=trim(reply) where id=target;
 return found;
end;
$$;
revoke all on function public.gatherly_active(),public.gatherly_consultation(),public.gatherly_faculty_vote(text,text),
 public.gatherly_faculty_phase(text),public.gatherly_faculty_decide(text,text),public.gatherly_suggest(text,text,text,boolean),
 public.gatherly_review_suggestion(uuid,text,text) from public,anon;
grant execute on function public.gatherly_consultation(),public.gatherly_faculty_vote(text,text),
 public.gatherly_faculty_phase(text),public.gatherly_faculty_decide(text,text),public.gatherly_suggest(text,text,text,boolean),
 public.gatherly_review_suggestion(uuid,text,text) to authenticated;
commit;
