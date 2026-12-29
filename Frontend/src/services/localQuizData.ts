import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import {
  createRecordEnvelope,
  parseBackupRecord,
} from '../features/backup/backupModel';
import type {
  BackupRecordEnvelope,
  BackupRecordType,
  LocalQuizRecord,
} from '../features/backup/backupModel';

const DATABASE_NAME = 'quiz-history.db';
const SCHEMA_VERSION = 6;
const STORAGE_PREFIX = 'myquiz:local:v1:';
const PENDING_PREFIX = 'myquiz:backup-pending:v1:';
const DELETED_PREFIX = 'myquiz:deleted:v1:';
const TOMBSTONE_RETENTION_MS = 48 * 60 * 60 * 1000;

interface StoredBackupBatch {
  batchId: string;
  createdAt: string;
  payloadJson: string;
}

interface WebStoredRecord {
  envelope: BackupRecordEnvelope;
  backupBatchId: string | null;
}

interface SqlRecord {
  record_json: string;
}

interface SqlBackedUpBatch {
  backup_batch_id: string;
}

interface DeletedQuizRecord {
  recordId: string;
  remoteId: string | null;
  deletedAt: string;
}

interface SqlDeletedQuizRecord {
  record_id: string;
  remote_id: string | null;
  deleted_at: string;
}

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;
const pendingLocalRecords = new Map<string, LocalQuizRecord>();

function isWeb() {
  return Platform.OS === 'web';
}

function storageKey(userId: string, recordType: BackupRecordType, recordId: string) {
  return `${STORAGE_PREFIX}${encodeURIComponent(userId)}:${recordType}:${encodeURIComponent(recordId)}`;
}

