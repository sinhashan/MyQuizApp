CREATE TABLE PY_exam_test_new (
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

INSERT INTO PY_exam_test_new (
  id,user_id,client_attempt_id,category,source_type,exam_id,content_mode,content_path,title,
  attempt_type,question_count,answered_count,correct_count,wrong_count,unanswered_count,marked_count,
  duration_seconds,score,max_score,responses,response_object_key,response_expires_at,created_at
)
SELECT
  id,user_id,client_attempt_id,
  CASE WHEN source_type = 'exam' AND exam_id IN ('bitsat','comedk') THEN exam_id ELSE category END,
  source_type,exam_id,content_mode,content_path,title,attempt_type,question_count,answered_count,
  correct_count,wrong_count,unanswered_count,marked_count,duration_seconds,score,max_score,responses,
  response_object_key,response_expires_at,created_at
FROM PY_exam_test;
DROP TABLE PY_exam_test;
ALTER TABLE PY_exam_test_new RENAME TO PY_exam_test;

CREATE TABLE practice_attempts_new (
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

INSERT INTO practice_attempts_new (
  id,user_id,client_attempt_id,category,source_type,exam_id,content_mode,content_path,title,
  attempt_type,question_count,answered_count,correct_count,wrong_count,unanswered_count,marked_count,
  duration_seconds,score,max_score,responses,response_object_key,response_expires_at,created_at
)
SELECT
  id,user_id,client_attempt_id,
  CASE WHEN source_type = 'exam' AND exam_id IN ('bitsat','comedk') THEN exam_id ELSE category END,
  source_type,exam_id,content_mode,content_path,title,attempt_type,question_count,answered_count,
  correct_count,wrong_count,unanswered_count,marked_count,duration_seconds,score,max_score,responses,
  response_object_key,response_expires_at,created_at
FROM practice_attempts;
DROP TABLE practice_attempts;
ALTER TABLE practice_attempts_new RENAME TO practice_attempts;

CREATE INDEX PY_exam_test_owner_date ON PY_exam_test(user_id, created_at DESC, id);
CREATE INDEX PY_exam_test_owner_category_date ON PY_exam_test(user_id, category, created_at DESC, id);
CREATE INDEX PY_exam_test_response_expiry ON PY_exam_test(response_expires_at)
  WHERE response_expires_at IS NOT NULL;
CREATE INDEX practice_attempts_owner_date ON practice_attempts(user_id, created_at DESC, id);
CREATE INDEX practice_attempts_owner_category_date ON practice_attempts(user_id, category, created_at DESC, id);
CREATE INDEX practice_attempts_response_expiry ON practice_attempts(response_expires_at)
  WHERE response_expires_at IS NOT NULL;
