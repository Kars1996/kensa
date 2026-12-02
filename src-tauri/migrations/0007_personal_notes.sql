-- Personal notes and todos. They live only on this machine and are never sent to a host. The cache
-- clear does not touch this table: it is the user's own writing, not data that loads again.
CREATE TABLE personal_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- 'request', 'issue', 'branch' or 'general'. A key names one place of that kind:
  -- request `instance:project:iid`, issue `instance:id`, branch `instance:path:branch`, general ''.
  scope_kind TEXT NOT NULL,
  scope_key TEXT NOT NULL DEFAULT '',
  -- A short name of the place as it was when the item was written, so a list can name it offline.
  scope_label TEXT NOT NULL DEFAULT '',
  -- The local repo a branch item was written in, so a list can open it. NULL for other places.
  repo_id INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('note', 'todo')),
  body TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  -- `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM` when the todo has a time.
  due TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  done_at INTEGER
);

CREATE INDEX personal_items_scope ON personal_items (scope_kind, scope_key);
CREATE INDEX personal_items_open ON personal_items (kind, done);
