begin;
create or replace function public.gatherly_push_claim(secret text) returns jsonb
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

commit;
