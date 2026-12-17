-- Only a fully imported file can be reused on the next manual refresh.
CREATE TABLE snapshot (
  provider TEXT PRIMARY KEY,
  checksum TEXT,
  generated INTEGER NOT NULL,
  rows INTEGER NOT NULL
) STRICT;
ALTER TABLE refresh ADD COLUMN activity TEXT;
ALTER TABLE listing ADD COLUMN fingerprint TEXT;
CREATE INDEX active_fingerprints ON listing(board, source_key, fingerprint) WHERE active=1;

-- Keep the fields needed for filtering separate from large descriptions.
CREATE TABLE search_listing (
  job_id INTEGER NOT NULL,
  board TEXT NOT NULL,
  source_key TEXT NOT NULL,
  seen INTEGER NOT NULL,
  expires INTEGER,
  posted INTEGER,
  roles TEXT NOT NULL,
  levels TEXT NOT NULL,
  skills TEXT NOT NULL,
  mode TEXT NOT NULL,
  geo TEXT NOT NULL,
  PRIMARY KEY(job_id,board,source_key)
) STRICT, WITHOUT ROWID;
CREATE VIEW searchable AS
  SELECT job_id,board,source_key,seen,expires,
    facts->>'posted', facts->>'roles', facts->>'levels', facts->>'skills',
    coalesce(facts->>'arrangement','Unknown'), json_remove(facts->'geo','$.evidence')
  FROM listing WHERE active=1;
INSERT INTO search_listing SELECT * FROM searchable;
CREATE TRIGGER index_listing AFTER INSERT ON listing WHEN NEW.active=1 BEGIN
  INSERT INTO search_listing SELECT * FROM searchable
    WHERE board=NEW.board AND source_key=NEW.source_key;
END;
CREATE TRIGGER reindex_listing AFTER UPDATE ON listing BEGIN
  DELETE FROM search_listing WHERE job_id=OLD.job_id AND board=OLD.board AND source_key=OLD.source_key;
  INSERT INTO search_listing SELECT * FROM searchable
    WHERE board=NEW.board AND source_key=NEW.source_key;
END;
