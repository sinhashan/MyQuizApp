-- One-time reset of application data; keep the schema and Cloudflare-managed tables.
DELETE FROM daily_result_answers;
DELETE FROM daily_results;
DELETE FROM daily_attempt_sessions;

DELETE FROM weekly_result_answers;
DELETE FROM weekly_results;
DELETE FROM weekly_attempt_sessions;

DELETE FROM quiz_attempts;
DELETE FROM anonymous_device_sessions;

DELETE FROM daily_quizzes;
DELETE FROM weekly_quizzes;
