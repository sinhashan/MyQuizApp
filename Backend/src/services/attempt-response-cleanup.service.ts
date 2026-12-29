import type { D1Database, PrivateBucket } from '../types/platform';
import { allAttemptRowsSql, attemptTableForType, type AttemptType } from '../repositories/attempt-tables.ts';

interface ExpiredResponseRow {
  id: string;
  response_object_key: string | null;
  attempt_type: AttemptType;
}

const cleanupBatchSize = 200;
const retentionMs = 24 * 60 * 60 * 1000;

export async function cleanupExpiredAttemptResponses(
  db: D1Database,
  bucket: PrivateBucket,
  now = new Date().toISOString(),
): Promise<number> {
  const cutoff = new Date(Date.parse(now) - retentionMs).toISOString();
  const expired = await db.prepare(`SELECT id, response_object_key, attempt_type FROM (${allAttemptRowsSql})
    WHERE ((response_expires_at IS NOT NULL AND response_expires_at <= ?) OR created_at <= ?)
      AND (response_object_key IS NOT NULL OR responses<>'[]')
    ORDER BY created_at ASC LIMIT ?`).bind(now, cutoff, cleanupBatchSize).all<ExpiredResponseRow>();
  if (!expired.success) throw new Error('Unable to find expired attempt review data.');

  const cleaned: ExpiredResponseRow[] = [];
  for (let offset = 0; offset < expired.results.length; offset += 20) {
    const chunk = expired.results.slice(offset, offset + 20);
    const results = await Promise.all(chunk.map(async (row) => {
      try {
        if (row.response_object_key) await bucket.delete(row.response_object_key);
        return row;
      } catch (error) {
        console.error(JSON.stringify({
          event: 'attempt_response_delete_failed',
          attemptId: row.id,
          message: error instanceof Error ? error.message : 'Unknown storage error.',
        }));
        return null;
      }
    }));
    cleaned.push(...results.filter((row): row is ExpiredResponseRow => row !== null));
  }
  const results = await db.batch([
    ...cleaned.map(({ id, attempt_type }) => db.prepare(`UPDATE ${attemptTableForType(attempt_type)}
      SET responses='[]', response_object_key=NULL
      WHERE id=? AND ((response_expires_at IS NOT NULL AND response_expires_at <= ?) OR created_at <= ?)` )
      .bind(id, now, cutoff)),
    db.prepare('DELETE FROM series_attempts WHERE submitted_at IS NULL AND expires_at <= ?').bind(now),
  ]);
  if (results.some((result) => !result.success)) {
    throw new Error('Unable to clean expired quiz review data.');
  }
  return cleaned.length;
}
