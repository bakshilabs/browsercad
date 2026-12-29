-- Library models (GLB files), served by the Worker at /models/<name>.
CREATE TABLE assets (
  path TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  etag TEXT NOT NULL,
  body BLOB NOT NULL
);
