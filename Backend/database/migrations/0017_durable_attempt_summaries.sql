ALTER TABLE quiz_attempts ADD COLUMN score REAL NOT NULL DEFAULT 0 CHECK (score >= 0);
ALTER TABLE quiz_attempts ADD COLUMN max_score REAL NOT NULL DEFAULT 0 CHECK (max_score >= score);
UPDATE quiz_attempts SET score=correct_count,max_score=question_count;

ALTER TABLE series_attempts ADD COLUMN time_spent_seconds INTEGER NOT NULL DEFAULT 0
  CHECK (time_spent_seconds >= 0);
UPDATE series_attempts
SET time_spent_seconds=MAX(0,MIN(duration_seconds,
  CAST((julianday(submitted_at)-julianday(started_at))*86400 AS INTEGER)))
WHERE submitted_at IS NOT NULL;

ALTER TABLE mock_test_completions ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE mock_test_completions ADD COLUMN question_count INTEGER NOT NULL DEFAULT 0 CHECK (question_count >= 0);
ALTER TABLE mock_test_completions ADD COLUMN answered_count INTEGER NOT NULL DEFAULT 0 CHECK (answered_count >= 0);
ALTER TABLE mock_test_completions ADD COLUMN score REAL NOT NULL DEFAULT 0 CHECK (score >= 0);
ALTER TABLE mock_test_completions ADD COLUMN max_score REAL NOT NULL DEFAULT 0 CHECK (max_score >= score);
ALTER TABLE mock_test_completions ADD COLUMN correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0);
ALTER TABLE mock_test_completions ADD COLUMN wrong_count INTEGER NOT NULL DEFAULT 0 CHECK (wrong_count >= 0);
ALTER TABLE mock_test_completions ADD COLUMN unanswered_count INTEGER NOT NULL DEFAULT 0 CHECK (unanswered_count >= 0);
ALTER TABLE mock_test_completions ADD COLUMN duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0);
UPDATE mock_test_completions
SET title=exam||' '||lower(cadence)||' mock test';

CREATE TABLE study_chapter_progress (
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
CREATE INDEX study_chapter_progress_owner ON study_chapter_progress(user_id,updated_at DESC);
