-- Version 4 saved an empty string even when the user had never edited the list.
-- Only a missing list gets the defaults. An empty list saved from now on stays empty.
UPDATE profile SET preferences=json_remove(preferences,'$.careerPages')
WHERE json_extract(preferences,'$.careerPages')='';
