-- „what“ hieß sowohl der Parameter als auch die Spalte, dadurch schlug jeder Schreibvorgang fehl.
create or replace function private.spend(what text, most integer) returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare n integer;
begin
  if (select auth.uid()) is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  insert into private.budget as b (user_id, what, used) values ((select auth.uid()), spend.what, 1)
  on conflict (user_id, what, day) do update set used = b.used + 1 returning b.used into n;
  if n > spend.most then raise exception 'too_many' using errcode = 'P0001'; end if;
  if n = 1 then delete from private.budget x where x.day < current_date - 2; end if;
end $$;
