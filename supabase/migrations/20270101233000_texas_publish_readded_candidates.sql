-- publish_texas_to_cf(): survive a candidate who was deleted and re-added.
--
-- From 2026-12-03 to 2027-01-01 the nightly copy failed every day on
--   duplicate key value violates unique constraint "cf_candidates_slug_key"
--   Key (slug)=(bradley-horton-tx-hd96) already exists
-- so Texas stood still on the site. His tx_candidates row had been removed and
-- the roster step of tx-finance-sync.yml added it back under a new id. The
-- upsert below matches on id, so it tried to insert a second row with the slug
-- the old row still held; retired rows are only deleted at the very end.
--
-- Now, before the upsert, any Texas row holding a slug that tx_candidates gives
-- to a different id steps aside under a temporary slug. After the upsert:
--   * a row still in tx_candidates has its own new slug (two candidates may
--     trade slugs);
--   * a re-added candidate takes over what the console curated on the old row
--     (photo, bio, links, featured). Their money moves to the new id through
--     the existing upserts, and the old row goes in the clean-up at the end.
--
-- Patched in place like 20261019050000_texas_publish_keeps_admin_curation.sql;
-- guarded so re-running is a no-op.
--
-- Applied to the tracker project (lohxdfrxnxuxjdvvyfjc).

do $migration$
declare
  d text := pg_get_functiondef('public.publish_texas_to_cf()'::regprocedure);
  head text := 'insert into public.cf_candidates as k (';
  tail text := 'get diagnostics n_cand = row_count;';
  before_block text := $b$-- A re-added candidate has a new id but the same slug: move the old row aside.
  update public.cf_candidates k
     set slug = k.slug || '-retired-' || k.id
   where k.state = 'tx'
     and exists (select 1 from public.tx_candidates t where t.slug = k.slug and t.id <> k.id);

  $b$;
  after_block text := $b$

  -- The re-added candidate keeps what the console curated on the old row.
  update public.cf_candidates k set
    title = coalesce(o.title, k.title),
    bio = coalesce(o.bio, k.bio),
    photo_url = coalesce(o.photo_url, k.photo_url),
    photo_url_large = coalesce(o.photo_url_large, k.photo_url_large),
    photo_url_medium = coalesce(o.photo_url_medium, k.photo_url_medium),
    photo_url_thumb = coalesce(o.photo_url_thumb, k.photo_url_thumb),
    website = coalesce(o.website, k.website),
    twitter_user = coalesce(o.twitter_user, k.twitter_user),
    instagram_user = coalesce(o.instagram_user, k.instagram_user),
    facebook_user = coalesce(o.facebook_user, k.facebook_user),
    youtube_user = coalesce(o.youtube_user, k.youtube_user),
    featured = o.featured
  from public.cf_candidates o
  where k.state = 'tx' and o.state = 'tx'
    and o.slug = k.slug || '-retired-' || o.id
    and not exists (select 1 from public.tx_candidates t where t.id = o.id);$b$;
begin
  if position('-retired-' in d) > 0 then
    return;  -- already patched
  end if;
  if (length(d) - length(replace(d, head, ''))) / length(head) <> 1
     or (length(d) - length(replace(d, tail, ''))) / length(tail) <> 1 then
    raise exception 'publish_texas_to_cf: candidate upsert block not found';
  end if;
  d := replace(d, head, before_block || head);
  d := replace(d, tail, tail || after_block);
  execute d;
end
$migration$;
