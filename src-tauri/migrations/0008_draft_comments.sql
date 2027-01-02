-- Comments of a pending review on a host that has none of its own, such as Azure DevOps. They live
-- only on this machine until the review is submitted. A cache clear does not touch them.
CREATE TABLE draft_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  instance_id INTEGER NOT NULL REFERENCES instances (id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL,
  iid INTEGER NOT NULL,
  body TEXT NOT NULL,
  -- The place in the diff, as JSON. NULL for a comment on the request or a reply.
  position TEXT,
  -- The thread a reply answers.
  reply_to TEXT
);

CREATE INDEX draft_comments_request ON draft_comments (instance_id, project_id, iid);
