import { getBindings } from '../config/env.ts';
import { errors } from '../utils/errors.ts';
import { validateDataObjectKey } from '../utils/media.ts';
import { createSignedPdfUrl, getR2JsonObject } from './r2-storage.service.ts';

const subjects = {
  CHEMISTRY: 'Chemistry',
  PHYSICS: 'Physics',
  MATHEMATICS: 'Mathematics',
  BIOLOGY: 'Biology',
} as const;
const storageFolders = {
  CHEMISTRY: 'Chemistry',
  PHYSICS: 'physics',
  MATHEMATICS: 'maths',
  BIOLOGY: 'biology',
} as const;
type NcertExerciseSubject = keyof typeof subjects;
type NcertClassLevel = '11' | '12';
const indexCache = new Map<string, { value: NcertExerciseIndex; expiresAt: number }>();

interface NcertExerciseChapter {
  code: string;
  title: string;
  jsonFile: string;
  pdfFile: string;
  pdfAvailable: boolean;
  questionCount: number;
}

interface NcertExerciseIndex {
  subject: NcertExerciseSubject;
  title: string;
  classes: {
    classLevel: NcertClassLevel;
    chapters: NcertExerciseChapter[];
  }[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSubject(value: string): NcertExerciseSubject {
  if (Object.hasOwn(subjects, value)) return value as NcertExerciseSubject;
  throw errors.notFound('NCERT subject not found.');
}

function parseClassLevel(value: string): NcertClassLevel {
  if (value === '11' || value === '12') return value;
  throw errors.badRequest('Choose class 11 or class 12.');
}

function chapterPrefix(subject: NcertExerciseSubject, classLevel: NcertClassLevel) {
  return `NCERT_Data/NCERT_Exercise_Questions/${storageFolders[subject]}/class-${classLevel}/`;
}

async function listObjects(prefix: string) {
  const bucket = getBindings().CONTENT_BUCKET;
  const objects: { key: string; size: number }[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < 5; page += 1) {
    let result;
    try {
      result = await bucket.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    } catch {
      throw errors.serviceUnavailable('Unable to list NCERT books from Cloudflare storage.');
    }
    objects.push(...result.objects.map(({ key, size }) => ({ key, size })));
    if (!result.truncated) return objects;
    if (!result.cursor || result.cursor === cursor) {
      throw errors.serviceUnavailable('Cloudflare storage returned an incomplete NCERT listing.');
    }
    cursor = result.cursor;
  }
  throw errors.serviceUnavailable('NCERT books exceed the supported listing limit.');
}

async function getClassChapters(
  subject: NcertExerciseSubject,
  classLevel: NcertClassLevel,
): Promise<NcertExerciseChapter[]> {
  const prefix = chapterPrefix(subject, classLevel);
  const objects = await listObjects(prefix);
  const jsonFiles = new Map<string, string>();
  const pdfFiles = new Set<string>();

  for (const object of objects) {
    const name = object.key.slice(prefix.length);
    const jsonMatch = /^(chapter-\d{1,3})\.json$/i.exec(name);
    const pdfMatch = /^(chapter-\d{1,3})\.pdf$/i.exec(name);
    if (jsonMatch && Number.isSafeInteger(object.size) && object.size > 0) {
      jsonFiles.set(jsonMatch[1].toLowerCase(), object.key);
    } else if (pdfMatch && Number.isSafeInteger(object.size) && object.size > 0) {
      pdfFiles.add(pdfMatch[1].toLowerCase());
    }
  }

  const chapters = await Promise.all([...jsonFiles.entries()].map(async ([chapterId, key]) => {
    const file = key.slice(prefix.length);
    const raw = await getR2JsonObject(key, 20 * 1024 * 1024);
    if (!isRecord(raw) || !Array.isArray(raw.questions) ||
        typeof raw.chapter_name !== 'string' || !raw.chapter_name.trim() ||
        raw.class_number !== Number(classLevel)) {
      throw errors.serviceUnavailable('Data storage returned an invalid NCERT exercise chapter.');
    }
    const number = Number(chapterId.slice('chapter-'.length));
    if (!Number.isSafeInteger(number) || raw.chapter_number !== number) {
      throw errors.serviceUnavailable('NCERT chapter metadata does not match its file name.');
    }

    return {
      code: `CH-${String(number).padStart(2, '0')}`,
      title: raw.chapter_name,
      jsonFile: file,
      pdfFile: `${chapterId}.pdf`,
      pdfAvailable: pdfFiles.has(chapterId),
      questionCount: raw.questions.length,
      chapterId,
    };
  }));
  return chapters
    .sort((first, second) => first.code.localeCompare(second.code, undefined, { numeric: true }))
    .map(({ chapterId: _chapterId, ...chapter }) => chapter);
}

export async function getNcertExerciseIndex(subjectValue: string, bypassCache = false) {
  const subject = parseSubject(subjectValue);
  const cached = indexCache.get(subject);
  if (!bypassCache && cached && cached.expiresAt > Date.now()) return cached.value;

  const value: NcertExerciseIndex = {
    subject,
    title: subjects[subject],
    classes: await Promise.all((['11', '12'] as const).map(async (classLevel) => ({
      classLevel,
      chapters: await getClassChapters(subject, classLevel),
    }))),
  };
  indexCache.set(subject, { value, expiresAt: Date.now() + 5 * 60 * 1000 });
  return value;
}

export async function getNcertExerciseQuestion(
  subjectValue: string,
  classValue: string,
  file: string,
  page: number,
) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 100_000) {
    throw errors.badRequest('Invalid NCERT question page.');
  }
  if (!/^chapter-\d{1,3}\.json$/i.test(file)) {
    throw errors.badRequest('Invalid NCERT chapter file.');
  }

