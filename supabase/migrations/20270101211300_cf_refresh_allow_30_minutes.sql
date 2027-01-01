-- Let refresh_cf_finance_views() run for 30 minutes instead of 10.
--
-- The rebuild of the cf_* page totals took 10 to 17 minutes on most nights in
-- late December 2026. The nightly cron jobs already set 30 minutes for
-- themselves, but the finance-sync workflow calls the function through the
-- API, where the function's own limit applies: the rebuild was cancelled at 10
-- minutes and rolled back, so imports run by day never reached the pages.
--
-- Applied 2027-01-01, with approval. Safe to run twice.

alter function public.refresh_cf_finance_views() set statement_timeout to '30min';
