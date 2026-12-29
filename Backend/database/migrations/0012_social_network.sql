CREATE TABLE IF NOT EXISTS social_profiles (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE
    CHECK (length(username) BETWEEN 3 AND 24),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 60),
  interests TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(interests) AND length(interests) <= 128),
  social_platform TEXT CHECK (
    social_platform IS NULL OR social_platform IN ('Instagram','Telegram','WhatsApp','Snapchat')
  ),
  social_handle TEXT CHECK (social_handle IS NULL OR length(social_handle) BETWEEN 1 AND 100),
  share_social_profile INTEGER NOT NULL DEFAULT 0 CHECK (share_social_profile IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (social_platform IS NULL AND social_handle IS NULL) OR
    (social_platform IS NOT NULL AND social_handle IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS friend_requests (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined','cancelled')),
  day_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS friend_requests_sender_idx
  ON friend_requests(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS friend_requests_recipient_idx
  ON friend_requests(recipient_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS friend_requests_one_pending_pair
  ON friend_requests(min(sender_id, recipient_id), max(sender_id, recipient_id))
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS friendships (
  user_a TEXT NOT NULL,
  user_b TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX IF NOT EXISTS friendships_user_b_idx ON friendships(user_b, user_a);

CREATE TABLE IF NOT EXISTS social_challenges (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  source_json TEXT NOT NULL CHECK (json_valid(source_json)),
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined','cancelled','completed','expired')),
  sender_answer TEXT,
  recipient_answer TEXT,
  sender_correct INTEGER CHECK (sender_correct IS NULL OR sender_correct IN (0,1)),
  recipient_correct INTEGER CHECK (recipient_correct IS NULL OR recipient_correct IN (0,1)),
  winner_id TEXT,
  accepted_at TEXT,
  deadline_at TEXT,
  sender_submitted_at TEXT,
  recipient_submitted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS social_challenges_sender_idx
  ON social_challenges(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS social_challenges_recipient_idx
  ON social_challenges(recipient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS social_score_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points > 0),
  event_type TEXT NOT NULL CHECK (event_type IN ('practice_correct','challenge_complete','challenge_win')),
  day_key TEXT NOT NULL,
  week_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, event_type, reference_id)
);
CREATE INDEX IF NOT EXISTS social_scores_day_idx ON social_score_events(day_key, user_id);
CREATE INDEX IF NOT EXISTS social_scores_week_idx ON social_score_events(week_key, user_id);
CREATE INDEX IF NOT EXISTS social_scores_month_idx ON social_score_events(month_key, user_id);
