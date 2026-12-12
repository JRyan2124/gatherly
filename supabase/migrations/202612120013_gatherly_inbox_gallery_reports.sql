begin;
create table public.gatherly_announcements (
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(trim(title)) between 1 and 120),
 body text not null check(char_length(trim(body)) between 1 and 1500), pinned boolean not null default false,
 published timestamptz not null default now()
);
create table public.gatherly_announcement_reads (
 announcement uuid not null references public.gatherly_announcements(id) on delete cascade,
 member uuid not null references public.gatherly_members(id) on delete cascade,
 read_at timestamptz not null default now(), primary key(announcement,member)
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('gatherly-photos','gatherly-photos',false,2097152,array['image/webp']);
create table public.gatherly_gallery (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.gatherly_members(id),
 object_path text not null unique, checksum text not null unique check(checksum ~ '^[0-9a-f]{64}$'),
 caption text not null check(char_length(caption)<=300),
 album text not null check(album in ('Travel','Food','Activities','Group photos','Other')),
 shared boolean not null default true, added timestamptz not null default now()
);
alter table public.gatherly_announcements enable row level security;
alter table public.gatherly_announcement_reads enable row level security;
alter table public.gatherly_gallery enable row level security;
revoke all on public.gatherly_announcements,public.gatherly_announcement_reads,public.gatherly_gallery from anon,authenticated;

create function public.gatherly_image_allowed(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select public.gatherly_active() and exists(select 1 from public.gatherly_gallery g where g.object_path=object_name and g.shared);
$$;
revoke all on function public.gatherly_image_allowed(text) from public,anon;
grant execute on function public.gatherly_image_allowed(text) to authenticated;
create policy gatherly_photo_upload on storage.objects for insert to authenticated
 with check(bucket_id='gatherly-photos' and (select public.gatherly_active())
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]webp$');
create policy gatherly_photo_read on storage.objects for select to authenticated
 using(bucket_id='gatherly-photos' and public.gatherly_image_allowed(name));
create function public.gatherly_gallery_add(path text, checksum text, label text, collection text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if split_part(path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects
 where bucket_id='gatherly-photos' and name=path and owner_id=auth.uid()::text) then return false; end if;
 insert into public.gatherly_gallery(owner_id,object_path,checksum,caption,album)
 values(auth.uid(),path,checksum,trim(label),collection) on conflict do nothing;
 return found;
end;
$$;
create function public.gatherly_gallery_duplicate(hash text) returns boolean
language sql stable security definer set search_path='' as $$
 select public.gatherly_active() and exists(select 1 from public.gatherly_gallery where checksum=hash and shared);
$$;
create function public.gatherly_gallery_hide(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 update public.gatherly_gallery set shared=false where id=target and shared and (owner_id=auth.uid() or public.gatherly_is_admin());
 return found;
end;
$$;
create function public.gatherly_gallery_object(target uuid) returns text
language sql stable security definer set search_path='' as $$
 select object_path from public.gatherly_gallery where id=target and shared and public.gatherly_active();
$$;
create function public.gatherly_gallery_read() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'caption',g.caption,'album',g.album,'added',g.added,
 'by',m.name,'can_hide',g.owner_id=auth.uid() or public.gatherly_is_admin()) order by g.added desc,g.id),'[]'::jsonb)
 from public.gatherly_gallery g join public.gatherly_members m on m.id=g.owner_id
 where g.shared and public.gatherly_active();
$$;
create function public.gatherly_announcement_write(heading text, message text, pin boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 insert into public.gatherly_announcements(title,body,pinned) values(trim(heading),trim(message),pin);
 return true;
end;
$$;
create function public.gatherly_announcement_read(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 insert into public.gatherly_announcement_reads(announcement,member) values(target,auth.uid()) on conflict do nothing;
 return true;
end;
$$;
create function public.gatherly_reminders() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'announcements',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'body',a.body,'pinned',a.pinned,
 'read',r.read_at is not null,'published',a.published) order by a.pinned desc,a.published desc,a.id)
 from public.gatherly_announcements a left join public.gatherly_announcement_reads r on r.announcement=a.id and r.member=auth.uid()),'[]'::jsonb),
 'rsvp',(select status from public.gatherly_rsvps where member_id=auth.uid()),
 'event',(select jsonb_build_object('venue',venue,'date',outing_date) from public.gatherly_event where id=1),
 'schedule',coalesce((select jsonb_agg(jsonb_build_object('id',id,'starts',starts,'title',title,'location',location) order by starts,id)
 from public.gatherly_itinerary where starts>=timezone('Asia/Manila',now())),'[]'::jsonb),
 'tasks',coalesce((select jsonb_agg(jsonb_build_object('title',label,'status',status,'deadline',deadline) order by deadline,label,id)
 from public.gatherly_tasks where assignee=auth.uid() and status<>'Completed' and deadline is not null),'[]'::jsonb),
 'rides',coalesce((select jsonb_agg(jsonb_build_object('title',r.leg||' pickup','pickup',r.pickup,'departure',r.departure) order by departure,r.id)
 from public.gatherly_rides r join public.gatherly_ride_requests q on q.ride=r.id
 where q.passenger=auth.uid() and q.status='Accepted' and r.open and r.departure>=timezone('Asia/Manila',now())),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('title',c.title,'due',c.due) order by c.due,c.title,d.id)
 from public.gatherly_dues d join public.gatherly_charges c on c.id=d.charge_id where d.member_id=auth.uid() and c.due is not null
 and c.cents>coalesce((select sum(a.cents) from public.gatherly_allocations a join public.gatherly_payments p on p.id=a.payment_id
 where a.due_id=d.id and p.status='Verified'),0)),'[]'::jsonb));
