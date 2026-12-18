CREATE TABLE blacklist (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT ''
) STRICT, WITHOUT ROWID;
INSERT INTO blacklist(key,name) VALUES
  ('pasito','Pasito'),
  ('anyoneai','Anyone AI'),
  ('pavago','Pavago'),
  ('chelsealabs','Chelsea Labs'),
  ('bairesdev','BairesDev');

-- Keep the employer with the compact search fields, including on existing catalogs.
ALTER TABLE search_listing ADD COLUMN employer TEXT NOT NULL DEFAULT '';
DROP VIEW searchable;
CREATE VIEW searchable AS
  SELECT job_id,board,source_key,seen,expires,
    facts->>'posted', facts->>'roles', facts->>'levels', facts->>'skills',
    coalesce(facts->>'arrangement','Unknown'), json_remove(facts->'geo','$.evidence'),
    coalesce(facts->>'employer','')
  FROM listing WHERE active=1;
DELETE FROM search_listing;
INSERT INTO search_listing SELECT * FROM searchable;

-- Early v3 catalogs required a checksum, but interrupted imports need to clear it.
-- Preserve source metadata and recheck previously skipped employers on the next refresh.
CREATE TABLE snapshot_new (
  provider TEXT PRIMARY KEY,
  checksum TEXT,
  generated INTEGER NOT NULL,
  rows INTEGER NOT NULL
) STRICT;
INSERT INTO snapshot_new(provider,generated,rows)
  SELECT provider,generated,rows FROM snapshot;
DROP TABLE snapshot;
ALTER TABLE snapshot_new RENAME TO snapshot;
DELETE FROM page_cache WHERE provider='hiringroom';
