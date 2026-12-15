-- A deferred reference prevents committing an attempt without its first event.
CREATE TABLE application (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES job,
  first_key TEXT NOT NULL UNIQUE,
  follow_up_on TEXT CHECK(follow_up_on IS NULL OR
    (length(follow_up_on)=10 AND date(follow_up_on,'+0 days') IS follow_up_on)),
  notes TEXT NOT NULL DEFAULT '',
  FOREIGN KEY(id,first_key) REFERENCES application_event(application_id,action_key)
    DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TABLE application_event (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES application,
  action_key TEXT NOT NULL UNIQUE CHECK(length(trim(action_key))>0),
  occurred_on TEXT NOT NULL CHECK(length(occurred_on)=10 AND date(occurred_on,'+0 days') IS occurred_on),
  status TEXT NOT NULL CHECK(status IN ('Pending','Applied','Interview','Rejected','Offer','Withdrawn')),
  origin TEXT NOT NULL CHECK(origin IN ('web','agent')),
  undone_at TEXT,
  undone_by TEXT CHECK(undone_by IN ('web','agent')),
  CHECK ((undone_at IS NULL)=(undone_by IS NULL)),
  UNIQUE(application_id,action_key)
) STRICT;
CREATE INDEX event_history ON application_event(application_id,id);
CREATE VIEW application_state AS
  SELECT a.*, e.id AS latest_id, e.status, e.occurred_on,
    (SELECT occurred_on FROM application_event
      WHERE application_id=a.id AND status='Applied' AND undone_at IS NULL) AS applied_on
  FROM application a LEFT JOIN application_event e ON e.id=(
    SELECT max(id) FROM application_event WHERE application_id=a.id AND undone_at IS NULL
  );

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
      (status IS NULL AND NEW.status IN ('Pending','Applied')) OR
      (status='Pending' AND NEW.status='Applied') OR
      (status='Applied' AND NEW.status IN ('Interview','Rejected','Offer','Withdrawn')) OR
      (status='Interview' AND NEW.status IN ('Rejected','Offer','Withdrawn'))
    ));
END;
CREATE TRIGGER append_event AFTER INSERT ON application_event
WHEN NEW.id<>(SELECT max(id) FROM application_event WHERE application_id=NEW.application_id)
BEGIN SELECT RAISE(ABORT,'Append events in order'); END;
CREATE TRIGGER undo_latest BEFORE UPDATE ON application_event
WHEN OLD.undone_at IS NOT NULL OR NEW.undone_at IS NULL OR datetime(NEW.undone_at) IS NULL
  OR NEW.id<>OLD.id OR NEW.application_id<>OLD.application_id OR NEW.action_key<>OLD.action_key
  OR NEW.origin<>OLD.origin OR NEW.status<>OLD.status OR NEW.occurred_on<>OLD.occurred_on
  OR OLD.id IS NOT (SELECT latest_id FROM application_state WHERE id=OLD.application_id)
BEGIN SELECT RAISE(ABORT,'Undo only the latest active event'); END;
CREATE TRIGGER preserve_event BEFORE DELETE ON application_event
BEGIN SELECT RAISE(ABORT,'Keep application history'); END;
CREATE TRIGGER preserve_attempt BEFORE UPDATE OF id,job_id,first_key ON application
BEGIN SELECT RAISE(ABORT,'Cannot move application history'); END;
