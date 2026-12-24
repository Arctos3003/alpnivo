-- Lieblingsgebiete, Startgebiet und ausgeblendete Bezirke. Nur für die Person selbst, auch Freunde sehen sie nicht.
create table public.prefs (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  favourites text[] not null default '{}' check (cardinality(favourites) <= 320 and octet_length(favourites::text) <= 12000),
  start_area text check (char_length(start_area) <= 40),
  hidden text[] not null default '{}' check (cardinality(hidden) <= 120 and octet_length(hidden::text) <= 6000),
  updated_at timestamptz not null default now()
);
alter table public.prefs enable row level security;
create policy "eigene Gebiete lesen" on public.prefs for select to authenticated using (user_id = (select auth.uid()));
create policy "eigene Gebiete anlegen" on public.prefs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "eigene Gebiete ändern" on public.prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.prefs from public, anon, authenticated;
grant select, insert on public.prefs to authenticated;
grant update (user_id, favourites, start_area, hidden, updated_at) on public.prefs to authenticated;
