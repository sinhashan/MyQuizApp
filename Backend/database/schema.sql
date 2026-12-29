CREATE TABLE IF NOT EXISTS PY_exam_test (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  client_attempt_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('jee','neet','bitsat','comedk','cbse')),
  source_type TEXT NOT NULL CHECK (source_type IN ('exam','cbse')),
  exam_id TEXT,
  content_mode TEXT,
  content_path TEXT NOT NULL,
  title TEXT NOT NULL,
  attempt_type TEXT NOT NULL CHECK (attempt_type = 'test'),
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  answered_count INTEGER NOT NULL CHECK (answered_count >= 0),
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL CHECK (wrong_count >= 0),
  unanswered_count INTEGER NOT NULL CHECK (unanswered_count >= 0),
  marked_count INTEGER NOT NULL CHECK (marked_count >= 0),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
  score REAL NOT NULL DEFAULT 0 CHECK (score >= 0),
  max_score REAL NOT NULL DEFAULT 0 CHECK (max_score >= score),
  responses TEXT NOT NULL CHECK (json_valid(responses)),
  response_object_key TEXT,
  response_expires_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, client_attempt_id)
);
CREATE INDEX IF NOT EXISTS PY_exam_test_owner_date ON PY_exam_test(user_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS PY_exam_test_owner_category_date ON PY_exam_test(user_id, category, created_at DESC, id);
CREATE INDEX IF NOT EXISTS PY_exam_test_response_expiry ON PY_exam_test(response_expires_at)
WHERE response_expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS practice_attempts (
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL,
client_attempt_id TEXT NOT NULL,
category TEXT NOT NULL CHECK (category IN ('jee','neet','bitsat','comedk','cbse')),
source_type TEXT NOT NULL CHECK (source_type IN ('exam','cbse')),
exam_id TEXT,
content_mode TEXT,
content_path TEXT NOT NULL,
title TEXT NOT NULL,
attempt_type TEXT NOT NULL CHECK (attempt_type = 'practice'),
question_count INTEGER NOT NULL CHECK (question_count > 0),
answered_count INTEGER NOT NULL CHECK (answered_count >= 0),
correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
wrong_count INTEGER NOT NULL CHECK (wrong_count >= 0),
unanswered_count INTEGER NOT NULL CHECK (unanswered_count >= 0),
marked_count INTEGER NOT NULL CHECK (marked_count >= 0),
duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
score REAL NOT NULL DEFAULT 0 CHECK (score >= 0),
max_score REAL NOT NULL DEFAULT 0 CHECK (max_score >= score),
responses TEXT NOT NULL CHECK (json_valid(responses)),
response_object_key TEXT,
response_expires_at TEXT,
created_at TEXT NOT NULL,
UNIQUE (user_id, client_attempt_id)
);
CREATE INDEX IF NOT EXISTS practice_attempts_owner_date ON practice_attempts(user_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS practice_attempts_owner_category_date ON practice_attempts(user_id, category, created_at DESC, id);
CREATE INDEX IF NOT EXISTS practice_attempts_response_expiry ON practice_attempts(response_expires_at)
WHERE response_expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS anonymous_device_sessions (
  device_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS published_series_tests (
  id TEXT PRIMARY KEY,
  exam TEXT NOT NULL CHECK (exam IN ('JEE','NEET','BITSAT','CBSE','AIIMS')),
  cadence TEXT NOT NULL CHECK (cadence IN ('DAILY','WEEKLY','MONTHLY')),
  seq INTEGER NOT NULL CHECK (seq >= 1),
  title TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  object_etag TEXT NOT NULL,
  object_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  discovered_at TEXT NOT NULL,
  UNIQUE (exam, cadence, seq)
);
CREATE INDEX IF NOT EXISTS published_series_tests_order ON published_series_tests(exam, cadence, seq);

CREATE TABLE IF NOT EXISTS series_attempts (
  test_id TEXT NOT NULL REFERENCES published_series_tests(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  started_at TEXT NOT NULL,
  deadline_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  score REAL CHECK (score IS NULL OR score >= 0),
  max_score REAL CHECK (max_score IS NULL OR max_score >= score),
  correct_count INTEGER CHECK (correct_count IS NULL OR correct_count >= 0),
  wrong_count INTEGER CHECK (wrong_count IS NULL OR wrong_count >= 0),
  unanswered_count INTEGER CHECK (unanswered_count IS NULL OR unanswered_count >= 0),
  time_spent_seconds INTEGER NOT NULL DEFAULT 0 CHECK (time_spent_seconds >= 0),
  submitted_at TEXT,
  expires_at TEXT NOT NULL,
  PRIMARY KEY (test_id, user_id)
);
CREATE INDEX IF NOT EXISTS series_attempts_owner_date ON series_attempts(user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS series_attempts_expiry ON series_attempts(expires_at);
CREATE INDEX IF NOT EXISTS series_attempts_progress ON series_attempts(user_id, submitted_at);

CREATE TABLE IF NOT EXISTS mock_test (
  user_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  exam TEXT NOT NULL CHECK (exam IN ('JEE_MAINS','NEET','JEE_ADVANCE','BITSAT','CBSE')),
  cadence TEXT NOT NULL CHECK (cadence IN ('DAILY','WEEKLY','MONTHLY')),
  test_date TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  question_count INTEGER NOT NULL DEFAULT 0 CHECK (question_count >= 0),
  answered_count INTEGER NOT NULL DEFAULT 0 CHECK (answered_count >= 0),
  score REAL NOT NULL DEFAULT 0 CHECK (score >= 0),
  max_score REAL NOT NULL DEFAULT 0 CHECK (max_score >= score),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
  unanswered_count INTEGER NOT NULL DEFAULT 0 CHECK (unanswered_count >= 0),
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  PRIMARY KEY (user_id, attempt_id)
);
CREATE INDEX IF NOT EXISTS mock_test_user_date
  ON mock_test(user_id, completed_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS mock_test_user_exam_cadence_date
  ON mock_test(user_id, exam, cadence, test_date);

CREATE TABLE IF NOT EXISTS study_chapter_progress (
  user_id TEXT NOT NULL,
  exam_id TEXT NOT NULL CHECK (exam_id IN ('aiims','bitsat','jee-advance','jee-mains','neet')),
  book_id TEXT NOT NULL,
  book_title TEXT NOT NULL,
  subject TEXT NOT NULL CHECK (subject IN ('BIOLOGY','CHEMISTRY','MATHEMATICS','PHYSICS')),
  chapter_id TEXT NOT NULL,
  chapter_title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress','completed')),
  completed_questions INTEGER NOT NULL CHECK (completed_questions > 0),
  total_questions INTEGER NOT NULL CHECK (total_questions > 0 AND completed_questions <= total_questions),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id,exam_id,book_id,chapter_id)
);
CREATE INDEX IF NOT EXISTS study_chapter_progress_owner ON study_chapter_progress(user_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS push_devices (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_devices_user_id_updated_at
  ON push_devices(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS push_notification_events (
  event_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  updated_at TEXT NOT NULL
);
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

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  social_platform TEXT CHECK (
    social_platform IS NULL OR social_platform IN ('Instagram','Telegram','WhatsApp','Snapchat')
  ),
  social_handle TEXT CHECK (social_handle IS NULL OR length(social_handle) BETWEEN 1 AND 100),
  updated_at TEXT NOT NULL,
  CHECK (
    (social_platform IS NULL AND social_handle IS NULL) OR
    (social_platform IS NOT NULL AND social_handle IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS app_accounts (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS app_accounts_email ON app_accounts(email);
CREATE INDEX IF NOT EXISTS app_accounts_phone ON app_accounts(phone);


