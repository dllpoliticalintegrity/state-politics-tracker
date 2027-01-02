-- State trackers' project (lohxdfrxnxuxjdvvyfjc), not the shared database.
--
-- The last run of each scheduled job here, so the admin console's Home can show
-- whether the nightly copies to the sites worked. The Texas copy failed every
-- night from 2026-12-03 to 2027-01-01 with nothing showing it.
--
-- Called only by data-diamine's spt-tracker-admin function, with the service
-- key. Read-only. Errors are cut to their first line. Safe to run twice.
-- Applied 2027-01-02, with approval.

create or replace function public.import_job_status()
returns table(name text, last_run timestamptz, last_status text, last_success timestamptz, message text)
language sql
stable
security definer
set search_path to ''
as $function$
  select j.jobname::text, l.start_time,
         case when l.status is null then null when l.status = 'failed' then 'failed' when l.status = 'succeeded' then 'ok' else 'running' end,
         (select max(d.end_time) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'succeeded'),
         case when l.status = 'failed' then left(split_part(l.return_message, E'\n', 1), 200) end
  from cron.job j
  left join lateral (
    select d.status, d.start_time, d.return_message
    from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1
  ) l on true
  where j.active;
$function$;

revoke all on function public.import_job_status() from public, anon, authenticated;
grant execute on function public.import_job_status() to service_role;
