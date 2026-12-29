import { gzipSync, gunzipSync, strToU8, strFromU8 } from 'fflate';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import { appConstants } from '../constants/appConstants';
import {
  createRecordEnvelope,
  createMockTestRecord,
  parseBackupBatch,
  parseBackupRecord,
  shouldMergeBackupRecord,
} from '../features/backup/backupModel';
import { listMockTestAttempts } from '../features/mock-tests/localHistory';
import type {
  BackupBatchEnvelope,
  BackupRecordEnvelope,
  LocalQuizRecord,
} from '../features/backup/backupModel';
import {
  clearMissingBackedUpBatches,
  completePendingBackupBatch,
  insertPendingBackupBatch,
  listLocalQuizRecords,
  listPendingBackupBatches,
  listUnsyncedQuizRecords,
  putLocalQuizRecord,
  resetDriveBackupState,
} from './localQuizData';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const MAX_BATCH_BYTES = 4 * 1024 * 1024;
const FILE_FIELDS = 'nextPageToken,files(id,name,mimeType,appProperties,trashed)';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  appProperties?: Record<string, string>;
}

export type BackupProgress = (complete: number, total: number, phase: 'backup' | 'restore') => void;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function concatBytes(chunks: Uint8Array[]) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function newBatchId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

function parseDriveFiles(value: unknown): DriveFile[] {
  if (!isObject(value) || !Array.isArray(value.files)) {
    throw new Error('Google Drive returned an invalid file list.');
  }
  return value.files.flatMap((entry) => {
    if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.name !== 'string' ||
        typeof entry.mimeType !== 'string' || entry.trashed === true) return [];
    const appProperties = isObject(entry.appProperties)
      ? Object.fromEntries(Object.entries(entry.appProperties)
          .filter((pair): pair is [string, string] => typeof pair[1] === 'string'))
      : undefined;
    return [{
      id: entry.id,
      name: entry.name,
      mimeType: entry.mimeType,
      ...(appProperties ? { appProperties } : {}),
    }];
  });
}

async function readJsonResponse(response: Response) {
  const text = await response.text();
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Google Drive returned an unreadable response.');
  }
  if (!response.ok) {
    const message = isObject(value) && isObject(value.error) &&
      typeof value.error.message === 'string' ? value.error.message : response.statusText;
    throw new Error(`Google Drive request failed (${response.status}): ${message}`);
  }
  return value;
}

async function acquireDriveAccessToken(firebaseEmail?: string | null) {
  if (Platform.OS !== 'android') {
    throw new Error('Google Drive backup is currently available only in the Android app.');
  }
  if (!appConstants.googleWebClientId.endsWith('.apps.googleusercontent.com') ||
      !appConstants.googleWebClientId.startsWith(`${appConstants.firebaseMessagingSenderId}-`)) {
    throw new Error('Google Drive backup is not configured. Set the Google Web client ID and rebuild the app.');
  }
  GoogleSignin.configure({
    webClientId: appConstants.googleWebClientId,
    scopes: [DRIVE_SCOPE],
  });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  // Reuse an existing Google session when possible; otherwise ask the user to pick an account.
  let user = GoogleSignin.getCurrentUser();
  if (!user) {
    const signIn = await GoogleSignin.signIn();
    if (signIn.type === 'cancelled') throw new Error('Google Drive access was cancelled.');
    user = signIn.data;
  }
  // Always request the Drive scope: it resolves immediately when already granted and
  // prompts for consent when the previous session was created without it.
  const granted = await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
  if (granted && granted.type === 'cancelled') throw new Error('Google Drive access was cancelled.');
  const accessToken = (await GoogleSignin.getTokens().catch(() => null))?.accessToken ?? '';
  const email = user.user?.email ?? '';
  if (!email) throw new Error('Google did not share the signed-in account details. Try again.');
  if (firebaseEmail && email.trim().toLowerCase() !== firebaseEmail.trim().toLowerCase()) {
    throw new Error('Choose the Google account that matches the email on your quiz account.');
  }
  if (!accessToken) throw new Error('Google did not provide Drive access. Try again.');
  return accessToken;
}

