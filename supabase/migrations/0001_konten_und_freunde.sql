-- AlpNivo: Konten, Freunde, Skitage, Live-Standort.
-- Grundsatz: Niemand sieht etwas ohne Anmeldung, und angemeldet nur Eigenes oder was Freunde teilen.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Neue Tabellen und Funktionen sind nicht automatisch über die Schnittstelle erreichbar.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- Tabellen ---------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 2 and 24 and name !~ '[<>[:cntrl:]]'),
  color text not null default '#0062C4' check (color in ('#0062C4', '#D7192A', '#12A06A', '#E87500', '#7B3FC4', '#C2257A', '#0E8C9E', '#011E45')),
  share_days boolean not null default true,
  created_at timestamptz not null default now()
);

-- Eigene Tabelle, damit wirklich nur der Besitzer seinen Code sieht.
create table public.friend_codes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{8}$')
);

create table public.friendships (
  sender uuid not null references public.profiles (id) on delete cascade,
  receiver uuid not null references public.profiles (id) on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (sender, receiver),
  check (sender <> receiver)
);
create unique index friendships_pair on public.friendships (least(sender, receiver), greatest(sender, receiver));
create index friendships_receiver on public.friendships (receiver);

create table public.days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  started_at timestamptz not null check (started_at > '2000-01-01' and isfinite(started_at)),
  ended_at timestamptz not null,
  area text check (char_length(area) <= 120 and area !~ '[<>[:cntrl:]]'),
  runs smallint not null check (runs between 0 and 300),
  lifts smallint not null check (lifts between 0 and 300),
  dist integer not null check (dist between 0 and 600000),
  down integer not null check (down between 0 and 60000),
  top real not null check (top between 0 and 46),
  skiing integer not null check (skiing between 0 and 172800),
  riding integer not null check (riding between 0 and 172800),
  missing integer not null check (missing between 0 and 172800),
  created_at timestamptz not null default now(),
  check (ended_at >= started_at and ended_at <= started_at + interval '48 hours'),
  unique (user_id, started_at)
);

