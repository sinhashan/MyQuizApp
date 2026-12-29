CREATE INDEX IF NOT EXISTS social_challenges_completed_cleanup_idx
  ON social_challenges(updated_at)
  WHERE status='completed';
