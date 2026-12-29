CREATE TABLE IF NOT EXISTS notification_inbox_users (
  user_id TEXT PRIMARY KEY,
  first_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_inbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 300),
  type TEXT NOT NULL CHECK (type IN ('announcement', 'mock_test', 'social_challenge')),
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  seen_at TEXT,
  UNIQUE (user_id, event_id),
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS notification_inbox_user_created
  ON notification_inbox(user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS notification_inbox_user_unread
  ON notification_inbox(user_id, seen_at, expires_at);
