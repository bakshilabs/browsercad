-- Models a person imports themselves: one row describing each, and its file in chunks with two pictures.
CREATE TABLE IF NOT EXISTS user_models (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  w REAL NOT NULL, d REAL NOT NULL, h REAL NOT NULL,
  chunks INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner, id)
);
CREATE TABLE IF NOT EXISTS user_model_parts (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL,
  body BLOB NOT NULL,
  PRIMARY KEY (owner, id, kind, seq)
);
