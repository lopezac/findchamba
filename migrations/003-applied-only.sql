-- Notes are no longer part of FindChamba.
ALTER TABLE job DROP COLUMN notes;
ALTER TABLE application DROP COLUMN notes;

-- New attempts start as Applied. Earlier Pending attempts can still move to Applied.
DROP TRIGGER validate_event;
CREATE TRIGGER validate_event BEFORE INSERT ON application_event
BEGIN
  SELECT RAISE(IGNORE) WHERE EXISTS (
    SELECT 1 FROM application_event WHERE action_key=NEW.action_key
      AND application_id=NEW.application_id AND occurred_on=NEW.occurred_on
      AND status=NEW.status AND origin=NEW.origin);
  SELECT RAISE(ABORT,'Cannot insert corrected or duplicate events')
    WHERE NEW.undone_at IS NOT NULL OR EXISTS (
      SELECT 1 FROM application_event WHERE action_key=NEW.action_key OR id=NEW.id);
  SELECT RAISE(ABORT,'Date precedes the latest application event')
    FROM application_state WHERE id=NEW.application_id AND occurred_on>NEW.occurred_on;
  SELECT RAISE(ABORT,'Invalid application transition') WHERE NOT EXISTS (
    SELECT 1 FROM application_state WHERE id=NEW.application_id AND (
      (status IS NULL AND NEW.status='Applied') OR
      (status='Pending' AND NEW.status='Applied') OR
      (status='Applied' AND NEW.status IN ('Interview','Rejected','Offer','Withdrawn')) OR
      (status='Interview' AND NEW.status IN ('Rejected','Offer','Withdrawn'))
    ));
END;
