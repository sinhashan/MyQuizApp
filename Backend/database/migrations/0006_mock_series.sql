CREATE TABLE published_series_tests (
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
CREATE INDEX published_series_tests_order ON published_series_tests(exam, cadence, seq);

CREATE TABLE series_attempts (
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
  submitted_at TEXT,
  expires_at TEXT NOT NULL,
  PRIMARY KEY (test_id, user_id)
);
CREATE INDEX series_attempts_owner_date ON series_attempts(user_id, submitted_at DESC);
CREATE INDEX series_attempts_expiry ON series_attempts(expires_at);
CREATE INDEX series_attempts_progress ON series_attempts(user_id, submitted_at);