  const subject = parseSubject(subjectValue);
  const classLevel = parseClassLevel(classValue);
  const catalog = await getNcertExerciseIndex(subject);
  const chapter = catalog.classes.find((entry) => entry.classLevel === classLevel)?.chapters
    .find((entry) => entry.jsonFile.toLowerCase() === file.toLowerCase());
  if (!chapter) throw errors.notFound('NCERT exercise chapter is not available.');

  const key = `${chapterPrefix(subject, classLevel)}${chapter.jsonFile}`;
  const raw = await getR2JsonObject(key, 20 * 1024 * 1024);
  if (!isRecord(raw) || !Array.isArray(raw.questions)) {
    throw errors.serviceUnavailable('Data storage returned an invalid NCERT exercise chapter.');
  }
  if (page > raw.questions.length) throw errors.notFound('NCERT question not found.');
  const question = raw.questions[page - 1];
  if (!isRecord(question) ||
      (typeof question.number !== 'string' && typeof question.number !== 'number') ||
      typeof question.question_html !== 'string' || typeof question.solution_html !== 'string') {
    throw errors.serviceUnavailable('Data storage returned an invalid NCERT question.');
  }

  return {
    question,
    page,
    total: raw.questions.length,
    hasMore: page < raw.questions.length,
  };
}

export async function getNcertExercisePdf(
  subjectValue: string,
  classValue: string,
  file: string,
  requestOrigin?: string,
) {
  if (!/^chapter-\d{1,3}\.pdf$/i.test(file)) {
    throw errors.badRequest('Invalid NCERT PDF file.');
  }
  const subject = parseSubject(subjectValue);
  const classLevel = parseClassLevel(classValue);
  const chapterId = file.slice(0, -'.pdf'.length).toLowerCase();
  const catalog = await getNcertExerciseIndex(subject);
  const chapter = catalog.classes.find((entry) => entry.classLevel === classLevel)?.chapters
    .find((entry) => entry.pdfFile.toLowerCase() === file.toLowerCase());
  if (!chapter || !chapter.pdfAvailable) {
    throw errors.notFound('This NCERT PDF is not available in Cloudflare storage.');
  }
  const key = validateDataObjectKey(`${chapterPrefix(subject, classLevel)}${chapterId}.pdf`);
  let metadata;
  try {
    metadata = await getBindings().CONTENT_BUCKET.head(key);
  } catch {
    throw errors.serviceUnavailable('Unable to check the NCERT PDF in Cloudflare storage.');
  }
  if (!metadata) throw errors.notFound('This NCERT PDF is not available in Cloudflare storage.');
  if (metadata.size < 1 || metadata.size > 100 * 1024 * 1024) {
    throw errors.serviceUnavailable('This NCERT PDF is empty or exceeds the supported size.');
  }

  return {
    title: chapter.title,
    filename: chapter.pdfFile,
    url: await createSignedPdfUrl(key, 3600, requestOrigin),
  };
}
