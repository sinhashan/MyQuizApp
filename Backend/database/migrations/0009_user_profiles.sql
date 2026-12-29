CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  display_name TEXT CHECK (display_name IS NULL OR length(display_name) BETWEEN 1 AND 100),
  email TEXT CHECK (email IS NULL OR length(email) <= 254),
  avatar_url TEXT CHECK (avatar_url IS NULL OR length(avatar_url) <= 2048),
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
