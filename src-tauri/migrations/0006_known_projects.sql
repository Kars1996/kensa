-- Every repository a request was ever listed from, so a past request can open without being in the
-- inbox. The inbox table is replaced on each sync, so it cannot hold these.
CREATE TABLE known_projects (
  instance_id INTEGER NOT NULL REFERENCES instances (id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL,
  project_path TEXT NOT NULL,
  PRIMARY KEY (instance_id, project_id)
);
