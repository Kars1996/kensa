-- The id a host uses for the user when it is not a number. Azure DevOps uses a GUID.
ALTER TABLE instances ADD COLUMN remote_id TEXT NOT NULL DEFAULT '';
