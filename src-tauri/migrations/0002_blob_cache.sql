-- Immutable git data: commit patches and file versions at a commit. Safe to keep until the size cap.
CREATE TABLE blob_cache (
  repo_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (repo_id, key)
);

CREATE INDEX blob_cache_created_at ON blob_cache (created_at);
