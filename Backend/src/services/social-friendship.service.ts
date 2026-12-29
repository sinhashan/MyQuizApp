import type { D1Database } from '../types/platform.ts';
import { errors } from '../utils/errors.ts';

export async function removeFriendship(db: D1Database, userId: string, friendId: string): Promise<void> {
  if (userId === friendId) throw errors.badRequest('You cannot remove yourself as a classmate.');
  const userA = userId < friendId ? userId : friendId;
  const userB = userId < friendId ? friendId : userId;
  const result = await db.prepare(
    'DELETE FROM friendships WHERE user_a=? AND user_b=?',
  ).bind(userA, userB).run();
  if (result.meta.changes !== 1) throw errors.notFound('Classmate not found.');
}