-- GPS-Spuren getrennt von den Zahlen: Freunde sehen die Statistik, nie den Weg.
create table public.tracks (
  day_id uuid primary key references public.days (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  points text not null check (octet_length(points) between 10 and 1500000 and points ~ '^[-0-9.,;]+$')
);
create index tracks_user on public.tracks (user_id);

create table public.kudos (
  day_id uuid not null references public.days (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (day_id, user_id)
);
create index kudos_user on public.kudos (user_id);

-- Nur der letzte Punkt, nur für ausgewählte Freunde, nur bis zum Ablauf.
create table public.live (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  viewers uuid[] not null check (cardinality(viewers) between 1 and 60),
  lng double precision not null check (lng between -180 and 180),
  lat double precision not null check (lat between -90 and 90),
  alt smallint check (alt between -500 and 9000),
  activity text check (char_length(activity) <= 80 and activity !~ '[<>[:cntrl:]]'),
  runs smallint not null default 0 check (runs between 0 and 300),
  down integer not null default 0 check (down between 0 and 60000),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table private.budget (
  user_id uuid not null,
  what text not null,
  day date not null default current_date,
  used integer not null default 0,
  primary key (user_id, what, day)
);
alter table private.budget enable row level security;

-- Helfer -----------------------------------------------------------------------------------------
create function private.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.accepted_at is not null
      and ((f.sender = (select auth.uid()) and f.receiver = other) or (f.receiver = (select auth.uid()) and f.sender = other)));
$$;
create function private.is_linked(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where (f.sender = (select auth.uid()) and f.receiver = other) or (f.receiver = (select auth.uid()) and f.sender = other));
$$;
create function private.shares_days(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_friend(other) and exists (select 1 from public.profiles p where p.id = other and p.share_days);
$$;
create function private.can_see_day(d uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.days x where x.id = d and (x.user_id = (select auth.uid()) or private.shares_days(x.user_id)));
$$;

-- Zählt Schreibvorgänge pro Tag. Bremst Skripte, die Codes raten oder den Speicher füllen.
create function private.spend(what text, most integer) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if (select auth.uid()) is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  insert into private.budget as b (user_id, what, used) values ((select auth.uid()), spend.what, 1)
  on conflict (user_id, what, day) do update set used = b.used + 1 returning b.used into n;
  if n > most then raise exception 'too_many' using errcode = 'P0001'; end if;
  if n = 1 then delete from private.budget x where x.day < current_date - 2; end if;
end $$;

create function private.new_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare abc constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; raw bytea; c text;
begin
  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex'); c := '';
    -- Bytes 6 und 8 enthalten feste Bits der UUID und bleiben außen vor.
    for i in 0..3 loop c := c || substr(abc, get_byte(raw, i) % 32 + 1, 1); end loop;
    for i in 10..13 loop c := c || substr(abc, get_byte(raw, i) % 32 + 1, 1); end loop;
    exit when not exists (select 1 from public.friend_codes f where f.code = c);
  end loop;
  return c;
end $$;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n text := btrim(regexp_replace(coalesce(new.raw_user_meta_data ->> 'name', ''), '[<>[:cntrl:]]', '', 'g'));
begin
  n := btrim(left(n, 24));
  if char_length(n) < 2 then n := 'Skifahrer'; end if;
  insert into public.profiles (id, name) values (new.id, n);
  insert into public.friend_codes (user_id, code) values (new.id, private.new_code());
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create function private.guard_days() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.days d where d.user_id = new.user_id) >= 1000 then
    raise exception 'too_many_days' using errcode = 'P0001';
  end if;
  perform private.spend('days', 400);
  return new;
end $$;
create trigger guard_days before insert or update on public.days for each row execute function private.guard_days();

create function private.guard_tracks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.spend('tracks', 300);
  if (select coalesce(sum(octet_length(t.points)), 0) from public.tracks t where t.user_id = new.user_id and t.day_id <> new.day_id) + octet_length(new.points) > 60000000 then
    raise exception 'storage_full' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger guard_tracks before insert or update on public.tracks for each row execute function private.guard_tracks();

create function private.guard_live() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.spend('live', 6000);
  new.updated_at := now();
  -- Spätestens nach 12 Stunden ist Schluss, egal was das Handy schickt.
  new.expires_at := least(new.expires_at, now() + interval '12 hours');
  -- Nur bestätigte Freunde
  new.viewers := array(select distinct v from unnest(new.viewers) v where private.is_friend(v));
  if cardinality(new.viewers) = 0 then raise exception 'no_viewers' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger guard_live before insert or update on public.live for each row execute function private.guard_live();

create function private.guard_small() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform private.spend(tg_table_name, 300); return new; end $$;
create trigger guard_kudos before insert on public.kudos for each row execute function private.guard_small();
create trigger guard_profiles before update on public.profiles for each row execute function private.guard_small();

-- Zugriffsregeln ---------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.friend_codes enable row level security;
alter table public.friendships enable row level security;
alter table public.days enable row level security;
alter table public.tracks enable row level security;
alter table public.kudos enable row level security;
alter table public.live enable row level security;

create policy "budget nur intern" on private.budget for all to authenticated using (false) with check (false);

create policy "eigenes Profil und Freunde lesen" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.is_linked(id));
create policy "eigenes Profil ändern" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "eigenen Code lesen" on public.friend_codes for select to authenticated using (user_id = (select auth.uid()));

create policy "eigene Freundschaften lesen" on public.friendships for select to authenticated
  using ((select auth.uid()) in (sender, receiver));

create policy "eigene und geteilte Tage lesen" on public.days for select to authenticated
  using (user_id = (select auth.uid()) or private.shares_days(user_id));
create policy "eigene Tage anlegen" on public.days for insert to authenticated with check (user_id = (select auth.uid()));
create policy "eigene Tage ändern" on public.days for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "eigene Tage löschen" on public.days for delete to authenticated using (user_id = (select auth.uid()));

create policy "eigene Spuren lesen" on public.tracks for select to authenticated using (user_id = (select auth.uid()));
create policy "eigene Spuren anlegen" on public.tracks for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.days d where d.id = day_id and d.user_id = (select auth.uid())));
create policy "eigene Spuren ändern" on public.tracks for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.days d where d.id = day_id and d.user_id = (select auth.uid())));

create policy "Kudos sichtbarer Tage lesen" on public.kudos for select to authenticated using (private.can_see_day(day_id));
create policy "Kudos geben" on public.kudos for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_see_day(day_id));
create policy "eigene Kudos zurücknehmen" on public.kudos for delete to authenticated using (user_id = (select auth.uid()));

