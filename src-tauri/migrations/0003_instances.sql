CREATE TABLE instances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  base_url TEXT NOT NULL UNIQUE,
  version TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  ca_path TEXT,
  poll_focused_secs INTEGER NOT NULL DEFAULT 60,
  poll_background_secs INTEGER NOT NULL DEFAULT 300,
  -- The token lives in the OS keychain. This is only the name of its entry.
  keychain_ref TEXT NOT NULL
);