function mergePendingRecords(
  userId: string,
  records: LocalQuizRecord[],
  recordType?: BackupRecordType,
) {
  const userPrefix = `${STORAGE_PREFIX}${encodeURIComponent(userId)}:`;
  const byKey = new Map(records.map((record) => [
    storageKey(userId, record.recordType, record.recordId), record,
  ]));
  for (const [key, record] of pendingLocalRecords) {
    if (key.startsWith(userPrefix) && (!recordType || record.recordType === recordType)) {
      byKey.set(key, record);
    }
  }
  return [...byKey.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

function clearPendingRecord(key: string, record: LocalQuizRecord) {
  if (pendingLocalRecords.get(key) === record) pendingLocalRecords.delete(key);
}

function pendingKey(userId: string, batchId: string) {
  return `${PENDING_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(batchId)}`;
}

function deletedKey(userId: string, recordType: BackupRecordType, recordId: string) {
  return `${DELETED_PREFIX}${encodeURIComponent(userId)}:${recordType}:${encodeURIComponent(recordId)}`;
}

function getRemoteRecordId(record: LocalQuizRecord) {
  return record.recordType === 'exam-attempt'
    ? record.payload.serverAttempt?.id ?? null
    : null;
}

const RECORD_TYPE_CHECK = "record_type IN ('exam-attempt', 'daily-result', 'series-result', 'study-progress', 'mock-test')";

// CREATE TABLE IF NOT EXISTS cannot widen a CHECK constraint on an existing table, so the
// tables are rebuilt in place when the app starts with an older schema.
async function rebuildRecordTables(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    CREATE TABLE quiz_records_v4 (
      user_id TEXT NOT NULL,
      record_type TEXT NOT NULL CHECK (${RECORD_TYPE_CHECK}),
      record_id TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      record_json TEXT NOT NULL,
      backup_batch_id TEXT,
      PRIMARY KEY (user_id, record_type, record_id)
    );
    INSERT INTO quiz_records_v4 (user_id, record_type, record_id, updated_at, record_json, backup_batch_id)
      SELECT user_id, record_type, record_id, updated_at, record_json, backup_batch_id FROM quiz_records;
    DROP TABLE quiz_records;
    ALTER TABLE quiz_records_v4 RENAME TO quiz_records;
    CREATE INDEX IF NOT EXISTS quiz_records_user_date
      ON quiz_records (user_id, updated_at DESC);
    CREATE TABLE deleted_quiz_records_v4 (
      user_id TEXT NOT NULL,
      record_type TEXT NOT NULL CHECK (${RECORD_TYPE_CHECK}),
      record_id TEXT NOT NULL,
      remote_id TEXT,
      deleted_at TEXT NOT NULL,
      PRIMARY KEY (user_id, record_type, record_id)
    );
    INSERT INTO deleted_quiz_records_v4 (user_id, record_type, record_id, remote_id, deleted_at)
      SELECT user_id, record_type, record_id, remote_id, deleted_at FROM deleted_quiz_records;
    DROP TABLE deleted_quiz_records;
    ALTER TABLE deleted_quiz_records_v4 RENAME TO deleted_quiz_records;
  `);
}

async function database() {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      if (!versionRow || versionRow.user_version > SCHEMA_VERSION) {
        throw new Error('Local quiz storage was created by a newer app version.');
      }
      const schemaRow = await db.getFirstAsync<{ sql: string }>(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='quiz_records'",
      );
      await db.execAsync(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS quiz_records (
          user_id TEXT NOT NULL,
          record_type TEXT NOT NULL CHECK (${RECORD_TYPE_CHECK}),
          record_id TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          record_json TEXT NOT NULL,
          backup_batch_id TEXT,
          PRIMARY KEY (user_id, record_type, record_id)
        );
        CREATE INDEX IF NOT EXISTS quiz_records_user_date
          ON quiz_records (user_id, updated_at DESC);
        CREATE TABLE IF NOT EXISTS pending_backup_batches (
          user_id TEXT NOT NULL,
          batch_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          PRIMARY KEY (user_id, batch_id)
        );
        CREATE TABLE IF NOT EXISTS deleted_quiz_records (
          user_id TEXT NOT NULL,
          record_type TEXT NOT NULL CHECK (${RECORD_TYPE_CHECK}),
          record_id TEXT NOT NULL,
          remote_id TEXT,
          deleted_at TEXT NOT NULL,
          PRIMARY KEY (user_id, record_type, record_id)
        );
      `);
      if (schemaRow && !schemaRow.sql.includes("'mock-test'")) await rebuildRecordTables(db);
      // One-time cleanup: the cross-account sharing feature was removed, so drop any
      // legacy shared records (and their tombstones) left over from older app versions.
      if (!versionRow || versionRow.user_version < SCHEMA_VERSION) {
        await db.execAsync(`
          DELETE FROM quiz_records WHERE record_id LIKE 'shared:%' OR record_json LIKE '%"sharedTransferId"%';
          DELETE FROM deleted_quiz_records WHERE record_id LIKE 'shared:%';
        `);
      }
      await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      return db;
    })().catch((error: unknown) => {
      databasePromise = undefined;
      throw new Error(`Could not open local quiz storage: ${error instanceof Error ? error.message : String(error)}`);
    });
  }
  return databasePromise;
}

function parseStoredRecord(json: string, userId: string): LocalQuizRecord {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('A saved quiz record is corrupted and cannot be loaded.');
  }
  const record = parseBackupRecord(value, userId);
  if (!record) throw new Error('A saved quiz record is invalid and cannot be loaded.');
  return record;
}

async function readWebRecords(userId: string, recordType?: BackupRecordType) {
  const userPrefix = `${STORAGE_PREFIX}${encodeURIComponent(userId)}:`;
  const typePrefix = recordType ? `${userPrefix}${recordType}:` : userPrefix;
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(typePrefix));
  const entries = await AsyncStorage.multiGet(keys);
  const records: Array<{
    key: string;
    record: LocalQuizRecord;
    backupBatchId: string | null;
  }> = [];
  const invalidKeys: string[] = [];
  for (const [key, json] of entries) {
    if (!json) {
      invalidKeys.push(key);
      continue;
    }
    try {
      const value: unknown = JSON.parse(json);
      if (typeof value !== 'object' || value === null || !('envelope' in value)) {
        invalidKeys.push(key);
        continue;
      }
      if (('backupBatchId' in value) && value.backupBatchId !== null &&
          typeof value.backupBatchId !== 'string') {
        invalidKeys.push(key);
        continue;
      }
      const record = parseBackupRecord(value.envelope, userId);
      if (!record) {
        const envelope = value.envelope;
        const isLegacyShared = typeof envelope === 'object' && envelope !== null &&
          'record' in envelope && typeof envelope.record === 'object' && envelope.record !== null &&
          'sharedTransferId' in envelope.record;
        if (isLegacyShared || key.includes(':shared:')) {
          invalidKeys.push(key);
        } else {
          invalidKeys.push(key);
        }
        continue;
      }
      records.push({
        key,
        record,
        backupBatchId: 'backupBatchId' in value && typeof value.backupBatchId === 'string'
          ? value.backupBatchId
          : null,
      });
    } catch {
      invalidKeys.push(key);
    }
  }
  if (invalidKeys.length) await AsyncStorage.multiRemove(invalidKeys);
  return records;
}

