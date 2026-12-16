-- Remotive and Remote OK feeds and career pages on Greenhouse, Lever, Ashby and Workable.
-- Each id is the code's position in `codes` in lib/model.ts plus one.
INSERT INTO provider(id,code) VALUES
  (4,'remotive'),(5,'remoteok'),(6,'greenhouse'),(7,'lever'),(8,'ashby'),(9,'workable');

-- New sources start selected in the saved search filters. Run history keeps its inputs.
UPDATE profile SET preferences=json_set(preferences,'$.sources',json((
  SELECT json_group_array(code) FROM (
    SELECT value AS code FROM json_each(profile.preferences,'$.sources')
    UNION SELECT code FROM provider WHERE id>=4)
)))
WHERE json_type(preferences,'$.sources')='array';
