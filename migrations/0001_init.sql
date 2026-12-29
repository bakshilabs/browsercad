-- Projects belong to the signed-in person (their Access email). Deleting keeps a
-- tombstone so other devices learn about it and the data stays recoverable.
CREATE TABLE projects (
  owner      TEXT NOT NULL,
  id         TEXT NOT NULL,
  name       TEXT NOT NULL,
  data       TEXT NOT NULL,
  revision   INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (owner, id)
);

-- Server-side version history, independent of any one device.
CREATE TABLE versions (
  vid        INTEGER PRIMARY KEY AUTOINCREMENT,
  owner      TEXT NOT NULL,
  project_id TEXT NOT NULL,
  at         INTEGER NOT NULL,
  revision   INTEGER NOT NULL,
  data       TEXT NOT NULL
);
CREATE INDEX versions_by_project ON versions (owner, project_id, at DESC);
