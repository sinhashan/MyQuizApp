CREATE TABLE mock_test_completions (
  user_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  exam TEXT NOT NULL CHECK (exam IN ('JEE_MAINS','NEET','JEE_ADVANCE','BITSAT','CBSE')),
  cadence TEXT NOT NULL CHECK (cadence IN ('DAILY','WEEKLY','MONTHLY')),
  test_date TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, attempt_id)
);
CREATE INDEX mock_test_completions_user_date
  ON mock_test_completions(user_id, completed_at DESC);
