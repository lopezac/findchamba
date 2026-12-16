INSERT INTO provider(id,code) VALUES (10,'hiringroom');

-- HiringRoom shares the Career pages checkbox. Keep disabled lists and run snapshots intact.
UPDATE profile SET preferences=json_insert(preferences,'$.sources[#]','hiringroom')
WHERE EXISTS (
  SELECT 1 FROM json_each(profile.preferences,'$.sources')
  WHERE value IN ('greenhouse','lever','ashby','workable')
)
AND NOT EXISTS (
  SELECT 1 FROM json_each(profile.preferences,'$.sources') WHERE value='hiringroom'
);
