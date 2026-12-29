import { getBindings } from '../config/env.ts';
import type { PrivateBucket } from '../types/platform';
import { errors } from '../utils/errors.ts';
import { signBookAssetKey, validateBookObjectKey } from '../utils/media.ts';

const maxManifestBytes = 1024 * 1024;
const maxQuestionBytes = 20 * 1024 * 1024;
const subjects = {
  PHYSICS: 'Physics',
  CHEMISTRY: 'Chemistry',
  MATHEMATICS: 'Mathematics',
  BIOLOGY: 'Biology',
} as const;
type StudySubject = keyof typeof subjects;

interface StudyChapter {
  id: string;
  title: string;
  folder: string;
  json: string;
  pdf: string;
  questionCount: number;
}

interface StudyBook {
  id: string;
  title: string;
  subject: StudySubject;
  chapters: StudyChapter[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bucket(): PrivateBucket {
  const books = getBindings().ALL_BOOKS_BUCKET;
  if (!books) throw errors.serviceUnavailable('The study library bucket is not configured.');
  return books;
}

const examFolders: Record<string, string> = {
  'jee-mains': 'JEE',
  'jee-advance': 'JEE',
  bitsat: 'JEE',
  neet: 'NEET',
  aiims: 'NEET',
};

export function examDataRoot(examId: string): string {
  const folder = examFolders[examId];
  if (!folder) throw errors.badRequest('Choose a supported exam for the study library.');
  return `All_Exam_Data/${folder}/`;
}

// Book folders are named like "Physics_DC_Pandey" or "Chemistry_NCERT": the
// folder prefix is the most reliable subject signal, then title/declared subject.
const subjectPrefixes: Array<[RegExp, StudySubject]> = [
  [/^physics(?:[_\s-]|$)/i, 'PHYSICS'],
  [/^chemistry(?:[_\s-]|$)/i, 'CHEMISTRY'],
  [/^(?:maths|mathematics)(?:[_\s-]|$)/i, 'MATHEMATICS'],
  [/^(?:biology|bio)(?:[_\s-]|$)/i, 'BIOLOGY'],
];

function inferSubject(bookId: string, title: string, declaredSubject?: unknown): StudySubject | null {
  const declared = typeof declaredSubject === 'string' ? declaredSubject : '';
  for (const [pattern, subject] of subjectPrefixes) {
    if (pattern.test(bookId)) return subject;
  }
  const haystack = `${title} ${declared}`.replace(/[_-]+/g, ' ');
  for (const [pattern, subject] of subjectPrefixes) {
    if (pattern.test(haystack)) return subject;
  }
  const value = haystack.toLowerCase();
  if (/\b(bio|biology|botany|zoology)\b/.test(value)) return 'BIOLOGY';
  if (/\b(chem|chemistry|organic|inorganic)\b/.test(value)) return 'CHEMISTRY';
  if (/\b(math|mathematics|algebra|calculus)\b/.test(value)) return 'MATHEMATICS';
  if (/\b(physics|mechanics|electromagnetism)\b/.test(value)) return 'PHYSICS';
  return null;
}

async function readJsonObject(store: PrivateBucket, key: string, maxBytes: number): Promise<unknown> {
  validateBookObjectKey(key);
  let object;
  try {
    object = await store.get(key);
  } catch {
    throw errors.serviceUnavailable('Unable to load study material from Cloudflare storage.');
  }
  if (!object) throw errors.notFound('This study material has not been uploaded yet.');
  if (object.size < 1 || object.size > maxBytes) {
    throw errors.serviceUnavailable('Study material is empty or exceeds the supported size.');
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await object.arrayBuffer()));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw errors.serviceUnavailable('Study storage returned invalid JSON.');
    }
    throw errors.serviceUnavailable('Unable to read study material from Cloudflare storage.');
  }
}

function deriveBookTitle(bookId: string): string {
  return bookId
    .replace(/[_-]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function declaredSubject(value: unknown): StudySubject | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'physics') return 'PHYSICS';
  if (normalized === 'chemistry') return 'CHEMISTRY';
  if (normalized === 'maths' || normalized === 'mathematics') return 'MATHEMATICS';
  if (normalized === 'biology' || normalized === 'bio') return 'BIOLOGY';
  return null;
}

