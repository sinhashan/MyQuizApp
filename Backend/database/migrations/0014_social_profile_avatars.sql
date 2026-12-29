ALTER TABLE social_profiles
  ADD COLUMN avatar_url TEXT CHECK (avatar_url IS NULL OR length(avatar_url) <= 2048);
