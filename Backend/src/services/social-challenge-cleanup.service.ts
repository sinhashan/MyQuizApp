import type { D1Database } from '../types/platform';

const cleanupBatchSize = 200;
const retentionMs = 7 * 24 * 60 * 60 * 1000;

export async function cleanupCompletedSocialChallenges(
  db: D1Database,
  now = new Date().toISOString(),
): Promise<number> {
  const nowMs = Date.parse(now);
  if (!Number.isFinite(nowMs)) throw new RangeError('Invalid social challenge cleanup timestamp.');
  const cutoff = new Date(nowMs - retentionMs).toISOString();
  const result = await db.prepare(`
    DELETE FROM social_challenges
    WHERE id IN (
      SELECT id FROM social_challenges
      WHERE status='completed' AND updated_at<=?
      ORDER BY updated_at ASC
      LIMIT ?
    )
  `).bind(cutoff, cleanupBatchSize).run();
  if (!result.success) throw new Error('Unable to remove completed social challenges.');
  return result.meta.changes;
}