end;
$$;
create function public.gatherly_report() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare gross bigint; refunded bigint; expected bigint;
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 select coalesce(sum(cents),0) into gross from public.gatherly_payments where status='Verified';
 select coalesce(sum(cents),0) into refunded from public.gatherly_refunds where status='Paid';
 select coalesce(sum(c.cents),0) into expected from public.gatherly_dues d join public.gatherly_charges c on c.id=d.charge_id;
 return jsonb_build_object('attendance',public.gatherly_dashboard()->'counts',
 'finance',jsonb_build_object('Expected contributions',expected,'Verified before refunds',gross,
 'Paid refunds',refunded,'Net collections after refunds',gross-refunded,'Outstanding before refunds',expected-gross,
 'Pending verification',coalesce((select sum(cents) from public.gatherly_payments where status='Pending'),0),
 'Personal shared expenses',coalesce((select sum(cents) from public.gatherly_expenses),0)),
 'operations',jsonb_build_object('Open ride offers',(select count(*) from public.gatherly_rides where open and departure>timezone('Asia/Manila',now())),
 'Accepted ride requests',(select count(*) from public.gatherly_ride_requests where status='Accepted'),
 'Food groups',(select count(*) from public.gatherly_food_groups),
 'Equipment items still needed',(select coalesce(sum(greatest(i.needed-coalesce((select sum(o.offered) from public.gatherly_equipment_offers o
 where o.item=i.id and o.status in ('Assigned','Delivered','Returned')),0),0)),0) from public.gatherly_equipment i),
 'Tasks completed',(select count(*) from public.gatherly_tasks where status='Completed'),
 'Tasks open',(select count(*) from public.gatherly_tasks where status<>'Completed'),
 'Prize items awarded',(select count(*) from public.gatherly_prize_entries where state='Awarded'),
 'Finalized games',(select count(*) from public.gatherly_games where finalized),
 'Photos shared',(select count(*) from public.gatherly_gallery where shared)));
end;
$$;
revoke all on function public.gatherly_gallery_add(text,text,text,text),public.gatherly_gallery_duplicate(text),
 public.gatherly_gallery_hide(uuid),public.gatherly_gallery_object(uuid),public.gatherly_gallery_read(),
 public.gatherly_announcement_write(text,text,boolean),public.gatherly_announcement_read(uuid),public.gatherly_reminders(),public.gatherly_report() from public,anon;
grant execute on function public.gatherly_gallery_add(text,text,text,text),public.gatherly_gallery_duplicate(text),
 public.gatherly_gallery_hide(uuid),public.gatherly_gallery_object(uuid),public.gatherly_gallery_read(),
 public.gatherly_announcement_write(text,text,boolean),public.gatherly_announcement_read(uuid),public.gatherly_reminders(),public.gatherly_report() to authenticated;
commit;