function removeRecordFromPendingBatch(
  payloadJson: string,
  userId: string,
  recordType: BackupRecordType,
  recordId: string,
) {
  let value: unknown;
  try {
    value = JSON.parse(payloadJson);
  } catch {
    throw new Error('A pending Drive backup batch is corrupted and cannot be safely edited.');
  }
  if (typeof value !== 'object' || value === null || !('records' in value) ||
      !Array.isArray(value.records)) {
    throw new Error('A pending Drive backup batch has an invalid format.');
  }
  const records = value.records.filter((entry) => {
    if (typeof entry !== 'object' || entry === null || !('record' in entry) ||
        typeof entry.record !== 'object' || entry.record === null) return true;
    const record = entry.record;
    return !('ownerUid' in entry && entry.ownerUid === userId &&
      'recordType' in record && record.recordType === recordType &&
      'recordId' in record && record.recordId === recordId);
  });
  if (records.length === value.records.length) return payloadJson;
  if (records.length === 0) return null;
  return JSON.stringify({ ...value, records });
}

export async function putLocalQuizRecord(
  userId: string,
  record: LocalQuizRecord,
  backupBatchId: string | null = null,
) {
  if (!userId.trim()) throw new Error('A signed-in account is required to save quiz history.');
  const json = JSON.stringify(createRecordEnvelope(userId, record));
  const key = storageKey(userId, record.recordType, record.recordId);
  pendingLocalRecords.set(key, record);
  if (isWeb()) {
    const existing = (await readWebRecords(userId, record.recordType)).find((entry) => entry.key === key);
    let changed = false;
    if (existing && existing.record.updatedAt >= record.updatedAt) {
      if (existing.record.updatedAt === record.updatedAt && backupBatchId && !existing.backupBatchId) {
        await AsyncStorage.setItem(key, JSON.stringify({
          envelope: createRecordEnvelope(userId, existing.record),
          backupBatchId,
        }));
        changed = true;
      }
    } else {
      await AsyncStorage.setItem(key, JSON.stringify({
        envelope: createRecordEnvelope(userId, record),
        backupBatchId,
      }));
      changed = true;
    }
    const remoteId = getRemoteRecordId(record);
    await AsyncStorage.multiRemove([
      deletedKey(userId, record.recordType, record.recordId),
      ...(remoteId ? [deletedKey(userId, record.recordType, remoteId)] : []),
    ]);
    clearPendingRecord(key, record);
    return changed;
  }

  const db = await database();
  const result = await db.runAsync(
    `INSERT INTO quiz_records (user_id, record_type, record_id, updated_at, record_json, backup_batch_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, record_type, record_id) DO UPDATE SET
       updated_at = CASE WHEN excluded.updated_at > quiz_records.updated_at THEN excluded.updated_at ELSE quiz_records.updated_at END,
       record_json = CASE WHEN excluded.updated_at > quiz_records.updated_at THEN excluded.record_json ELSE quiz_records.record_json END,
       backup_batch_id = CASE
         WHEN excluded.updated_at > quiz_records.updated_at THEN excluded.backup_batch_id
         WHEN excluded.updated_at = quiz_records.updated_at AND excluded.backup_batch_id IS NOT NULL
           THEN excluded.backup_batch_id
         ELSE quiz_records.backup_batch_id
       END
     WHERE excluded.updated_at > quiz_records.updated_at
       OR (excluded.updated_at = quiz_records.updated_at AND excluded.backup_batch_id IS NOT NULL
         AND quiz_records.backup_batch_id IS NULL)`,
    userId, record.recordType, record.recordId, record.updatedAt, json, backupBatchId,
  );
  await db.runAsync(
    `DELETE FROM deleted_quiz_records
     WHERE user_id = ? AND record_type = ? AND
       (record_id = ? OR (? IS NOT NULL AND remote_id = ?))`,
    userId, record.recordType, record.recordId, getRemoteRecordId(record), getRemoteRecordId(record),
  );
  clearPendingRecord(key, record);
  return result.changes > 0;
}

