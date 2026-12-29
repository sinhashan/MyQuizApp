import { getBindings } from '../config/env';
import { errors } from '../utils/errors';
import { validateDataObjectKey } from '../utils/media';
import { createSignedPdfUrl } from './r2-storage.service';

export const notesSubjects = [
  { id: 'PHYSICS', title: 'Physics', description: 'Concepts, derivations, and chapter notes' },
  { id: 'CHEMISTRY', title: 'Chemistry', description: 'Reactions, concepts, and chapter notes' },
  { id: 'MATHEMATICS', title: 'Mathematics', description: 'Methods, examples, and chapter notes' },
  { id: 'BIOLOGY', title: 'Biology', description: 'Diagrams, concepts, and chapter notes' },
] as const;

export type NotesSubjectId = (typeof notesSubjects)[number]['id'];

export interface NotesPdf {
  key: string;
  title: string;
  size: number;
}

function isNotesSubject(value: string): value is NotesSubjectId {
  return notesSubjects.some((subject) => subject.id === value);
}

export async function getNotesSubjectIndex(subjectId: string): Promise<{
  subject: NotesSubjectId;
  title: string;
  files: NotesPdf[];
}> {
  if (!isNotesSubject(subjectId)) throw errors.notFound('Notes subject not found.');

  const prefix = `Phy_Chem_Math_Bio_Notes/${subjectId}/`;
  const bucket = getBindings().CONTENT_BUCKET;
  const files: NotesPdf[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    let result;
    try {
      result = await bucket.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    } catch {
      throw errors.serviceUnavailable('Unable to list notes from Cloudflare storage.');
    }

    for (const object of result.objects) {
      const remainder = object.key.slice(prefix.length);
      if (!/^[^/]+\.pdf$/i.test(remainder) || !Number.isSafeInteger(object.size) || object.size < 1) continue;
      try {
        validateDataObjectKey(object.key);
      } catch {
        continue;
      }
      files.push({
        key: object.key,
        title: remainder.replace(/\.pdf$/i, ''),
        size: object.size,
      });
    }

    if (!result.truncated) {
      const definition = notesSubjects.find((item) => item.id === subjectId)!;
      files.sort((first, second) => first.title.localeCompare(second.title, undefined, { numeric: true }));
      return { subject: subjectId, title: definition.title, files };
    }
    if (!result.cursor || result.cursor === cursor) {
      throw errors.serviceUnavailable('Cloudflare storage returned an incomplete notes listing.');
    }
    cursor = result.cursor;
  }

  throw errors.serviceUnavailable('Notes subject contains more files than the supported listing limit.');
}

export async function getNotesPdfUrl(subjectId: string, key: string, requestOrigin?: string): Promise<{
  title: string;
  url: string;
}> {
  if (!isNotesSubject(subjectId)) throw errors.notFound('Notes subject not found.');
  const prefix = `Phy_Chem_Math_Bio_Notes/${subjectId}/`;
  if (!key.startsWith(prefix) || !/^[^/]+\.pdf$/i.test(key.slice(prefix.length))) {
    throw errors.badRequest('Invalid notes file path.');
  }
  validateDataObjectKey(key);

  let metadata;
  try {
    metadata = await getBindings().CONTENT_BUCKET.head(key);
  } catch {
    throw errors.serviceUnavailable('Unable to check the notes file in Cloudflare storage.');
  }
  if (!metadata) throw errors.notFound('This notes PDF is not available in Cloudflare storage.');
  if (metadata.size < 1 || metadata.size > 100 * 1024 * 1024) {
    throw errors.serviceUnavailable('This notes PDF is empty or exceeds the supported size.');
  }

  return {
    title: key.slice(prefix.length).replace(/\.pdf$/i, ''),
    url: await createSignedPdfUrl(key, 3600, requestOrigin),
  };
}
