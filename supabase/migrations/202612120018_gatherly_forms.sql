begin;
create table public.gatherly_forms(
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(trim(title)) between 1 and 120),
 intro text not null check(char_length(intro)<=1000),
 category text not null check(category in ('General feedback','Venue','Faculty','Games','Date','Budget','Food','Gift')),
 anonymous boolean not null check(anonymous or category='General feedback'),
 audience text not null check(audience in ('All','Going','Activity')),
 activity uuid references public.gatherly_activities(id), check((audience='Activity')=(activity is not null)),
 opens timestamptz, closes timestamptz, check(opens is null or closes is null or opens<closes),
 state text not null default 'Draft' check(state in ('Draft','Published','Closed','Finalized','Archived')),
 replaces uuid references public.gatherly_forms(id),
 questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 12)
);
create table public.gatherly_form_receipts(
 poll uuid not null references public.gatherly_forms(id), member uuid not null references public.gatherly_members(id), primary key(poll,member)
);
create table public.gatherly_form_ballots(
 id uuid primary key default gen_random_uuid(), poll uuid not null references public.gatherly_forms(id),
 identified_member uuid references public.gatherly_members(id), answers jsonb not null
);
alter table public.gatherly_forms enable row level security;
alter table public.gatherly_form_receipts enable row level security;
alter table public.gatherly_form_ballots enable row level security;
revoke all on public.gatherly_forms,public.gatherly_form_receipts,public.gatherly_form_ballots from anon,authenticated;

create function public.gatherly_form_phase(p public.gatherly_forms) returns text
language sql stable set search_path='' as $$
 select case when p.state='Published' and p.closes<=now() then 'Closed'
 when p.state='Published' and p.opens>now() then 'Scheduled'
 when p.state='Published' then 'Open' else p.state end;