export async function deleteLocalQuizRecord(
  userId: string,
  recordType: BackupRecordType,
  recordId: string,
  remoteId: string | null = null,
) {
  if (!userId.trim() || !recordId.trim()) throw new Error('A signed-in account and record are required.');
  const key = storageKey(userId, recordType, recordId);
  const deletedAt = new Date().toISOString();
  const tombstone: DeletedQuizRecord = { recordId, remoteId, deletedAt };
  if (isWeb()) {
    const pendingPrefix = `${PENDING_PREFIX}${encodeURIComponent(userId)}:`;
    const pendingKeys = (await AsyncStorage.getAllKeys()).filter((item) => item.startsWith(pendingPrefix));
    const pendingEntries = await AsyncStorage.multiGet(pendingKeys);
    const updatedBatches: [string, string][] = [];
    const removedBatches: string[] = [];
    for (const [pendingBatchKey, value] of pendingEntries) {
      if (!value) throw new Error('A pending Drive backup batch is empty and cannot be safely edited.');
      let pending: unknown;
      try {
        pending = JSON.parse(value);
      } catch {
        throw new Error('A pending Drive backup batch is corrupted and cannot be safely edited.');
      }
      if (typeof pending !== 'object' || pending === null || !('payloadJson' in pending) ||
          typeof pending.payloadJson !== 'string') {
        throw new Error('A pending Drive backup batch has an invalid format.');
      }
      const payloadJson = removeRecordFromPendingBatch(
        pending.payloadJson, userId, recordType, recordId,
      );
      if (payloadJson === null) {
        removedBatches.push(pendingBatchKey);
      } else if (payloadJson !== pending.payloadJson) {
        updatedBatches.push([pendingBatchKey, JSON.stringify({ ...pending, payloadJson })]);
      }
    }
    await AsyncStorage.multiSet([
      ...updatedBatches,
      [deletedKey(userId, recordType, recordId), JSON.stringify(tombstone)],
    ]);
    await AsyncStorage.multiRemove([...removedBatches, key]);
    pendingLocalRecords.delete(key);
    return;
  }

  const db = await database();
  await db.withExclusiveTransactionAsync(async (transaction) => {
    const pendingRows = await transaction.getAllAsync<{
      batch_id: string;
      payload_json: string;
    }>(
      'SELECT batch_id, payload_json FROM pending_backup_batches WHERE user_id = ?',
      userId,
    );
    for (const pending of pendingRows) {
      const payloadJson = removeRecordFromPendingBatch(
        pending.payload_json, userId, recordType, recordId,
      );
      if (payloadJson === null) {
        await transaction.runAsync(
          'DELETE FROM pending_backup_batches WHERE user_id = ? AND batch_id = ?',
          userId, pending.batch_id,
        );
      } else if (payloadJson !== pending.payload_json) {
        await transaction.runAsync(
          `UPDATE pending_backup_batches SET payload_json = ?
           WHERE user_id = ? AND batch_id = ?`,
          payloadJson, userId, pending.batch_id,
        );
      }
    }
    await transaction.runAsync(
      `INSERT INTO deleted_quiz_records (user_id, record_type, record_id, remote_id, deleted_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id, record_type, record_id) DO UPDATE SET
         remote_id = excluded.remote_id, deleted_at = excluded.deleted_at`,
      userId, recordType, recordId, remoteId, deletedAt,
    );
    await transaction.runAsync(
      'DELETE FROM quiz_records WHERE user_id = ? AND record_type = ? AND record_id = ?',
      userId, recordType, recordId,
    );
  });
  pendingLocalRecords.delete(key);
}

