ALTER TABLE quiz_attempts ADD COLUMN response_object_key TEXT;
ALTER TABLE quiz_attempts ADD COLUMN response_expires_at TEXT;

UPDATE quiz_attempts
SET response_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+1 day')
WHERE responses != '[]';

CREATE INDEX attempts_response_expiry ON quiz_attempts(response_expires_at)
WHERE response_expires_at IS NOT NULL;
