ALTER TABLE social_challenges ADD COLUMN source_ref TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS social_challenges_active_source_unique
  ON social_challenges(sender_id, recipient_id, source_ref)
  WHERE status IN ('pending', 'accepted') AND source_ref IS NOT NULL;
