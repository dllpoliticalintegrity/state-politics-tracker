-- How the last nightly Texas copy went, for tx-copy-check.yml.
--
-- pg_cron keeps its run history in the cron schema, which the API does not
-- serve. This returns the newest run of tx-publish-to-cf-nightly only, and only
-- to the service role. Safe to run twice.
--
-- Applied to the tracker project (lohxdfrxnxuxjdvvyfjc).

create or replace function public.tx_publish_last_run()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce((
    select jsonb_build_object(
      'status', d.status,
      'started', d.start_time,
      'ended', d.end_time,
      'hours_ago', round((extract(epoch from now() - d.start_time) / 3600)::numeric, 1),
      'message', left(d.return_message, 500))
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where j.jobname = 'tx-publish-to-cf-nightly'
    order by d.runid desc
    limit 1
  ), jsonb_build_object('status', 'never ran'));
$$;

revoke all on function public.tx_publish_last_run() from public, anon, authenticated;
grant execute on function public.tx_publish_last_run() to service_role;
