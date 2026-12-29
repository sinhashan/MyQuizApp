CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  client_attempt_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('jee','neet','cbse')),
  source_type TEXT NOT NULL CHECK (source_type IN ('exam','cbse')),
  exam_id TEXT,
  content_mode TEXT,
  content_path TEXT NOT NULL,
  title TEXT NOT NULL,
  attempt_type TEXT NOT NULL CHECK (attempt_type IN ('practice','test')),
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  answered_count INTEGER NOT NULL CHECK (answered_count >= 0),
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL CHECK (wrong_count >= 0),
  unanswered_count INTEGER NOT NULL CHECK (unanswered_count >= 0),
  marked_count INTEGER NOT NULL CHECK (marked_count >= 0),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
  responses TEXT NOT NULL CHECK (json_valid(responses)),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, client_attempt_id)
);
CREATE INDEX IF NOT EXISTS attempts_owner_date ON quiz_attempts(user_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS attempts_owner_category_date ON quiz_attempts(user_id, category, created_at DESC, id);
CREATE INDEX IF NOT EXISTS attempts_owner_type ON quiz_attempts(user_id, attempt_type);

CREATE TABLE IF NOT EXISTS daily_quizzes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  quiz_date TEXT NOT NULL UNIQUE,
  publish_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  object_etag TEXT NOT NULL,
  object_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  discovered_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS daily_quizzes_publication ON daily_quizzes(publish_at DESC, id);
CREATE TABLE IF NOT EXISTS daily_results (
  quiz_id TEXT NOT NULL REFERENCES daily_quizzes(id),
  user_id TEXT NOT NULL,
  score REAL NOT NULL CHECK (score >= 0),
  max_score REAL NOT NULL CHECK (max_score >= score),
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL CHECK (wrong_count >= 0),
  unanswered_count INTEGER NOT NULL CHECK (unanswered_count >= 0),
  submitted_at TEXT NOT NULL,
  PRIMARY KEY (quiz_id, user_id)
);
CREATE INDEX IF NOT EXISTS daily_results_owner_date ON daily_results(user_id, submitted_at DESC);
CREATE TABLE IF NOT EXISTS daily_result_answers (
  quiz_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  answers_json TEXT NOT NULL CHECK (json_valid(answers_json)),
  PRIMARY KEY (quiz_id, user_id),
  FOREIGN KEY (quiz_id, user_id) REFERENCES daily_results(quiz_id, user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS daily_attempt_sessions (
  quiz_id TEXT NOT NULL REFERENCES daily_quizzes(id),
  user_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  deadline_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  PRIMARY KEY (quiz_id, user_id)
);

CREATE TABLE IF NOT EXISTS weekly_quizzes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  quiz_date TEXT NOT NULL UNIQUE,
  publish_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  object_etag TEXT NOT NULL,
  object_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  discovered_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS weekly_quizzes_publication ON weekly_quizzes(publish_at DESC, id);
CREATE TABLE IF NOT EXISTS weekly_results (
  quiz_id TEXT NOT NULL REFERENCES weekly_quizzes(id),
  user_id TEXT NOT NULL,
  score REAL NOT NULL CHECK (score >= 0),
  max_score REAL NOT NULL CHECK (max_score >= score),
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL CHECK (wrong_count >= 0),
  unanswered_count INTEGER NOT NULL CHECK (unanswered_count >= 0),
  submitted_at TEXT NOT NULL,
  PRIMARY KEY (quiz_id, user_id)
);
CREATE INDEX IF NOT EXISTS weekly_results_owner_date ON weekly_results(user_id, submitted_at DESC);
CREATE TABLE IF NOT EXISTS weekly_result_answers (
  quiz_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  answers_json TEXT NOT NULL CHECK (json_valid(answers_json)),
  PRIMARY KEY (quiz_id, user_id),
  FOREIGN KEY (quiz_id, user_id) REFERENCES weekly_results(quiz_id, user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS weekly_attempt_sessions (
  quiz_id TEXT NOT NULL REFERENCES weekly_quizzes(id),
  user_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  deadline_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  PRIMARY KEY (quiz_id, user_id)
);
