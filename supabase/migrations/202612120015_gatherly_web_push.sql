begin;
create table public.gatherly_push_devices(
 id uuid primary key default gen_random_uuid(), member uuid not null references public.gatherly_members(id) on delete cascade,
 endpoint text not null unique check(char_length(endpoint)<=2048),
 p256dh text not null check(char_length(p256dh) between 40 and 180),
 auth_key text not null check(char_length(auth_key) between 16 and 100)
);
create table public.gatherly_push_jobs(
 id uuid primary key default gen_random_uuid(), device uuid not null references public.gatherly_push_devices(id) on delete cascade,
 dedupe text not null, due timestamptz not null default now(), status text not null default 'Queued' check(status in ('Queued','Leased','Sent','Failed')),
 attempts integer not null default 0, lease uuid, lease_until timestamptz, unique(device,dedupe)
);
create table public.gatherly_push_worker_secret(id integer primary key check(id=1), hash text not null check(hash~'^[0-9a-f]{64}$'));
alter table public.gatherly_push_devices enable row level security;
alter table public.gatherly_push_jobs enable row level security;
alter table public.gatherly_push_worker_secret enable row level security;
revoke all on public.gatherly_push_devices,public.gatherly_push_jobs,public.gatherly_push_worker_secret from anon,authenticated;

create function public.gatherly_push_device(url text, key text, auth text, enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare own_device uuid;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if enabled is null then return false; end if;
 if enabled then
  if url is null or char_length(url)>2048 or url!~'^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|web[.]push[.]apple[.]com|[A-Za-z0-9-]+[.]notify[.]windows[.]com)/'
  or key!~'^[A-Za-z0-9_-]{40,180}$' or auth!~'^[A-Za-z0-9_-]{16,100}$' then return false; end if;
  insert into public.gatherly_push_devices(member,endpoint,p256dh,auth_key) values(auth.uid(),url,key,auth)
  on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key
   where gatherly_push_devices.member=auth.uid() returning id into own_device;
  return own_device is not null;
 end if;
 delete from public.gatherly_push_devices where member=auth.uid() and endpoint=url;
 return true;
end;
$$;
create function public.gatherly_push_test(url text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 insert into public.gatherly_push_jobs(device,dedupe)
 select id,'test:'||floor(extract(epoch from now())/60)::text from public.gatherly_push_devices
 where member=auth.uid() and endpoint=url on conflict do nothing;
 return true;
end;
$$;
create function public.gatherly_push_announce() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.gatherly_push_jobs(device,dedupe)
 select d.id,'news:'||new.id::text from public.gatherly_push_devices d join public.gatherly_members m on m.id=d.member where m.state='active'
 on conflict do nothing;
 return new;
end;
$$;
create trigger gatherly_queue_news after insert on public.gatherly_announcements for each row execute function public.gatherly_push_announce();
create function public.gatherly_worker_allowed(secret text) returns boolean
language sql stable security definer set search_path='' as $$
 select char_length(secret)=64 and exists(select 1 from public.gatherly_push_worker_secret
 where id=1 and hash=encode(sha256(convert_to(secret,'UTF8')),'hex'));
$$;
create function public.gatherly_push_claim(secret text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare payload jsonb;
begin
 if not coalesce(public.gatherly_worker_allowed(secret),false) then raise insufficient_privilege; end if;
 insert into public.gatherly_push_jobs(device,dedupe,due)
 select d.id,'outing:'||e.outing_date::text||':'||lead.days::text,
 ((e.outing_date-lead.days)+time '08:00') at time zone 'Asia/Manila'
 from public.gatherly_push_devices d join public.gatherly_members m on m.id=d.member
 join public.gatherly_rsvps r on r.member_id=m.id cross join public.gatherly_event e
 cross join (values(7),(3),(1),(0)) lead(days)
 where m.state='active' and r.status='Going' and e.outing_date is not null
 and (((e.outing_date-lead.days)+time '08:00') at time zone 'Asia/Manila') >= now()-interval '12 hours'
 on conflict do nothing;
 update public.gatherly_push_jobs j set status='Failed',lease=null,lease_until=null
 where j.dedupe like 'outing:%' and j.status in ('Queued','Leased') and not exists(
 select 1 from public.gatherly_push_devices d join public.gatherly_rsvps r on r.member_id=d.member
 cross join public.gatherly_event e where d.id=j.device and r.status='Going'
 and split_part(j.dedupe,':',2)=e.outing_date::text);
 update public.gatherly_push_jobs set status='Failed',lease=null,lease_until=null
 where status='Leased' and lease_until<now() and attempts>=5;
 with candidates as (
 select j.id from public.gatherly_push_jobs j join public.gatherly_push_devices d on d.id=j.device
 join public.gatherly_members m on m.id=d.member where m.state='active' and j.due<=now() and j.attempts<5
 and (j.status='Queued' or (j.status='Leased' and j.lease_until<now()))
 order by j.due,j.id limit 20 for update of j skip locked),
 claimed as (update public.gatherly_push_jobs j set status='Leased',attempts=attempts+1,
 lease=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 from candidates c where j.id=c.id returning j.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'lease',c.lease,'endpoint',d.endpoint,
 'p256dh',d.p256dh,'auth',d.auth_key,'type',split_part(c.dedupe,':',1))),'[]'::jsonb)
 into payload from claimed c join public.gatherly_push_devices d on d.id=c.device;
 return payload;
end;
$$;
create function public.gatherly_push_finish(secret text, job uuid, ticket uuid, result text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.gatherly_worker_allowed(secret),false) then raise insufficient_privilege; end if;
 if result='Gone' then
  delete from public.gatherly_push_devices where id=(select device from public.gatherly_push_jobs where id=job and lease=ticket and status='Leased'); return found;
 end if;
 if result not in ('Sent','Retry','Failed') then return false; end if;
 update public.gatherly_push_jobs set status=case when result='Sent' then 'Sent'
 when result='Retry' and attempts<5 then 'Queued' else 'Failed' end,
 due=now()+make_interval(mins=>(power(2,attempts))::integer),lease=null,lease_until=null
 where id=job and lease=ticket and status='Leased';
 return found;
end;
$$;
revoke all on function public.gatherly_push_announce(),public.gatherly_worker_allowed(text) from public,anon,authenticated;
revoke all on function public.gatherly_push_device(text,text,text,boolean),public.gatherly_push_test(text) from public,anon;
grant execute on function public.gatherly_push_device(text,text,text,boolean),public.gatherly_push_test(text) to authenticated;
revoke all on function public.gatherly_push_claim(text),public.gatherly_push_finish(text,uuid,uuid,text) from public,authenticated;
grant execute on function public.gatherly_push_claim(text),public.gatherly_push_finish(text,uuid,uuid,text) to anon;
commit;
