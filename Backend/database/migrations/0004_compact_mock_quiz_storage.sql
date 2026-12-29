CREATE TABLE published_quizzes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('daily','weekly')),
  title TEXT NOT NULL,
  quiz_date TEXT NOT NULL,
  publish_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  object_etag TEXT NOT NULL,
  object_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  discovered_at TEXT NOT NULL,
  UNIQUE (kind, quiz_date)
);
CREATE INDEX published_quizzes_schedule ON published_quizzes(kind, publish_at DESC, id);

INSERT INTO published_quizzes
  (id,kind,title,quiz_date,publish_at,expires_at,object_key,object_etag,object_version,content_hash,discovered_at)
SELECT id,'daily',title,quiz_date,publish_at,expires_at,object_key,object_etag,object_version,content_hash,discovered_at
FROM daily_quizzes
UNION ALL
SELECT id,'weekly',title,quiz_date,publish_at,expires_at,object_key,object_etag,object_version,content_hash,discovered_at
FROM weekly_quizzes;

CREATE TABLE mock_attempts (
  quiz_id TEXT NOT NULL REFERENCES published_quizzes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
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
  PRIMARY KEY (quiz_id, user_id)
);
CREATE INDEX mock_attempts_owner_date ON mock_attempts(user_id, submitted_at DESC);
CREATE INDEX mock_attempts_expiry ON mock_attempts(expires_at);

DROP TABLE daily_result_answers;
DROP TABLE weekly_result_answers;
DROP TABLE daily_results;
DROP TABLE weekly_results;
DROP TABLE daily_attempt_sessions;
DROP TABLE weekly_attempt_sessions;
DROP TABLE daily_quizzes;
DROP TABLE weekly_quizzes;
