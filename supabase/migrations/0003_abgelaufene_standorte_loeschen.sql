-- Abgelaufene Standorte sind schon unsichtbar. Hier werden sie alle 10 Minuten auch wirklich gelöscht.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('alpnivo-standorte', '*/10 * * * *', $$delete from public.live where expires_at < now()$$);
select cron.schedule('alpnivo-zaehler', '17 3 * * *', $$delete from private.budget where day < current_date - 2$$);
select cron.schedule('alpnivo-protokoll', '27 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);
