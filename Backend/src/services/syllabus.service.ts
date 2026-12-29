import { getBindings } from '../config/env';
import { errors } from '../utils/errors';
import { validateDataObjectKey } from '../utils/media';
import { createSignedPdfUrl } from './r2-storage.service';

const syllabusPrefix = 'Syllabus/';

export interface SyllabusPdf {
  key: string;
  title: string;
  size: number;
}

export async function getSyllabusIndex(): Promise<{ files: SyllabusPdf[] }> {
  const bucket = getBindings().CONTENT_BUCKET;
  const files: SyllabusPdf[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < 5; page += 1) {
    let result;
    try {
      result = await bucket.list({ prefix: syllabusPrefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    } catch {
      throw errors.serviceUnavailable('Unable to list syllabus PDFs from Cloudflare storage.');
    }

    for (const object of result.objects) {
      const remainder = object.key.slice(syllabusPrefix.length);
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
      files.sort((first, second) => first.title.localeCompare(second.title, undefined, { numeric: true }));
      return { files };
    }
    if (!result.cursor || result.cursor === cursor) {
      throw errors.serviceUnavailable('Cloudflare storage returned an incomplete syllabus listing.');
    }
    cursor = result.cursor;
  }

  throw errors.serviceUnavailable('Syllabus folder contains more files than the supported listing limit.');
}

export async function getSyllabusPdfUrl(
  key: string,
  requestOrigin?: string,
): Promise<{ title: string; url: string }> {
  if (!key.startsWith(syllabusPrefix) || !/^[^/]+\.pdf$/i.test(key.slice(syllabusPrefix.length))) {
    throw errors.badRequest('Invalid syllabus PDF path.');
  }
  validateDataObjectKey(key);

  let metadata;
  try {
    metadata = await getBindings().CONTENT_BUCKET.head(key);
  } catch {
    throw errors.serviceUnavailable('Unable to check the syllabus PDF in Cloudflare storage.');
  }
  if (!metadata) throw errors.notFound('This syllabus PDF is not available in Cloudflare storage.');
  if (metadata.size < 1 || metadata.size > 100 * 1024 * 1024) {
    throw errors.serviceUnavailable('This syllabus PDF is empty or exceeds the supported size.');
  }

  return {
    title: key.slice(syllabusPrefix.length).replace(/\.pdf$/i, ''),
    url: await createSignedPdfUrl(key, 3600, requestOrigin),
  };
}
