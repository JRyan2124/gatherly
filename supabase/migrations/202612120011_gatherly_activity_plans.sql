begin;
create table public.gatherly_spaces (
 id uuid primary key default gen_random_uuid(), activity uuid not null references public.gatherly_activities(id),
 name text not null check(char_length(trim(name)) between 1 and 120),
 kind text not null check(kind in ('Room','Tent')),
 capacity integer not null check(capacity between 1 and 100),
 notes text not null check(char_length(notes)<=600)
);
create table public.gatherly_space_bookings (
 activity uuid not null references public.gatherly_activities(id),
 member uuid not null references public.gatherly_members(id),
 space uuid not null references public.gatherly_spaces(id),
 primary key(activity,member)
);
create table public.gatherly_karaoke (
 activity uuid primary key references public.gatherly_activities(id),
 supplier text not null check(char_length(trim(supplier)) between 1 and 120),
 contact text not null check(char_length(contact)<=100),
 rental integer not null check(rental between 0 and 100000000),
 hours integer not null check(hours between 1 and 48),
 reservation text not null check(reservation in ('Planning','Reserved','Completed')),
 delivery text not null check(char_length(delivery)<=500)
);
create table public.gatherly_songs (
 id uuid primary key default gen_random_uuid(), activity uuid not null references public.gatherly_karaoke(activity),
 member uuid not null references public.gatherly_members(id),
 title text not null check(char_length(trim(title)) between 1 and 120),
 artist text not null check(char_length(artist)<=120),
 status text not null default 'Queued' check(status in ('Queued','Sung','Removed')),
 created_at timestamptz not null default now()
);
alter table public.gatherly_spaces enable row level security;
alter table public.gatherly_space_bookings enable row level security;
alter table public.gatherly_karaoke enable row level security;
alter table public.gatherly_songs enable row level security;
revoke all on public.gatherly_spaces,public.gatherly_space_bookings,public.gatherly_karaoke,public.gatherly_songs from anon,authenticated;
create function public.gatherly_has_joined(target uuid, person uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.gatherly_activity_replies r join public.gatherly_activities a on a.id=r.activity_id
 where r.activity_id=target and r.member_id=person and r.status='Join' and a.enabled);