$$;
create function public.gatherly_form_eligible(p public.gatherly_forms, person uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.gatherly_targets(p.audience,p.activity,'{}'::uuid[]) t where t.id=person);
$$;
create function public.gatherly_forms_write(action text, target uuid, doc jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare prior public.gatherly_forms%rowtype; new_id uuid;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 if action in ('create','edit') then
  if exists(select 1 from jsonb_array_elements(doc->'questions') q where
    coalesce(q->>'prompt','')='' or char_length(q->>'prompt')>200 or
    coalesce(q->>'type','') not in ('single','multiple','three','rating','ranking','date','budget','short','long')) then return null; end if;
  if action='create' then
   insert into public.gatherly_forms(title,intro,category,anonymous,audience,activity,opens,closes,questions)
    values(trim(doc->>'title'),trim(doc->>'intro'),doc->>'category',
    (doc->>'anonymous')::boolean or doc->>'category'<>'General feedback',doc->>'audience',(doc->>'activity')::uuid,
    (doc->>'opens')::timestamptz,(doc->>'closes')::timestamptz,doc->'questions') returning id into new_id;
  else
   update public.gatherly_forms set title=trim(doc->>'title'),intro=trim(doc->>'intro'),category=doc->>'category',
   anonymous=(doc->>'anonymous')::boolean or doc->>'category'<>'General feedback',audience=doc->>'audience',
   activity=(doc->>'activity')::uuid,opens=(doc->>'opens')::timestamptz,closes=(doc->>'closes')::timestamptz,questions=doc->'questions'
   where id=target and state='Draft' returning id into new_id;
  end if;
  return new_id;
 end if;
 select * into prior from public.gatherly_forms where id=target for update;
 if not found then return null; end if;
 if action='duplicate' then
  insert into public.gatherly_forms(title,intro,category,anonymous,audience,activity,questions,replaces) values
    (left(prior.title,110)||' (copy)',prior.intro,prior.category,prior.anonymous,prior.audience,prior.activity,prior.questions,prior.id)
    returning id into new_id;
  return new_id;
 end if;
 update public.gatherly_forms set state=case action when 'publish' then 'Published' when 'close' then 'Closed'
 when 'finalize' then 'Finalized' when 'archive' then 'Archived' else state end
 where id=target and ((action='publish' and prior.state='Draft' and (closes is null or closes>now()))
 or (action='close' and prior.state='Published') or (action='finalize' and public.gatherly_form_phase(prior)='Closed')
 or (action='archive' and prior.state='Finalized'));
 return case when found then target end;
end;
$$;
create function public.gatherly_form_submit(target uuid, payload jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare p public.gatherly_forms%rowtype; q jsonb; answer jsonb; entry jsonb;
 idx integer:=0; kind text; allowed text[]; v text; chosen text[]; cleaned jsonb:='{}'::jsonb; condition jsonb;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select * into p from public.gatherly_forms where id=target for share;
 if not found or public.gatherly_form_phase(p)<>'Open' or not public.gatherly_form_eligible(p,auth.uid()) or jsonb_typeof(payload)<>'object' then return false; end if;
 for q in select value from jsonb_array_elements(p.questions) loop
  idx:=idx+1; kind:=q->>'type'; answer:=payload->idx::text;
  condition:=q->'condition';
  if jsonb_typeof(condition)='object' and cleaned->(condition->>'question')->>'value' is distinct from condition->>'equals' then continue; end if;
  if answer is null or answer='null'::jsonb then
   if coalesce((q->>'required')::boolean,false) then return false; end if; continue;
  end if;
  entry:=answer->'value'; v:=answer->>'value';
  if entry is null or entry='null'::jsonb then return false; end if;
  select coalesce(array_agg(x),'{}'::text[]) into allowed from jsonb_array_elements_text(q->'options') x;
  if kind in ('single','three') then
   if jsonb_typeof(entry)<>'string' or not v=any(allowed) then return false; end if;
   if kind='three' and v in ('Undecided','No') and char_length(trim(coalesce(answer->>'reason',''))) not between 1 and 500 then return false; end if;
  elsif kind in ('multiple','ranking') then
   if jsonb_typeof(entry)<>'array' then return false; end if;
   select array_agg(x) into chosen from jsonb_array_elements_text(entry) x;
   if chosen is null or not chosen <@ allowed or (select count(distinct x) from unnest(chosen) x)<>cardinality(chosen)
    or (kind='ranking' and cardinality(chosen)<>cardinality(allowed)) or cardinality(chosen)>coalesce((q->>'limit')::integer,cardinality(allowed))
   then return false; end if;
  elsif kind='rating' then
   if v!~'^[1-5]$' then return false; end if;
  elsif kind='budget' then
   if v!~'^[0-9]{1,7}([.][0-9]{1,2})?$' then return false; end if;
  elsif kind='date' then
   if v!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
   perform v::date;
  elsif char_length(trim(v)) not between 1 and case when kind='short' then 200 else 1500 end then return false;
  end if;
  cleaned:=cleaned||jsonb_build_object(idx::text,jsonb_build_object('value',entry,
   'reason',case when kind='three' and v in ('Undecided','No') then trim(answer->>'reason') end));
 end loop;
 insert into public.gatherly_form_receipts values(target,auth.uid()) on conflict do nothing;
 if not found then return false; end if;
 insert into public.gatherly_form_ballots(poll,identified_member,answers) values(target,case when not p.anonymous then auth.uid() end,cleaned);
 return true;
end;
$$;
create function public.gatherly_form_results(target uuid, question integer, kind text) returns jsonb
language sql stable security definer set search_path='' as $$
 with vals as (select answers->question::text->'value' as value from public.gatherly_form_ballots where poll=target and answers?question::text),
 expanded as (
 select case when jsonb_typeof(v.value)='array' then j.item else v.value#>>'{}' end option
 from vals v left join lateral jsonb_array_elements_text(case when kind='ranking' then jsonb_build_array(v.value->0)
 when kind='multiple' then v.value else '[]'::jsonb end) j(item) on true),
 counts as (select option,count(*) n from expanded where option is not null group by option)
 select case when kind in ('single','multiple','three','ranking','date','rating') then coalesce((select jsonb_object_agg(option,n) from counts),'{}'::jsonb)
 when kind='budget' then jsonb_build_object('Average PHP',round((select avg((value#>>'{}')::numeric) from vals),2))
 else jsonb_build_object('Responses',(select count(*) from vals)) end;
$$;
create function public.gatherly_forms_read(target uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare adm boolean := public.gatherly_is_admin();
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return coalesce((select jsonb_agg((to_jsonb(p)-'state')||jsonb_build_object('phase',public.gatherly_form_phase(p),
 'voted',exists(select 1 from public.gatherly_form_receipts r where r.poll=p.id and r.member=auth.uid()),
 'eligible',public.gatherly_form_eligible(p,auth.uid()),
 'results',case when target is not null and public.gatherly_form_phase(p) in ('Closed','Finalized','Archived')
   and (not p.anonymous or (select count(*) from public.gatherly_form_ballots where poll=p.id)>=3)
 then (select jsonb_agg(public.gatherly_form_results(p.id,idx::integer,q->>'type') order by idx)
  from jsonb_array_elements(p.questions) with ordinality x(q,idx)) end,
 'identified',case when adm and target is not null and not p.anonymous and public.gatherly_form_phase(p) in ('Closed','Finalized','Archived')
 then (select jsonb_agg(jsonb_build_object('member',m.name,'answers',b.answers) order by m.name,m.id)
 from public.gatherly_form_ballots b join public.gatherly_members m on m.id=b.identified_member where b.poll=p.id) end)
 order by p.title,p.id) from public.gatherly_forms p where (target is null or p.id=target)
 and (adm or p.state not in ('Draft','Archived') and public.gatherly_form_eligible(p,auth.uid()))),'[]'::jsonb);
end;
$$;
revoke all on function public.gatherly_form_phase(public.gatherly_forms),public.gatherly_form_eligible(public.gatherly_forms,uuid),
 public.gatherly_form_results(uuid,integer,text) from public,anon,authenticated;
revoke all on function public.gatherly_forms_write(text,uuid,jsonb),public.gatherly_form_submit(uuid,jsonb),public.gatherly_forms_read(uuid) from public,anon;
grant execute on function public.gatherly_forms_write(text,uuid,jsonb),public.gatherly_form_submit(uuid,jsonb),public.gatherly_forms_read(uuid) to authenticated;
commit;