export async function listDeletedLocalQuizRecords(
  userId: string,
  recordType?: BackupRecordType,
): Promise<DeletedQuizRecord[]> {
  if (!userId.trim()) return [];
  const cutoff = new Date(Date.now() - TOMBSTONE_RETENTION_MS).toISOString();
  if (isWeb()) {
    const userPrefix = `${DELETED_PREFIX}${encodeURIComponent(userId)}:`;
    const typePrefix = recordType ? `${userPrefix}${recordType}:` : userPrefix;
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(typePrefix));
    const entries = await AsyncStorage.multiGet(keys);
    const staleKeys: string[] = [];
    const records = entries.flatMap(([key, json]) => {
      if (!json) throw new Error(`Deleted history marker "${key}" is empty.`);
      let value: unknown;
      try {
        value = JSON.parse(json);
      } catch {
        throw new Error(`Deleted history marker "${key}" is corrupted.`);
      }
      if (typeof value !== 'object' || value === null || !('recordId' in value) ||
          typeof value.recordId !== 'string' || !('deletedAt' in value) ||
          typeof value.deletedAt !== 'string' || !Number.isFinite(Date.parse(value.deletedAt)) ||
          !('remoteId' in value) || (value.remoteId !== null && typeof value.remoteId !== 'string')) {
        throw new Error(`Deleted history marker "${key}" has an invalid format.`);
      }
      if (value.deletedAt < cutoff) {
        staleKeys.push(key);
        return [];
      }
      return [{
        recordId: value.recordId,
        remoteId: value.remoteId,
        deletedAt: value.deletedAt,
      }];
    });
    if (staleKeys.length) await AsyncStorage.multiRemove(staleKeys);
    return records;
  }

  const db = await database();
  await db.runAsync('DELETE FROM deleted_quiz_records WHERE deleted_at < ?', cutoff);
  const rows = recordType
    ? await db.getAllAsync<SqlDeletedQuizRecord>(
        `SELECT record_id, remote_id, deleted_at FROM deleted_quiz_records
         WHERE user_id = ? AND record_type = ?`,
        userId, recordType,
      )
    : await db.getAllAsync<SqlDeletedQuizRecord>(
        `SELECT record_id, remote_id, deleted_at FROM deleted_quiz_records
         WHERE user_id = ?`,
        userId,
      );
  return rows.map((row) => ({
    recordId: row.record_id,
    remoteId: row.remote_id,
    deletedAt: row.deleted_at,
  }));
}

export async function getLocalQuizRecord(
  userId: string,
  recordType: BackupRecordType,
  recordId: string,
) {
  const key = storageKey(userId, recordType, recordId);
  const pending = pendingLocalRecords.get(key);
  if (pending) return pending;
  if (isWeb()) {
    const entries = await readWebRecords(userId, recordType);
    return entries.find((entry) => entry.key === key)?.record ?? null;
  }
  const db = await database();
  const row = await db.getFirstAsync<SqlRecord>(
    'SELECT record_json FROM quiz_records WHERE user_id = ? AND record_type = ? AND record_id = ?',
    userId, recordType, recordId,
  );
  return row ? parseStoredRecord(row.record_json, userId) : null;
}

