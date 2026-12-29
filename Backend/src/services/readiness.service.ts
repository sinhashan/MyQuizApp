import { getBindings } from '../config/env';
import { errors } from '../utils/errors';

export async function checkReadiness(): Promise<{ status: 'ready' }> {
  const bindings = getBindings();
  let tables;
  try {
    tables = await bindings.DB.batch([
      bindings.DB.prepare('SELECT id,user_id,client_attempt_id,responses,created_at,score,max_score FROM PY_exam_test LIMIT 0'),
      bindings.DB.prepare('SELECT id,user_id,client_attempt_id,responses,created_at,score,max_score FROM practice_attempts LIMIT 0'),
      bindings.DB.prepare('SELECT id,exam,cadence,seq,content_hash,object_etag,object_version FROM published_series_tests LIMIT 0'),
      bindings.DB.prepare('SELECT test_id,user_id,period_key,started_at,deadline_at,score,time_spent_seconds,expires_at FROM series_attempts LIMIT 0'),
      bindings.DB.prepare('SELECT user_id,attempt_id,exam,cadence,test_date,completed_at,score,max_score,duration_seconds FROM mock_test LIMIT 0'),
      bindings.DB.prepare('SELECT user_id,exam_id,book_id,chapter_id,status,completed_questions,total_questions FROM study_chapter_progress LIMIT 0'),
      bindings.DB.prepare('SELECT device_hash,user_id,started_at,expires_at FROM anonymous_device_sessions LIMIT 0'),
      bindings.DB.prepare('SELECT token,user_id,created_at,updated_at FROM push_devices LIMIT 0'),
      bindings.DB.prepare('SELECT event_id,status,updated_at FROM push_notification_events LIMIT 0'),
      bindings.DB.prepare('SELECT user_id,first_seen_at FROM notification_inbox_users LIMIT 0'),
      bindings.DB.prepare('SELECT id,user_id,event_id,title,body,type,data_json,created_at,expires_at,seen_at FROM notification_inbox LIMIT 0'),
    ]);
  } catch {
    throw errors.serviceUnavailable(
      'Could not verify the app database. Check the D1 connection and apply the Backend schema.',
    );
  }
  if (tables.length !== 11 || tables.some((table) => !table.success)) {
    throw errors.serviceUnavailable(
      'Database setup is incomplete. Apply the Backend migrations, then restart the API.',
    );
  }
  try { await bindings.CONTENT_BUCKET.head('__readiness__/permission-probe'); }
  catch { throw errors.serviceUnavailable('R2 content storage is temporarily unavailable.'); }
  if (bindings.ALL_BOOKS_BUCKET) {
    try { await bindings.ALL_BOOKS_BUCKET.head('__readiness__/permission-probe'); }
    catch { throw errors.serviceUnavailable('Study-library storage is temporarily unavailable.'); }
  }
  if (!bindings.MOCK_TEST_BUCKET) throw errors.serviceUnavailable('Mock test storage is not configured.');
  try { await bindings.MOCK_TEST_BUCKET.head('__readiness__/permission-probe'); }
  catch { throw errors.serviceUnavailable('Mock test storage is temporarily unavailable.'); }
  return { status: 'ready' };
}
