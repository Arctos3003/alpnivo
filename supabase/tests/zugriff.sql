-- Prüft die Zugriffsregeln mit drei erfundenen Personen: Anna und Ben sind befreundet, Cem ist fremd.
-- Bricht am Ende absichtlich ab, damit nichts in der Datenbank bleibt. Die Meldung ist das Ergebnis.
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  d uuid; n int; t text; code_a text; code_b text; log text := ''; bad int := 0;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (a, 'a@test.invalid', '{"name":"Anna"}'), (b, 'b@test.invalid', '{"name":"<b>Ben</b>"}'), (c, 'c@test.invalid', '{"name":"C"}');
  select code into code_a from public.friend_codes where user_id = a;
  select code into code_b from public.friend_codes where user_id = b;
  select string_agg(name, ',' order by name) into t from public.profiles where id in (a, b, c);
  log := log || format(E'\nNamen bereinigt: %s', t);

  -- Anna
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.days (started_at, ended_at, area, runs, lifts, dist, down, top, skiing, riding, missing)
    values (now() - interval '5 hours', now(), 'Testberg', 12, 12, 24000, 5200, 19.4, 5000, 6000, 0) returning id into d;
  insert into public.tracks (day_id, points) values (d, '1766570000,1231000,4741000,1700,;3,1,1,1699,');
  begin insert into public.days (user_id, started_at, ended_at, runs, lifts, dist, down, top, skiing, riding, missing) values (b, now(), now(), 1, 1, 1, 1, 1, 1, 1, 0); bad := bad + 1; log := log || E'\nFEHLER: Anna schreibt für Ben';
  exception when others then log := log || E'\nok: für andere schreiben (' || sqlstate || ')'; end;
  begin insert into public.days (started_at, ended_at, runs, lifts, dist, down, top, skiing, riding, missing) values (now(), now(), 1, 1, 1, 1, 400, 1, 1, 0); bad := bad + 1; log := log || E'\nFEHLER: 1440 km/h erlaubt';
  exception when others then log := log || E'\nok: unmögliches Tempo (' || sqlstate || ')'; end;
  begin update public.profiles set name = '<img src=x>' where id = a; bad := bad + 1; log := log || E'\nFEHLER: HTML im Namen';
  exception when others then log := log || E'\nok: HTML im Namen (' || sqlstate || ')'; end;
  begin insert into public.friendships (sender, receiver, accepted_at) values (a, c, now()); bad := bad + 1; log := log || E'\nFEHLER: Freundschaft erzwungen';
  exception when others then log := log || E'\nok: Freundschaft erzwingen (' || sqlstate || ')'; end;
  begin insert into public.live (viewers, lng, lat, expires_at) values (array[b], 12.3, 47.4, now() + interval '1 hour'); bad := bad + 1; log := log || E'\nFEHLER: Standort an Fremde';
  exception when others then log := log || E'\nok: Standort an Nicht-Freund (' || sqlerrm || ')'; end;
  select count(*) into n from public.friend_codes; if n <> 1 then bad := bad + 1; end if; log := log || format(E'\nCodes sichtbar für Anna: %s (soll 1)', n);

  -- Ben, noch fremd
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select (select count(*) from public.days) + (select count(*) from public.tracks) + (select count(*) from public.profiles where id <> b) into n;
  if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nBen sieht vor der Freundschaft: %s (soll 0)', n);
  t := public.add_friend(lower(substr(code_a, 1, 4)) || '-' || substr(code_a, 5)); if t <> 'sent' then bad := bad + 1; end if; log := log || E'\nAnfrage: ' || t;
  t := public.add_friend('ZZZZZZZZ') || '/' || public.add_friend(code_b); if t <> 'unknown/self' then bad := bad + 1; end if; log := log || E'\nfalscher und eigener Code: ' || t;
  if public.accept_friend(a) then bad := bad + 1; log := log || E'\nFEHLER: eigene Anfrage selbst bestätigt'; end if;
  select count(*) into n from public.days; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nTage bei offener Anfrage: %s (soll 0)', n);

  -- Anna bestätigt und teilt den Standort nur mit Ben
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if not public.accept_friend(b) then bad := bad + 1; log := log || E'\nFEHLER: bestätigen'; end if;
  insert into public.live (viewers, lng, lat, expires_at, runs) values (array[b, c], 12.3, 47.4, now() + interval '90 days', 3);

  -- Ben sieht jetzt Zahlen und Standort, aber keine Spur
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.days where user_id = a; if n <> 1 then bad := bad + 1; end if; log := log || format(E'\nBen sieht Annas Tage: %s (soll 1)', n);
  select count(*) into n from public.tracks; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nBen sieht Annas GPS-Spuren: %s (soll 0)', n);
  select count(*) into n from public.live where expires_at <= now() + interval '12 hours'; if n <> 1 then bad := bad + 1; end if; log := log || format(E'\nBen sieht den Standort, höchstens 12 h gültig: %s (soll 1)', n);
  begin execute 'select viewers from public.live' into t; bad := bad + 1; log := log || E'\nFEHLER: Ben sieht, wer sonst noch zuschaut';
  exception when others then log := log || E'\nok: Liste der Zuschauer (' || sqlstate || ')'; end;
  insert into public.kudos (day_id) values (d);
  update public.days set runs = 99 where id = d; get diagnostics n = row_count; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nBen ändert Annas Tag: %s Zeilen (soll 0)', n);
  delete from public.days where id = d; get diagnostics n = row_count; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nBen löscht Annas Tag: %s Zeilen (soll 0)', n);
  update public.profiles set name = 'Hacker' where id = a; get diagnostics n = row_count; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nBen ändert Annas Profil: %s Zeilen (soll 0)', n);
  begin perform public.delete_account(); bad := bad + 1; log := log || E'\nFEHLER: Konto ohne frische Anmeldung gelöscht';
  exception when others then log := log || E'\nok: Konto löschen ohne frische Anmeldung (' || sqlerrm || ')'; end;
  begin perform private.new_code(); bad := bad + 1; log := log || E'\nFEHLER: interne Funktion erreichbar';
  exception when others then log := log || E'\nok: interne Funktion (' || sqlstate || ')'; end;

  -- Lieblingsgebiete sind ganz privat, auch für Freunde
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.prefs (user_id, favourites, start_area, hidden) values (a, '{a:way/1,a:way/2}', 'a:way/1', '{Landeck}');
  insert into public.prefs (user_id, favourites, start_area, hidden) values (a, '{a:way/3}', null, '{}') on conflict (user_id) do update set favourites = excluded.favourites, start_area = excluded.start_area, hidden = excluded.hidden, updated_at = excluded.updated_at, user_id = excluded.user_id;
  select count(*) into n from public.prefs where favourites = '{a:way/3}'; if n <> 1 then bad := bad + 1; end if; log := log || format(E'\nAnna speichert ihre Gebiete zweimal: %s (soll 1)', n);
  begin update public.prefs set favourites = array(select 'a:way/' || g from generate_series(1, 400) g); bad := bad + 1; log := log || E'\nFEHLER: beliebig viele Favoriten';
  exception when check_violation then log := log || E'\nok: zu viele Favoriten abgelehnt'; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.prefs; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nBen sieht Annas Gebiete: %s (soll 0)', n);
  update public.prefs set hidden = '{}' where user_id = a; get diagnostics n = row_count; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nBen ändert Annas Gebiete: %s Zeilen (soll 0)', n);
  begin insert into public.prefs (user_id) values (a); bad := bad + 1; log := log || E'\nFEHLER: Ben legt Gebiete für Anna an';
  exception when others then log := log || E'\nok: Gebiete für andere anlegen (' || sqlstate || ')'; end;

  -- Cem ist fremd
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select (select count(*) from public.days) + (select count(*) from public.tracks) + (select count(*) from public.live) + (select count(*) from public.kudos) + (select count(*) from public.friendships) + (select count(*) from public.profiles where id <> c) into n;
  if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nCem sieht insgesamt: %s (soll 0)', n);
  begin insert into public.kudos (day_id) values (d); bad := bad + 1; log := log || E'\nFEHLER: Fremde geben Kudos';
  exception when others then log := log || E'\nok: Kudos von Fremden (' || sqlstate || ')'; end;
  begin for i in 1..45 loop perform public.add_friend('ZZZZZZZZ'); end loop; bad := bad + 1; log := log || E'\nFEHLER: Codes raten nicht gebremst';
  exception when others then log := log || E'\nok: Codes raten gebremst (' || sqlerrm || ')'; end;

  -- Anna schaltet das Teilen der Tage aus und entfernt Ben
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.kudos where day_id = d; if n <> 1 then bad := bad + 1; end if;
  update public.profiles set share_days = false where id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.days where user_id = a; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nTage nach „nicht teilen“: %s (soll 0)', n);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.remove_friend(b);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.live; if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nStandort nach dem Entfernen: %s (soll 0)', n);

  -- Anna löscht ihr Konto direkt nach der Anmeldung
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
  perform public.delete_account();
  -- Ohne Anmeldung
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  foreach t in array array['profiles', 'friend_codes', 'friendships', 'days', 'tracks', 'kudos', 'live', 'prefs'] loop
    begin execute format('select count(*) from public.%I', t) into n; bad := bad + 1; log := log || E'\nFEHLER: ohne Anmeldung lesbar: ' || t;
    exception when insufficient_privilege then null; end;
  end loop;
  begin perform public.add_friend('X'); bad := bad + 1; log := log || E'\nFEHLER: Funktion ohne Anmeldung'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  select (select count(*) from public.profiles where id = a) + (select count(*) from public.days where user_id = a) + (select count(*) from public.tracks where user_id = a) + (select count(*) from public.prefs where user_id = a) + (select count(*) from auth.users where id = a) into n;
  if n <> 0 then bad := bad + 1; end if; log := log || format(E'\nReste nach Kontolöschung: %s (soll 0)', n);
  raise exception E'% Fehler%', bad, log;
end $$;