function parseBook(bookId: string, value: unknown): StudyBook | null {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(bookId) || !isObject(value) ||
      !Array.isArray(value.chapters) || value.chapters.length > 500) return null;
  const title = typeof value.title === 'string' && value.title.length >= 1 && value.title.length <= 200
    ? value.title
    : deriveBookTitle(bookId);
  const subject = inferSubject(bookId, title, value.subject) ?? declaredSubject(value.subject);
  if (!subject) return null;

  const chapters: StudyChapter[] = [];
  for (const raw of value.chapters) {
    if (!isObject(raw) || typeof raw.id !== 'string' || !/^[a-z0-9-]{1,100}$/.test(raw.id) ||
        typeof raw.title !== 'string' || raw.title.length < 1 || raw.title.length > 200 ||
        typeof raw.folder !== 'string' || !/^[A-Za-z0-9_.-]{1,150}$/.test(raw.folder) ||
        raw.folder === '.' || raw.folder === '..' ||
        typeof raw.json !== 'string' || !/^[A-Za-z0-9_.-]{1,150}(?:\/[A-Za-z0-9_.-]{1,150})?\.json$/i.test(raw.json) ||
        typeof raw.pdf !== 'string' || raw.pdf.length < 1 || raw.pdf.length > 500) return null;
    chapters.push({ id: raw.id, title: raw.title, folder: raw.folder, json: raw.json, pdf: raw.pdf, questionCount: 0 });
  }
  return {
    id: bookId,
    title,
    subject,
    chapters,
  };
}

async function getBook(store: PrivateBucket, root: string, bookId: string): Promise<StudyBook> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(bookId)) throw errors.badRequest('Invalid study book.');
  const value = await readJsonObject(store, `${root}${bookId}/index.json`, maxManifestBytes);
  const book = parseBook(bookId, value);
  if (!book) {
    throw errors.serviceUnavailable('The study book index is invalid or does not declare a supported subject.');
  }
  return book;
}

function countStudyQuestions(value: unknown): number {
  if (Array.isArray(value)) return value.reduce((count, item) => count + countStudyQuestions(item), 0);
  if (!isObject(value)) return 0;
  if (typeof value.question === 'string') return 1;
  let count = 0;
  for (const item of Object.values(value)) count += countStudyQuestions(item);
  return count;
}

async function countChapterQuestions(
  store: PrivateBucket,
  root: string,
  book: StudyBook,
  chapter: StudyChapter,
): Promise<number> {
  const bookRoot = `${root}${book.id}/`;
  const chapterRoot = `${bookRoot}${chapter.folder}/`;
  const key = resolveAssetKey(chapter.json, bookRoot, chapterRoot);
  const raw = await readJsonObject(store, key, maxQuestionBytes);
  if (!isObject(raw) || !isObject(raw.sections)) {
    throw errors.serviceUnavailable('This chapter exercise file has an invalid format.');
  }
  return countStudyQuestions(raw.sections);
}

export async function getStudyLibrary(examId: string, subjectId?: string) {
  if (subjectId && !Object.prototype.hasOwnProperty.call(subjects, subjectId)) {
    throw errors.badRequest('Choose a valid subject for the study library.');
  }
  const subjectsForExam: StudySubject[] = examId === 'neet' || examId === 'aiims'
    ? ['CHEMISTRY', 'PHYSICS', 'BIOLOGY']
    : ['CHEMISTRY', 'PHYSICS', 'MATHEMATICS'];
  const root = examDataRoot(examId);
  const store = bucket();
  let cursor: string | undefined;
  const manifestIds = new Set<string>();
  for (let page = 0; page < 10; page += 1) {
    let result;
    try {
      result = await store.list({ prefix: root, limit: 1000, ...(cursor ? { cursor } : {}) });
    } catch {
      throw errors.serviceUnavailable('Unable to list books from Cloudflare storage.');
    }
    for (const object of result.objects) {
      const match = new RegExp(`^${root}([A-Za-z0-9_-]{1,100})/index\\.json$`, 'i').exec(object.key);
      if (match) manifestIds.add(match[1]);
    }
    if (!result.truncated) break;
    if (!result.cursor || result.cursor === cursor || page === 9) {
      throw errors.serviceUnavailable('The study library contains more books than the supported listing limit.');
    }
    cursor = result.cursor;
  }

  const books = await Promise.all([...manifestIds].map((id) => getBook(store, root, id)));
  const selectedBooks = books.filter((book) => !subjectId || book.subject === subjectId);
  const chaptersToCount = selectedBooks.flatMap((book) =>
    book.chapters.map((chapter) => ({ book, chapter })));
  for (let index = 0; index < chaptersToCount.length; index += 4) {
    await Promise.all(chaptersToCount.slice(index, index + 4).map(async ({ book, chapter }) => {
      chapter.questionCount = await countChapterQuestions(store, root, book, chapter);
    }));
  }
  return {
    examId,
    subjects: subjectsForExam.map((id) => ({
      id,
      title: subjects[id],
      books: books.filter((book): book is StudyBook => book?.subject === id),
    })),
  };
}