create policy "Standort ausgewählter Freunde lesen" on public.live for select to authenticated
  using (user_id = (select auth.uid()) or ((select auth.uid()) = any (viewers) and expires_at > now() and private.is_friend(user_id)));
create policy "eigenen Standort teilen" on public.live for insert to authenticated with check (user_id = (select auth.uid()));
create policy "eigenen Standort ändern" on public.live for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "eigenen Standort löschen" on public.live for delete to authenticated using (user_id = (select auth.uid()));

revoke all on all tables in schema public from anon, authenticated;
revoke all on all tables in schema private from anon, authenticated;
grant select on public.profiles, public.friend_codes, public.friendships, public.days, public.tracks, public.kudos to authenticated;
grant update (name, color, share_days) on public.profiles to authenticated;
grant insert, delete on public.days to authenticated;
grant update (ended_at, area, runs, lifts, dist, down, top, skiing, riding, missing) on public.days to authenticated;
grant insert on public.tracks to authenticated;
grant update (points) on public.tracks to authenticated;
grant insert (day_id), delete on public.kudos to authenticated;
-- viewers bleibt für Freunde unsichtbar: Wer sonst noch zusieht, geht sie nichts an.
grant select (user_id, lng, lat, alt, activity, runs, down, updated_at, expires_at) on public.live to authenticated;
grant insert, update, delete on public.live to authenticated;

-- Aktionen ---------------------------------------------------------------------------------------
/* Anfrage per Code. Hat die andere Person schon angefragt, ist es sofort eine Freundschaft. */
create function public.add_friend(friend_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); other uuid; f public.friendships;
begin
  perform private.spend('add_friend', 40);
  select c.user_id into other from public.friend_codes c
    where c.code = upper(regexp_replace(left(coalesce(friend_code, ''), 40), '[^0-9A-Za-z]', '', 'g'));
  if other is null then return 'unknown'; end if;
  if other = me then return 'self'; end if;
  select * into f from public.friendships x where least(x.sender, x.receiver) = least(me, other) and greatest(x.sender, x.receiver) = greatest(me, other);
  if found then
    if f.accepted_at is not null then return 'already'; end if;
    if f.sender = me then return 'waiting'; end if;
    update public.friendships x set accepted_at = now() where x.sender = other and x.receiver = me;
    return 'friends';
  end if;
  if (select count(*) from public.friendships x where me in (x.sender, x.receiver)) >= 60 then return 'full'; end if;
  insert into public.friendships (sender, receiver) values (me, other);
  return 'sent';
end $$;

create function public.accept_friend(other uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.spend('accept_friend', 100);
  update public.friendships f set accepted_at = now() where f.sender = other and f.receiver = (select auth.uid()) and f.accepted_at is null;
  return found;
end $$;

/* Ablehnen, zurückziehen oder entfernen. Beendet auch die Standortfreigabe in beide Richtungen. */
create function public.remove_friend(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  perform private.spend('remove_friend', 100);
  delete from public.friendships f where (f.sender = me and f.receiver = other) or (f.sender = other and f.receiver = me);
  delete from public.live l where (l.user_id = me and l.viewers = array[other]) or (l.user_id = other and l.viewers = array[me]);
end $$;

/* Neuer Code, falls der alte in falsche Hände geraten ist. */
create function public.renew_code() returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  perform private.spend('renew_code', 10);
  c := private.new_code();
  update public.friend_codes f set code = c where f.user_id = (select auth.uid());
  return c;
end $$;

/* Löscht das Konto mit allen Daten. Nur kurz nach einer Anmeldung mit Passwort, nicht mit einem liegengelassenen Handy. */
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); signed_in bigint;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select max((a ->> 'timestamp')::bigint) into signed_in
    from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)) a where a ->> 'method' = 'password';
  if signed_in is null or signed_in < extract(epoch from now()) - 300 then raise exception 'login_again' using errcode = 'P0001'; end if;
  delete from private.budget b where b.user_id = me;
  delete from auth.users u where u.id = me;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.add_friend(text), public.accept_friend(uuid), public.remove_friend(uuid), public.renew_code(), public.delete_account() to authenticated;
-- Die Zugriffsregeln rufen diese vier im Namen des Nutzers auf. Über die Schnittstelle sind sie nicht erreichbar.
grant execute on function private.is_friend(uuid), private.is_linked(uuid), private.shares_days(uuid), private.can_see_day(uuid) to authenticated;