export async function listLocalQuizRecords(userId: string, recordType?: BackupRecordType) {
  if (isWeb()) return mergePendingRecords(
    userId,
    (await readWebRecords(userId, recordType)).map((entry) => entry.record),
    recordType,
  );
  const db = await database();
  const rows = recordType
    ? await db.getAllAsync<SqlRecord>(
        'SELECT record_json FROM quiz_records WHERE user_id = ? AND record_type = ? ORDER BY updated_at DESC',
        userId, recordType,
      )
    : await db.getAllAsync<SqlRecord>(
        'SELECT record_json FROM quiz_records WHERE user_id = ? ORDER BY updated_at DESC',
        userId,
      );
  const records: LocalQuizRecord[] = [];
  const invalidRecordIds: string[] = [];
  for (const row of rows) {
    try {
      records.push(parseStoredRecord(row.record_json, userId));
    } catch {
      try {
        const parsed = JSON.parse(row.record_json) as unknown;
        if (typeof parsed === 'object' && parsed !== null && 'envelope' in parsed) {
          const envelope = (parsed as { envelope?: unknown }).envelope;
          if (typeof envelope === 'object' && envelope !== null && 'record' in envelope) {
            const record = (envelope as { record?: unknown }).record;
            if (typeof record === 'object' && record !== null && 'recordId' in record &&
                typeof (record as { recordId?: unknown }).recordId === 'string') {
              invalidRecordIds.push((record as { recordId: string }).recordId);
            }
          }
        }
      } catch {
        // Ignore records that cannot be inspected.
      }
    }
  }
  if (invalidRecordIds.length) {
    await db.runAsync(
      `DELETE FROM quiz_records WHERE user_id = ? AND record_id IN (${invalidRecordIds.map(() => '?').join(',')})`,
      userId,
      ...invalidRecordIds,
    );
  }
  return mergePendingRecords(userId, records, recordType);
}

export async function listUnsyncedQuizRecords(userId: string) {
  if (isWeb()) {
    return (await readWebRecords(userId))
      .filter((entry) => !entry.backupBatchId)
      .map((entry) => entry.record);
  }
  const db = await database();
  const rows = await db.getAllAsync<SqlRecord>(
    'SELECT record_json FROM quiz_records WHERE user_id = ? AND backup_batch_id IS NULL ORDER BY updated_at ASC',
    userId,
  );
  return rows.map((row) => parseStoredRecord(row.record_json, userId));
}

export async function insertPendingBackupBatch(userId: string, batch: StoredBackupBatch) {
  if (isWeb()) {
    const key = pendingKey(userId, batch.batchId);
    const current = await AsyncStorage.getItem(key);
    if (current === null) await AsyncStorage.setItem(key, JSON.stringify(batch));
    return;
  }
  const db = await database();
  await db.runAsync(
    `INSERT OR IGNORE INTO pending_backup_batches (user_id, batch_id, created_at, payload_json)
     VALUES (?, ?, ?, ?)`,
    userId, batch.batchId, batch.createdAt, batch.payloadJson,
  );
}

export async function listPendingBackupBatches(userId: string): Promise<StoredBackupBatch[]> {
  if (isWeb()) {
    const prefix = `${PENDING_PREFIX}${encodeURIComponent(userId)}:`;
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
    const values = await AsyncStorage.multiGet(keys);
    return values.flatMap(([, value]) => {
      if (!value) throw new Error('A pending Drive backup batch is empty.');
      try {
        const parsed = JSON.parse(value) as StoredBackupBatch;
        if (typeof parsed.batchId !== 'string' || typeof parsed.createdAt !== 'string' ||
            typeof parsed.payloadJson !== 'string') throw new Error();
        return [parsed];
      } catch {
        throw new Error('A pending Drive backup batch is corrupted.');
      }
    });
  }
  const db = await database();
  const rows = await db.getAllAsync<{
    batch_id: string;
    created_at: string;
    payload_json: string;
  }>(
    `SELECT batch_id, created_at, payload_json FROM pending_backup_batches
     WHERE user_id = ? ORDER BY created_at ASC`,
    userId,
  );
  return rows.map((row) => ({
    batchId: row.batch_id,
    createdAt: row.created_at,
    payloadJson: row.payload_json,
  }));
}

