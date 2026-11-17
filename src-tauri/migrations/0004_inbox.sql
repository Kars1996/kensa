ALTER TABLE instances ADD COLUMN user_id INTEGER;

-- The last merge requests seen for the inbox. The UI reads these first, then refreshes.
CREATE TABLE merge_requests (
  instance_id INTEGER NOT NULL REFERENCES instances (id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL,
  iid INTEGER NOT NULL,
  row_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (instance_id, project_id, iid)
);
