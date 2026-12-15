CREATE TABLE profile (
  id INTEGER PRIMARY KEY CHECK (id=1),
  country TEXT NOT NULL CHECK (length(trim(country))>0),
  background TEXT NOT NULL CHECK(json_valid(background)),
  preferences TEXT NOT NULL CHECK(json_valid(preferences))
) STRICT;

CREATE TABLE provider (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  retry_after INTEGER NOT NULL DEFAULT 0,
  next_request INTEGER NOT NULL DEFAULT 0
) STRICT;
INSERT INTO provider(id,code) VALUES (1,'himalayas'),(2,'getonboard'),(3,'jobicy');

CREATE TABLE page_cache (
  provider_id INTEGER NOT NULL REFERENCES provider,
  query TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  page TEXT NOT NULL CHECK(json_valid(page)),
  PRIMARY KEY(provider_id, query)
) STRICT;

CREATE TABLE saved_search (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(trim(name))>0),
  criteria TEXT NOT NULL CHECK(json_valid(criteria))
) STRICT;
CREATE TABLE search_source (
  search_id INTEGER NOT NULL REFERENCES saved_search,
  provider_id INTEGER NOT NULL REFERENCES provider,
  PRIMARY KEY (search_id,provider_id)
) STRICT;

CREATE TABLE search_run (
  id INTEGER PRIMARY KEY,
  batch TEXT NOT NULL,
  profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES profile,
  search_id INTEGER REFERENCES saved_search,
  input_snapshot TEXT NOT NULL CHECK(json_valid(input_snapshot)),
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  outcome TEXT NOT NULL DEFAULT 'running' CHECK(outcome IN ('running','completed','partial','failed','cancelled')),
  CHECK ((outcome='running')=(finished_at IS NULL) AND (finished_at IS NULL OR finished_at>=started_at))
) STRICT;
CREATE TABLE run_source (
  run_id INTEGER NOT NULL REFERENCES search_run,
  provider_id INTEGER NOT NULL REFERENCES provider,
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','completed','failed','cancelled')),
  scanned INTEGER NOT NULL DEFAULT 0 CHECK (scanned>=0),
  error TEXT,
  retry_after INTEGER,
  PRIMARY KEY(run_id,provider_id)
) STRICT;

CREATE TABLE job (
  id INTEGER PRIMARY KEY,
  vacancy_key TEXT UNIQUE,
  title TEXT, employer TEXT, manual_url TEXT,
  discovered_at INTEGER, viewed_at INTEGER,
  saved INTEGER NOT NULL DEFAULT 0 CHECK(saved IN (0,1)),
  dismissed INTEGER NOT NULL DEFAULT 0 CHECK(dismissed IN (0,1)),
  notes TEXT NOT NULL DEFAULT '',
  CHECK ((title IS NULL AND employer IS NULL AND manual_url IS NULL) OR
    (title IS NOT NULL AND employer IS NOT NULL AND length(trim(title))>0 AND length(trim(employer))>0 AND discovered_at IS NOT NULL))
) STRICT;

CREATE TABLE listing (
  id INTEGER PRIMARY KEY,
  provider_id INTEGER NOT NULL REFERENCES provider,
  job_id INTEGER NOT NULL REFERENCES job,
  source_key TEXT NOT NULL,
  original_url TEXT,
  facts TEXT CHECK(json_valid(facts)),
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  availability TEXT NOT NULL CHECK(availability IN ('active','expired')),
  UNIQUE(provider_id,source_key),
  UNIQUE(id,job_id,provider_id)
) STRICT;
CREATE INDEX listing_expiry ON listing(expires_at) WHERE availability='active';
CREATE TRIGGER stable_listing BEFORE UPDATE OF job_id,source_key,provider_id ON listing
BEGIN SELECT RAISE(ABORT,'Listing identity cannot change'); END;

CREATE TABLE result (
  run_id INTEGER NOT NULL REFERENCES search_run,
  job_id INTEGER NOT NULL REFERENCES job,
  was_new INTEGER NOT NULL CHECK(was_new IN (0,1)),
  PRIMARY KEY (run_id,job_id)
) STRICT;
CREATE UNIQUE INDEX first_discovery ON result(job_id) WHERE was_new=1;
CREATE TRIGGER active_run BEFORE INSERT ON result WHEN
 (SELECT outcome FROM search_run WHERE id=NEW.run_id)<>'running'
BEGIN SELECT RAISE(ABORT,'Run finished'); END;

CREATE TABLE result_listing (
  run_id INTEGER NOT NULL,
  job_id INTEGER NOT NULL,
  listing_id INTEGER NOT NULL,
  provider_id INTEGER NOT NULL,
  evidence TEXT CHECK(json_valid(evidence)),
  evidence_until INTEGER NOT NULL,
  PRIMARY KEY(run_id,job_id,listing_id),
  FOREIGN KEY(run_id,job_id) REFERENCES result,
  FOREIGN KEY(listing_id,job_id,provider_id) REFERENCES listing(id,job_id,provider_id),
  FOREIGN KEY(run_id,provider_id) REFERENCES run_source
) STRICT;
CREATE INDEX evidence_expiry ON result_listing(evidence_until) WHERE evidence IS NOT NULL;
CREATE INDEX supporting_listing ON result_listing(listing_id);
CREATE TRIGGER active_source BEFORE INSERT ON result_listing WHEN
 (SELECT status FROM run_source WHERE run_id=NEW.run_id AND provider_id=NEW.provider_id)<>'running'
BEGIN SELECT RAISE(ABORT,'Source finished'); END;