export async function completePendingBackupBatch(
  userId: string,
  batchId: string,
  payloadJson: string,
) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    throw new Error('The pending backup batch cannot be decoded.');
  }
  if (typeof parsed !== 'object' || parsed === null || !('records' in parsed) ||
      !Array.isArray(parsed.records)) throw new Error('The pending backup batch has an invalid format.');
  const envelopes = parsed.records as BackupRecordEnvelope[];
  for (const envelope of envelopes) {
    const record = parseBackupRecord(envelope, userId);
    if (!record) throw new Error('The pending backup batch contains an invalid quiz record.');
    if (isWeb()) {
      const key = storageKey(userId, record.recordType, record.recordId);
      const entry = (await readWebRecords(userId, record.recordType)).find((item) => item.key === key);
      if (entry?.record.updatedAt === record.updatedAt) {
        await AsyncStorage.setItem(key, JSON.stringify({
          envelope: createRecordEnvelope(userId, entry.record),
          backupBatchId: batchId,
        }));
      }
    } else {
      const db = await database();
      await db.runAsync(
        `UPDATE quiz_records SET backup_batch_id = ?
         WHERE user_id = ? AND record_type = ? AND record_id = ? AND updated_at = ?`,
        batchId, userId, record.recordType, record.recordId, record.updatedAt,
      );
    }
  }
  if (isWeb()) {
    await AsyncStorage.removeItem(pendingKey(userId, batchId));
  } else {
    const db = await database();
    await db.runAsync(
      'DELETE FROM pending_backup_batches WHERE user_id = ? AND batch_id = ?',
      userId, batchId,
    );
  }
}

export async function listBackedUpBatchIds(userId: string) {
  if (isWeb()) {
    return [...new Set((await readWebRecords(userId))
      .map((entry) => entry.backupBatchId)
      .filter((id): id is string => typeof id === 'string'))];
  }
  const db = await database();
  const rows = await db.getAllAsync<SqlBackedUpBatch>(
    `SELECT DISTINCT backup_batch_id FROM quiz_records
     WHERE user_id = ? AND backup_batch_id IS NOT NULL`,
    userId,
  );
  return rows.map((row) => row.backup_batch_id);
}

export async function clearMissingBackedUpBatches(userId: string, remoteBatchIds: ReadonlySet<string>) {
  const missingIds = (await listBackedUpBatchIds(userId)).filter((id) => !remoteBatchIds.has(id));
  if (missingIds.length === 0) return 0;
  if (isWeb()) {
    const entries = await readWebRecords(userId);
    for (const entry of entries) {
      if (entry.backupBatchId && missingIds.includes(entry.backupBatchId)) {
        await AsyncStorage.setItem(entry.key, JSON.stringify({
          envelope: createRecordEnvelope(userId, entry.record),
          backupBatchId: null,
        }));
      }
    }
    return missingIds.length;
  }
  const db = await database();
  for (const batchId of missingIds) {
    await db.runAsync(
      'UPDATE quiz_records SET backup_batch_id = NULL WHERE user_id = ? AND backup_batch_id = ?',
      userId, batchId,
    );
  }
  return missingIds.length;
}

export async function resetDriveBackupState(userId: string) {
  if (!userId.trim()) throw new Error('A signed-in account is required to clear Drive backup state.');
  if (isWeb()) {
    const userPrefix = `${STORAGE_PREFIX}${encodeURIComponent(userId)}:`;
    const pendingPrefix = `${PENDING_PREFIX}${encodeURIComponent(userId)}:`;
    const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
      key.startsWith(userPrefix) || key.startsWith(pendingPrefix));
    const entries = await AsyncStorage.multiGet(keys);
    const records: [string, string][] = [];
    const pending: string[] = [];
    for (const [key, raw] of entries) {
      if (key.startsWith(pendingPrefix)) {
        pending.push(key);
        continue;
      }
      if (!raw) throw new Error('A local backup record is empty and cannot be safely updated.');
      let value: unknown;
      try { value = JSON.parse(raw); } catch {
        throw new Error('A local backup record is corrupted and cannot be safely updated.');
      }
      if (typeof value !== 'object' || value === null || !('envelope' in value)) {
        throw new Error('A local backup record has an invalid format.');
      }
      records.push([key, JSON.stringify({ ...value, backupBatchId: null })]);
    }
    if (records.length) await AsyncStorage.multiSet(records);
    if (pending.length) await AsyncStorage.multiRemove(pending);
    return;
  }
  const db = await database();
  await db.withExclusiveTransactionAsync(async (transaction) => {
    await transaction.runAsync(
      'UPDATE quiz_records SET backup_batch_id = NULL WHERE user_id = ?',
      userId,
    );
    await transaction.runAsync(
      'DELETE FROM pending_backup_batches WHERE user_id = ?',
      userId,
    );
  });
}
