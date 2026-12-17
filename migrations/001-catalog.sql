-- FCJB distinguishes this catalog from earlier FindChamba databases.
PRAGMA application_id = 0x46434A42;
CREATE TABLE job (
  id INTEGER PRIMARY KEY,
  vacancy TEXT UNIQUE,
  discovered INTEGER NOT NULL,
  opened INTEGER NOT NULL DEFAULT 0 CHECK(opened IN (0,1)),
  dismissed INTEGER NOT NULL DEFAULT 0 CHECK(dismissed IN (0,1))
) STRICT;
CREATE TABLE refresh (
  id INTEGER PRIMARY KEY,
  started INTEGER NOT NULL,
  finished INTEGER,
  interrupted INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE UNIQUE INDEX one_refresh ON refresh((1)) WHERE finished IS NULL;
CREATE TABLE listing (
  board TEXT NOT NULL,
  source_key TEXT NOT NULL,
  job_id INTEGER NOT NULL REFERENCES job,
  url TEXT NOT NULL,
  facts TEXT NOT NULL CHECK(json_valid(facts)),
  description TEXT NOT NULL,
  seen INTEGER NOT NULL,
  expires INTEGER,
  refresh_id INTEGER NOT NULL REFERENCES refresh,
  active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(board,source_key)
) STRICT, WITHOUT ROWID;
CREATE INDEX job_listings ON listing(job_id);
CREATE TABLE board_status (
  board TEXT PRIMARY KEY,
  refresh_id INTEGER NOT NULL REFERENCES refresh,
  checked INTEGER,
  error TEXT,
  partial INTEGER NOT NULL
) STRICT;
CREATE TABLE provider (
  code TEXT PRIMARY KEY,
  next_request INTEGER NOT NULL DEFAULT 0,
  retry_after INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE page_cache (
  provider TEXT NOT NULL, url TEXT PRIMARY KEY, fetched INTEGER NOT NULL,
  expires INTEGER NOT NULL, page TEXT NOT NULL CHECK(json_valid(page))
) STRICT;
