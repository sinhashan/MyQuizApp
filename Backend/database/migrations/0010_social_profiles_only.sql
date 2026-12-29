CREATE TABLE user_profiles_social_only (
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

INSERT INTO user_profiles_social_only (user_id,social_platform,social_handle,updated_at)
SELECT user_id,social_platform,social_handle,updated_at
FROM user_profiles
WHERE social_platform IS NOT NULL AND social_handle IS NOT NULL;

DROP TABLE user_profiles;
ALTER TABLE user_profiles_social_only RENAME TO user_profiles;
