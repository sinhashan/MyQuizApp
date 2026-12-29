CREATE TABLE IF NOT EXISTS anonymous_device_sessions (
  device_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