async function listDriveFiles(accessToken: string) {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      spaces: 'appDataFolder',
      pageSize: '1000',
      fields: FILE_FIELDS,
      q: "trashed = false",
    });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await fetch(`${DRIVE_API}/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const value = await readJsonResponse(response);
    files.push(...parseDriveFiles(value));
    const next = isObject(value) ? value.nextPageToken : undefined;
    pageToken = typeof next === 'string' ? next : undefined;
  } while (pageToken);
  return files;
}

async function uploadBatch(accessToken: string, batch: BackupBatchEnvelope) {
  const compressed = gzipSync(strToU8(JSON.stringify(batch)));
  const boundary = `myquiz-${newBatchId()}`;
  const metadata = JSON.stringify({
    name: `myquiz-backup-${batch.batchId}.json.gz`,
    mimeType: 'application/gzip',
    parents: ['appDataFolder'],
    appProperties: {
      ownerUid: batch.ownerUid,
      recordType: 'backup-batch',
      batchId: batch.batchId,
      schemaVersion: '1',
    },
  });
  const prefix = strToU8(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/gzip\r\nContent-Transfer-Encoding: binary\r\n\r\n`,
  );
  const suffix = strToU8(`\r\n--${boundary}--`);
  // React Native's Blob does not accept ArrayBuffer/TypedArray parts, but its fetch
  // implementation sends ArrayBufferView bodies natively, so upload the raw bytes directly.
  const body = concatBytes([prefix, compressed, suffix]);
  const response = await fetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,appProperties`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  const uploaded = await readJsonResponse(response);
  if (!isObject(uploaded) || typeof uploaded.id !== 'string' || uploaded.id.length === 0) {
    throw new Error('Google Drive did not confirm the uploaded backup file.');
  }
}

async function deleteDriveFile(accessToken: string, fileId: string) {
  const response = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (response.ok) return;
  const body = await response.text();
  let message = response.statusText;
  try {
    const value: unknown = JSON.parse(body);
    if (isObject(value) && isObject(value.error) && typeof value.error.message === 'string') {
      message = value.error.message;
    }
  } catch {
    if (body) message = body.slice(0, 300);
  }
  throw new Error(`Google Drive could not delete a backup (${response.status}): ${message}`);
}

async function downloadBatch(accessToken: string, file: DriveFile, ownerUid: string) {
  const response = await fetch(`${DRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Could not download a Drive backup (${response.status}): ${text.slice(0, 300)}`);
  }
  const compressed = new Uint8Array(await response.arrayBuffer());
  if (compressed.byteLength > MAX_BATCH_BYTES) {
    throw new Error(`Drive backup "${file.name}" is larger than the supported size.`);
  }
  let decoded: string;
  try {
    decoded = strFromU8(gunzipSync(compressed));
  } catch {
    throw new Error(`Drive backup "${file.name}" is corrupted or uses an unsupported format.`);
  }
  if (strToU8(decoded).length > MAX_BATCH_BYTES) {
    throw new Error(`Drive backup "${file.name}" expands beyond the supported size.`);
  }
  let value: unknown;
  try {
    value = JSON.parse(decoded);
  } catch {
    throw new Error(`Drive backup "${file.name}" contains invalid JSON.`);
  }
  const batch = parseBackupBatch(value, ownerUid);
  if (!batch || batch.batchId !== file.appProperties?.batchId) {
    throw new Error(`Drive backup "${file.name}" does not match the signed-in account.`);
  }
  return batch;
}

function remoteBatchMap(files: DriveFile[], ownerUid: string) {
  return new Map(files.flatMap((file) => {
    const properties = file.appProperties;
    if (properties?.ownerUid !== ownerUid || properties.recordType !== 'backup-batch' ||
        !properties.batchId) return [];
    return [[properties.batchId, file] as const];
  }));
}

function makeBatches(ownerUid: string, records: LocalQuizRecord[]) {
  const createdAt = new Date().toISOString();
  const batches: { batchId: string; createdAt: string; payloadJson: string }[] = [];
  let chunk: BackupRecordEnvelope[] = [];

  const flush = () => {
    if (!chunk.length) return;
    const batchId = newBatchId();
    const batch: BackupBatchEnvelope = {
      schemaVersion: 1,
      ownerUid,
      batchId,
      createdAt,
      records: chunk,
    };
    const payloadJson = JSON.stringify(batch);
    batches.push({ batchId, createdAt, payloadJson });
    chunk = [];
  };

  for (const record of records) {
    const envelope = createRecordEnvelope(ownerUid, record);
    const candidate = [...chunk, envelope];
    const candidateJson = JSON.stringify({
      schemaVersion: 1,
      ownerUid,
      batchId: 'batch-id-placeholder',
      createdAt,
      records: candidate,
    });
    if (strToU8(candidateJson).length > MAX_BATCH_BYTES && chunk.length) {
      flush();
    }
    const singleRecordSize = strToU8(JSON.stringify({
      schemaVersion: 1,
      ownerUid,
      batchId: 'batch-id-placeholder',
      createdAt,
      records: [envelope],
    })).length;
    if (singleRecordSize > MAX_BATCH_BYTES) {
      throw new Error(`Quiz record "${record.recordId}" is too large to back up.`);
    }
    chunk.push(envelope);
  }
  flush();
  return batches;
}

function batchFromPending(ownerUid: string, pending: { batchId: string; createdAt: string; payloadJson: string }) {
  let value: unknown;
  try {
    value = JSON.parse(pending.payloadJson);
  } catch {
    throw new Error('A pending Drive backup batch is corrupted.');
  }
  const batch = parseBackupBatch(value, ownerUid);
  if (!batch || batch.batchId !== pending.batchId) {
    throw new Error('A pending Drive backup batch does not match this account.');
  }
  return batch;
}

export async function backupQuizData(
  user: { id: string; email?: string | null },
  onProgress?: BackupProgress,
) {
  const accessToken = await acquireDriveAccessToken(user.email);
  const files = await listDriveFiles(accessToken);
  const remoteBatches = remoteBatchMap(files, user.id);
  await clearMissingBackedUpBatches(user.id, new Set(remoteBatches.keys()));
  const mockAttempts = await listMockTestAttempts(user.id);
  for (const attempt of mockAttempts) {
    await putLocalQuizRecord(user.id, createMockTestRecord(attempt));
  }
  let uploadedRecords = 0;
  let handledBatches = 0;
  const finishBatch = async (
    batchId: string,
    createdAt: string,
    payloadJson: string,
    records: number,
  ) => {
    const batch = batchFromPending(user.id, { batchId, createdAt, payloadJson });
    if (!remoteBatches.has(batch.batchId)) {
      await uploadBatch(accessToken, batch);
      remoteBatches.set(batch.batchId, {
        id: '',
        name: `myquiz-backup-${batch.batchId}.json.gz`,
        mimeType: 'application/gzip',
        appProperties: { ownerUid: user.id, recordType: 'backup-batch', batchId: batch.batchId },
      });
      uploadedRecords += records;
    }
    await completePendingBackupBatch(user.id, batch.batchId, payloadJson);
    handledBatches += 1;
  };

  const pendingBatches = await listPendingBackupBatches(user.id);
  for (let index = 0; index < pendingBatches.length; index += 1) {
    const pending = pendingBatches[index];
    const batch = batchFromPending(user.id, pending);
    await finishBatch(pending.batchId, pending.createdAt, pending.payloadJson, batch.records.length);
    onProgress?.(index + 1, pendingBatches.length, 'backup');
  }

  const unsynced = await listUnsyncedQuizRecords(user.id);
  const staged = makeBatches(user.id, unsynced);
  for (const pending of staged) await insertPendingBackupBatch(user.id, pending);
  const stagedBatches = await listPendingBackupBatches(user.id);
  for (let index = 0; index < stagedBatches.length; index += 1) {
    const pending = stagedBatches[index];
    const batch = batchFromPending(user.id, pending);
    await finishBatch(pending.batchId, pending.createdAt, pending.payloadJson, batch.records.length);
    onProgress?.(index + 1, stagedBatches.length, 'backup');
  }

  return { uploadedRecords, uploadedBatches: handledBatches };
}

export async function restoreQuizData(
  user: { id: string; email?: string | null },
  onProgress?: BackupProgress,
) {
  const accessToken = await acquireDriveAccessToken(user.email);
  const files = await listDriveFiles(accessToken);
  const remoteBatches = [...remoteBatchMap(files, user.id).values()];
  if (remoteBatches.length === 0) return { restoredRecords: 0, batches: 0 };

  const currentRecords = await listLocalQuizRecords(user.id);
  const currentByKey = new Map<string, LocalQuizRecord>(currentRecords.map((record) =>
    [`${record.recordType}:${record.recordId}`, record]));
  let restoredRecords = 0;
  for (let index = 0; index < remoteBatches.length; index += 1) {
    const file = remoteBatches[index];
    const batch = await downloadBatch(accessToken, file, user.id);
    for (const envelope of batch.records) {
      const record = parseBackupRecord(envelope, user.id);
      if (!record) throw new Error(`Drive backup "${file.name}" contains an invalid quiz record.`);
      const key = `${record.recordType}:${record.recordId}`;
      const existing = currentByKey.get(key);
      if (shouldMergeBackupRecord(existing ?? null, record)) {
        await putLocalQuizRecord(user.id, record, batch.batchId);
        currentByKey.set(key, record);
        restoredRecords += 1;
      } else if (existing && record.updatedAt === existing.updatedAt) {
        await putLocalQuizRecord(user.id, record, batch.batchId);
      }
    }
    onProgress?.(index + 1, remoteBatches.length, 'restore');
  }
  return { restoredRecords, batches: remoteBatches.length };
}

export async function clearDriveBackupData(
  user: { id: string; email?: string | null },
  onProgress?: (complete: number, total: number) => void,
) {
  const accessToken = await acquireDriveAccessToken(user.email);
  const files = await listDriveFiles(accessToken);
  const backupFiles = files.filter((file) =>
    file.appProperties?.ownerUid === user.id &&
    file.appProperties.recordType === 'backup-batch');
  const failures: string[] = [];
  for (let index = 0; index < backupFiles.length; index += 1) {
    const file = backupFiles[index];
    try {
      await deleteDriveFile(accessToken, file.id);
    } catch (error) {
      failures.push(`${file.name}: ${error instanceof Error ? error.message : 'Unknown deletion error.'}`);
    }
    onProgress?.(index + 1, backupFiles.length);
  }
  if (failures.length) {
    const deleted = backupFiles.length - failures.length;
    throw new Error(
      `Cleared ${deleted} of ${backupFiles.length} Google Drive backup files. ` +
      `Could not delete: ${failures.slice(0, 3).join('; ')}${
        failures.length > 3 ? `; and ${failures.length - 3} more` : ''
      }. Retry Clear Backup Data to finish.`,
    );
  }
  try {
    await resetDriveBackupState(user.id);
  } catch (error) {
    throw new Error(
      `Drive backups were deleted, but local backup status could not be reset: ${
        error instanceof Error ? error.message : 'Local storage is unavailable.'
      }`,
    );
  }
  return { deletedFiles: backupFiles.length };
}