$$;
create function public.gatherly_space_add(target uuid,label text, type text, cap integer, details text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 insert into public.gatherly_spaces(activity,name,kind,capacity,notes) values(target,trim(label),type,cap,trim(details));
 return true;
end;
$$;
create function public.gatherly_space_book(target uuid, taking boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare room public.gatherly_spaces%rowtype;
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 select * into room from public.gatherly_spaces where id=target;
 if not found then return false; end if;
 perform 1 from public.gatherly_activities where id=room.activity for update;
 if taking then
  if not public.gatherly_has_joined(room.activity,auth.uid()) or
   (select count(*) from public.gatherly_space_bookings b where b.space=target and b.member<>auth.uid())>=room.capacity
   then return false; end if;
  insert into public.gatherly_space_bookings(activity,member,space) values(room.activity,auth.uid(),target)
  on conflict(activity,member) do update set space=excluded.space;
 else
  delete from public.gatherly_space_bookings where space=target and member=auth.uid();
 end if;
 return found;
end;
$$;
create function public.gatherly_karaoke_save(target uuid, vendor text, phone text, fee integer, duration integer, phase text, logistics text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
 insert into public.gatherly_karaoke values(target,trim(vendor),trim(phone),fee,duration,phase,trim(logistics))
 on conflict(activity) do update set supplier=excluded.supplier,contact=excluded.contact,rental=excluded.rental,
 hours=excluded.hours,reservation=excluded.reservation,delivery=excluded.delivery;
 return true;
end;
$$;
create function public.gatherly_song_add(target uuid, song text, performer text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 if not public.gatherly_has_joined(target,auth.uid()) then return false; end if;
 perform 1 from public.gatherly_karaoke where activity=target for update;
 if not found or (select count(*) from public.gatherly_songs where activity=target and member=auth.uid() and status='Queued')>=10 then return false; end if;
 insert into public.gatherly_songs(activity,member,title,artist) values(target,auth.uid(),trim(song),trim(performer));
 return true;
end;
$$;
create function public.gatherly_song_finish(target uuid, outcome text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 update public.gatherly_songs set status=outcome where id=target and status='Queued'
 and ((outcome='Removed' and member=auth.uid()) or (outcome in ('Removed','Sung') and public.gatherly_is_admin()));
 return found;
end;
$$;
create function public.gatherly_activity_plans() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare adm boolean := public.gatherly_is_admin();
begin
 if not public.gatherly_active() then raise insufficient_privilege; end if;
 return jsonb_build_object('activities',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by title,id)
 from public.gatherly_activities where enabled and adm),'[]'::jsonb),
 'spaces',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'type',s.kind,'capacity',s.capacity,
 'activity',a.title,'notes',s.notes,'eligible',public.gatherly_has_joined(s.activity,auth.uid()),
 'booked',exists(select 1 from public.gatherly_space_bookings b where b.space=s.id and b.member=auth.uid()),
 'count',(select count(*) from public.gatherly_space_bookings b where b.space=s.id),
 'occupants',case when adm then coalesce((select jsonb_agg(m.name order by m.name,m.id)
  from public.gatherly_space_bookings b join public.gatherly_members m on m.id=b.member where b.space=s.id
  and m.state='active' and public.gatherly_has_joined(s.activity,b.member)),'[]'::jsonb) else '[]'::jsonb end)
 order by a.title,s.name,s.id) from public.gatherly_spaces s join public.gatherly_activities a on a.id=s.activity
 where adm or a.enabled or exists(select 1 from public.gatherly_space_bookings b where b.space=s.id and b.member=auth.uid())),'[]'::jsonb),
 'karaoke',coalesce((select jsonb_agg((to_jsonb(k)-'contact')||jsonb_build_object('title',a.title,
 'contact',case when adm then k.contact end,'joined',public.gatherly_has_joined(k.activity,auth.uid()),
 'songs',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'artist',s.artist,'status',s.status,'name',m.name,'own',s.member=auth.uid())
  order by s.created_at,s.id) from public.gatherly_songs s join public.gatherly_members m on m.id=s.member
  where s.activity=k.activity and s.status<>'Removed' and (adm or public.gatherly_has_joined(k.activity,auth.uid()))),'[]'::jsonb))
 order by a.title,a.id) from public.gatherly_karaoke k join public.gatherly_activities a on a.id=k.activity where adm or a.enabled),'[]'::jsonb));
end;
$$;
create function public.gatherly_clear_departed_booking() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status='Join' and new.status<>'Join' then
  delete from public.gatherly_space_bookings where activity=new.activity_id and member=new.member_id;
 end if;
 return new;
end;
$$;
create trigger gatherly_release_space after update of status on public.gatherly_activity_replies
for each row execute function public.gatherly_clear_departed_booking();
revoke all on function public.gatherly_clear_departed_booking() from public,anon,authenticated;
revoke all on function public.gatherly_has_joined(uuid,uuid) from public,anon,authenticated;
revoke all on function public.gatherly_space_add(uuid,text,text,integer,text),public.gatherly_space_book(uuid,boolean),
 public.gatherly_karaoke_save(uuid,text,text,integer,integer,text,text),public.gatherly_song_add(uuid,text,text),public.gatherly_song_finish(uuid,text),
 public.gatherly_activity_plans() from public,anon;
grant execute on function public.gatherly_space_add(uuid,text,text,integer,text),public.gatherly_space_book(uuid,boolean),
 public.gatherly_karaoke_save(uuid,text,text,integer,integer,text,text),public.gatherly_song_add(uuid,text,text),public.gatherly_song_finish(uuid,text),
 public.gatherly_activity_plans() to authenticated;
commit;