async function getChapter(examId: string, bookId: string, chapterId: string) {
  const store = bucket();
  const root = examDataRoot(examId);
  const book = await getBook(store, root, bookId);
  const chapter = book.chapters.find((entry) => entry.id === chapterId);
  if (!chapter) throw errors.notFound('This study chapter was not found.');
  return { store, root, book, chapter };
}

// Chapter manifests may store asset references either as full public R2 URLs
// (https://<bucket>.r2.cloudflarestorage.com/All_Exam_Data/...) or as paths
// relative to the book folder. Both resolve to the same storage key.
function resolveAssetKey(value: string, bookRoot: string, chapterRoot: string): string {
  const normalized = value.replace(/\\/g, '/').trim();
  if (/^https?:\/\//i.test(normalized)) {
    try {
      const url = new URL(normalized);
      const path = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (path) return validateBookObjectKey(path);
    } catch {
      // Fall through to the relative-path handling below.
    }
  }
  const relative = normalized.split('/').filter(Boolean).join('/');
  if (!relative) throw errors.serviceUnavailable('Chapter data contains an invalid asset path.');
  // Some manifests prefix the chapter folder to the asset path (e.g.
  // "Basic_Mathematics/Basic_Mathematics.json"); others are relative to the
  // chapter folder. Anchor on the book root when the folder is already present.
  const folder = chapterRoot.slice(bookRoot.length, -1);
  const base = folder && relative === folder || relative.startsWith(`${folder}/`)
    ? bookRoot
    : chapterRoot;
  return validateBookObjectKey(`${base}${relative}`);
}

export async function getStudyChapter(examId: string, bookId: string, chapterId: string, requestOrigin?: string) {
  const { store, root, book, chapter } = await getChapter(examId, bookId, chapterId);
    const bookRoot = `${root}${book.id}/`;
    const chapterRoot = `${bookRoot}${chapter.folder}/`;
    const key = resolveAssetKey(chapter.json, bookRoot, chapterRoot);
  const raw = await readJsonObject(store, key, maxQuestionBytes);
  if (!isObject(raw) || !isObject(raw.sections)) {
    throw errors.serviceUnavailable('This chapter exercise file has an invalid format.');
  }

  const bindings = getBindings();
  const origin = bindings.ENVIRONMENT === 'development' && requestOrigin
    ? requestOrigin
    : bindings.SERVER_URL;
  async function signImage(value: unknown, parentKey?: string): Promise<unknown> {
    if (typeof value === 'string' && (parentKey === 'src' || parentKey === 'image')) {
      if (/^data:/i.test(value)) {
        throw errors.serviceUnavailable('Chapter data contains an unsupported image URL.');
      }
        const imageKey = resolveAssetKey(value, bookRoot, chapterRoot);
      if (!/\.(png|jpe?g|webp|gif|avif)$/i.test(imageKey)) {
        throw errors.serviceUnavailable('Chapter data contains an unsupported image.');
      }
      return signBookAssetKey(imageKey, origin, bindings.ASSET_SIGNING_SECRET);
    }
    if (Array.isArray(value)) return Promise.all(value.map((item) => signImage(item, parentKey)));
    if (isObject(value)) {
      return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([name, child]) =>
        [name, await signImage(child, name)])));
    }
    return value;
  }

  return {
    book: { id: book.id, title: book.title },
    chapter: { id: chapter.id, title: chapter.title },
    sections: await signImage(raw.sections) as Record<string, unknown>,
  };
}

export async function getStudyChapterPdf(examId: string, bookId: string, chapterId: string, requestOrigin?: string) {
  const { store, root, book, chapter } = await getChapter(examId, bookId, chapterId);
    const key = resolveAssetKey(chapter.pdf, `${root}${book.id}/`, `${root}${book.id}/${chapter.folder}/`);
  let metadata;
  try {
    metadata = await store.head(key);
  } catch {
    throw errors.serviceUnavailable('Unable to check the chapter PDF in Cloudflare storage.');
  }
  if (!metadata) throw errors.notFound('This chapter PDF is not available in Cloudflare storage.');
  if (metadata.size < 1 || metadata.size > 100 * 1024 * 1024) {
    throw errors.serviceUnavailable('This chapter PDF is empty or exceeds the supported size.');
  }
  const bindings = getBindings();
  const origin = bindings.ENVIRONMENT === 'development' && requestOrigin
    ? requestOrigin
    : bindings.SERVER_URL;
  const filename = key.split('/').pop() ?? chapter.pdf;
  return {
    title: chapter.title,
    filename,
    url: await signBookAssetKey(key, origin, bindings.ASSET_SIGNING_SECRET, Date.now(), 3600),
  };
}
