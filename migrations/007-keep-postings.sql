-- Listing links, facts and match explanations no longer expire. Only the request cache does.
DROP INDEX listing_expiry;
ALTER TABLE listing DROP COLUMN expires_at;
ALTER TABLE listing DROP COLUMN availability;
DROP INDEX evidence_expiry;
ALTER TABLE result_listing DROP COLUMN evidence_until;

-- Every scanned posting is kept once per source, with its latest details.
-- Blocked employers are never recorded.
CREATE TABLE posting (
  id INTEGER PRIMARY KEY,
  provider_id INTEGER NOT NULL REFERENCES provider,
  source_key TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  employer TEXT NOT NULL,
  details TEXT NOT NULL CHECK(json_valid(details)),
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL CHECK(last_seen_at>=first_seen_at),
  UNIQUE(provider_id,source_key)
) STRICT;

-- The outcome of each search for each posting it scanned: matched, or the first filter that failed.
CREATE TABLE observation (
  run_id INTEGER NOT NULL REFERENCES search_run,
  posting_id INTEGER NOT NULL REFERENCES posting,
  outcome TEXT NOT NULL CHECK(outcome IN ('matched','closed','role','excluded','location',
    'arrangement','seniority','age','experience','technology')),
  detail TEXT,
  PRIMARY KEY(run_id,posting_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX posting_runs ON observation(posting_id);
