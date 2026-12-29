import { z } from 'zod';

import { errors } from '../utils/errors';
import { getQuestionPage, type QuestionPageOptions } from '../utils/question-page';
import { createSignedImageUrl, getR2JsonObject, signPrivateImageUrls } from './r2-storage.service';

const cacheDurationMs = 5 * 60 * 1000;

const cbseChapterSchema = z.object({
  id: z.string(),
  title: z.string(),
  localFolder: z.string(),
  questionsCount: z.number().nonnegative(),
  imagesCount: z.number().nonnegative().optional(),
  communitySolutionsCount: z.number().nonnegative().optional(),
});

const cbseSubjectSchema = z.object({
  id: z.string(),
  title: z.string(),
  localFolder: z.string(),
  summary: z.object({
    years: z.string().optional(),
    papersCount: z.number().nonnegative().optional(),
    questionsCount: z.number().nonnegative().optional(),
    icon: z.string().optional(),
  }),
  chapters: z.array(cbseChapterSchema),
});

const cbseIndexSchema = z.object({
  generatedAt: z.string().optional(),
  totals: z.record(z.string(), z.number().nonnegative()).optional(),
  subjects: z.array(cbseSubjectSchema),
});

const formulaTopicSchema = z.object({
  topic: z.string(),
  topic_name: z.string(),
  topic_title: z.string(),
  data_file: z.string(),
  total_images: z.number().int().nonnegative(),
});

const formulaChapterSchema = z.object({
  chapter: z.string(),
  chapter_name: z.string(),
  chapter_title: z.string(),
  topics: z.array(formulaTopicSchema),
});

const formulaSubjectSchema = z.object({
  subject: z.string(),
  subject_name: z.string(),
  chapters: z.array(formulaChapterSchema),
});

const formulaCatalogSchema = z.object({
  totals: z.object({
    subjects: z.number().nonnegative(),
    chapters: z.number().nonnegative(),
    topics: z.number().nonnegative(),
    images: z.number().nonnegative(),
  }),
  subjects: z.array(formulaSubjectSchema),
});

const ncertChapterSchema = z.object({
  title: z.string().min(1),
  json: z.string().regex(/^[A-Za-z0-9_-]+\.json$/),
  question_count: z.number().int().nonnegative().optional(),
  kind: z.string().optional(),
  status: z.string().optional(),
}).passthrough();

const ncertIndexSchema = z.object({
  title: z.string().min(1),
  subject: z.string().min(1),
  class_level: z.enum(['XI', 'XII']),
  chapters: z.array(ncertChapterSchema),
}).passthrough();

const ncertChapterDataSchema = z.object({
  sections: z.array(z.object({
    question_order: z.array(z.string()).optional(),
    questions_by_type: z.record(
      z.string(),
      z.array(z.record(z.string(), z.unknown())),
    ).optional(),
  }).passthrough()),
}).passthrough();

const ncertBooks = [
  { id: 'Biology_XI', subject: 'Biology', classLevel: 'XI' },
  { id: 'Biology_XII', subject: 'Biology', classLevel: 'XII' },
  { id: 'Chemistry_XI', subject: 'Chemistry', classLevel: 'XI' },
  { id: 'Chemistry_XII', subject: 'Chemistry', classLevel: 'XII' },
  { id: 'Mathematics_XI', subject: 'Mathematics', classLevel: 'XI' },
  { id: 'Mathematics_XII', subject: 'Mathematics', classLevel: 'XII' },
  { id: 'Physics_XI', subject: 'Physics', classLevel: 'XI' },
  { id: 'Physics_XII', subject: 'Physics', classLevel: 'XII' },
] as const;
const ncertImageSrcPattern = /(\bsrc\s*=\s*)(["'])([^"']+)\2/gi;

export type CbseIndex = z.infer<typeof cbseIndexSchema>;
export type FormulaCatalog = z.infer<typeof formulaCatalogSchema>;
export interface NcertChapter {
  title: string;
  file: string;
  questionCount: number;
  kind: string;
}
export interface NcertBook {
  id: (typeof ncertBooks)[number]['id'];
  title: string;
  subject: string;
  classLevel: 'XI' | 'XII';
  chapterCount: number;
  questionCount: number;
  chapters: NcertChapter[];
}
export interface NcertQuestionPage {
  questions: Record<string, unknown>[];
  page: number;
  pageSize: 1;
  total: number;
  hasMore: boolean;
}

const collegeIndexEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  type: z.enum(['GFTI', 'IIEST', 'IIIT', 'IIT', 'NIT']),
  name: z.string().min(1),
  short_name: z.string().nullable().optional(),
  state: z.string().optional(),
  established: z.number().optional(),
  total_seats: z.number().optional(),
  cutoff_years: z.array(z.string().regex(/^\d{4}$/)),
  path: z.string().min(1).max(200),
}).passthrough();

const collegeIndexSchema = z.array(collegeIndexEntrySchema);
const cutoffRowSchema = z.object({
  course: z.string().optional(),
  quota: z.string().optional(),
  branch: z.string().min(1),
  opening_rank: z.union([z.number(), z.string()]).nullable().optional(),
  closing_rank: z.union([z.number(), z.string()]).nullable().optional(),
}).passthrough();
const cutoffYearSchema = z.object({
  notes: z.array(z.string()).optional(),
  data: z.array(z.object({
    category: z.string().min(1),
    category_code: z.string().optional(),
    seat_pool: z.string().min(1),
    seat_pool_code: z.string().optional(),
    rounds: z.array(z.object({
      round: z.string().min(1),
      rows: z.array(cutoffRowSchema),
    }).passthrough()),
  }).passthrough()),
}).passthrough();
const collegeFileSchema = z.object({
  id: z.string(),
  cutoffs: z.record(z.string(), z.unknown()),
}).passthrough();

export type CollegeIndex = z.infer<typeof collegeIndexSchema>;
export type CollegeCutoffResponse = {
  collegeId: string;
  year: string;
  notes: string[];
  data: z.infer<typeof cutoffYearSchema>['data'];
};

const cache = new Map<string, { expiresAt: number; value: unknown }>();

async function getCachedJson<T>(
  cacheKey: string,
  objectKey: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value as T;

  const raw = await getR2JsonObject(objectKey, 2 * 1024 * 1024);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw errors.serviceUnavailable('Data storage returned an invalid catalog.');
  }

  cache.set(cacheKey, {
    value: parsed.data,
    expiresAt: Date.now() + cacheDurationMs,
  });
  return parsed.data;
}

export function getCbseIndex(): Promise<CbseIndex> {
  return getCachedJson(
    'cbse-index',
    'CBSE_Previous_Year_Question/index.json',
    cbseIndexSchema,
  );
}

export function getFormulaCatalog(): Promise<FormulaCatalog> {
  return getCachedJson(
    'formula-catalog',
    'Formula_Card/formula-cards.json',
    formulaCatalogSchema,
  );
}

export function getCollegeIndex(): Promise<CollegeIndex> {
  return getCachedJson(
    'college-index',
    'College_Cutoff_Data/index.json',
    collegeIndexSchema,
  );
}

async function getNcertBook(id: (typeof ncertBooks)[number]['id']): Promise<NcertBook> {
  const definition = ncertBooks.find((book) => book.id === id);
  if (!definition) throw errors.notFound('NCERT book is not listed in the catalog.');

  const index = await getCachedJson(
    `ncert-index-${id}`,
    `NCERT_Exampler_Data/${id}/index.json`,
    ncertIndexSchema,
  );
  if (index.subject !== definition.subject || index.class_level !== definition.classLevel) {
    throw errors.serviceUnavailable('Data storage returned an invalid NCERT index.');
  }

  const chapters = index.chapters
    .filter((chapter) => chapter.status === 'available')
    .map((chapter) => ({
      title: chapter.title,
      file: chapter.json,
      questionCount: chapter.question_count ?? 0,
      kind: chapter.kind ?? 'chapter',
    }));
  return {
    id,
    title: `${definition.subject} ${definition.classLevel}`,
    subject: definition.subject,
    classLevel: definition.classLevel,
    chapterCount: chapters.length,
    questionCount: chapters.reduce((total, chapter) => total + chapter.questionCount, 0),
    chapters,
  };
}

export async function getNcertIndex(): Promise<NcertBook[]> {
  return Promise.all(ncertBooks.map((book) => getNcertBook(book.id)));
}

async function signNcertImagePaths(value: unknown, bookId: string): Promise<unknown> {
  if (typeof value === 'string') {
    const matches = [...value.matchAll(ncertImageSrcPattern)];
    if (!matches.length) return value;
    let result = '';
    let offset = 0;
    for (const match of matches) {
      const source = match[3];
      const relativePath = source.replace(/^\.\//, '');
      const segments = relativePath.split('/');
      const isAllowedAsset = relativePath.startsWith(`assets/${bookId}/`) &&
        segments.every((part) => part && part !== '.' && part !== '..' && !part.includes('\\')) &&
        /\.(png|jpe?g|webp|gif|avif)$/i.test(relativePath);
      if (!isAllowedAsset || match.index === undefined) continue;

      const signedUrl = await createSignedImageUrl(`NCERT_Exampler_Data/${relativePath}`);
      result += value.slice(offset, match.index) + match[1] + match[2] + signedUrl + match[2];
      offset = match.index + match[0].length;
    }
    return offset ? result + value.slice(offset) : value;
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => signNcertImagePaths(item, bookId)));
  }
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    await Promise.all(Object.entries(value).map(async ([key, item]) => [
      key,
      await signNcertImagePaths(item, bookId),
    ])),
  );
}

export async function getNcertQuestionPage(
  bookId: string,
  file: string,
  page: number,
): Promise<NcertQuestionPage> {
  if (!Number.isSafeInteger(page) || page < 1 || page > 100_000) {
    throw errors.badRequest('Invalid NCERT question page.');
  }
  const book = ncertBooks.find((entry) => entry.id === bookId);
  if (!book) throw errors.notFound('NCERT book is not listed in the catalog.');

  const catalogBook = await getNcertBook(book.id);
  const chapter = catalogBook.chapters.find((entry) => entry.file === file);
  if (!chapter) throw errors.notFound('Chapter is not listed in the NCERT catalog.');

  const raw = await getR2JsonObject(
    `NCERT_Exampler_Data/${book.id}/${chapter.file}`,
    20 * 1024 * 1024,
  );
  const parsed = ncertChapterDataSchema.safeParse(raw);
  if (!parsed.success) {
    throw errors.serviceUnavailable('Data storage returned an invalid NCERT chapter.');
  }

  const questions: Record<string, unknown>[] = [];
  for (const section of parsed.data.sections) {
    const groups = section.questions_by_type ?? {};
    const byId = new Map<string, Record<string, unknown>>();
    const allQuestions: Record<string, unknown>[] = [];
    for (const [type, group] of Object.entries(groups)) {
      for (const question of group) {
        const questionId = question.question_id;
        const enriched = {
          ...question,
          question_type: typeof question.question_type === 'string' ? question.question_type : type,
        };
        allQuestions.push(enriched);
        if (typeof questionId === 'string') byId.set(questionId, enriched);
      }
    }

    const ordered = section.question_order?.map((id) => byId.get(id)).filter(
      (question): question is Record<string, unknown> => question !== undefined,
    ) ?? [];
    const orderedIds = new Set(ordered.map((question) => question.question_id));
    questions.push(...ordered, ...allQuestions.filter((question) => !orderedIds.has(question.question_id)));
  }

  const offset = page - 1;
  const selected = questions.slice(offset, offset + 1);
  const signedQuestions = await signPrivateImageUrls(selected);
  const questionsWithSignedImages = await signNcertImagePaths(signedQuestions, book.id) as Record<string, unknown>[];
  return {
    questions: questionsWithSignedImages,
    page,
    pageSize: 1,
    total: questions.length,
    hasMore: page < questions.length,
  };
}

export async function getCollegeCutoff(
  id: string,
  year: string,
): Promise<CollegeCutoffResponse> {
  const index = await getCollegeIndex();
  const college = index.find((entry) => entry.id === id);
  if (!college) throw errors.notFound('College is not listed in the catalog.');
  if (!college.cutoff_years.includes(year)) {
    throw errors.notFound('Cutoff data is not available for this year.');
  }

  const expectedPath = `${college.type.toLowerCase()}/${college.id}.json`;
  if (college.path !== expectedPath) {
    throw errors.serviceUnavailable('College catalog contains an invalid data path.');
  }

  const raw = await getR2JsonObject(
    `College_Cutoff_Data/${expectedPath}`,
    20 * 1024 * 1024,
  );
  const parsedCollege = collegeFileSchema.safeParse(raw);
  if (!parsedCollege.success || parsedCollege.data.id !== id) {
    throw errors.serviceUnavailable('Data storage returned an invalid college file.');
  }

  const parsedYear = cutoffYearSchema.safeParse(parsedCollege.data.cutoffs[year]);
  if (!parsedYear.success) {
    throw errors.serviceUnavailable('Data storage returned invalid cutoff data.');
  }

  return {
    collegeId: college.id,
    year,
    notes: parsedYear.data.notes ?? [],
    data: parsedYear.data.data,
  };
}

function isSafeRelativePath(path: string): boolean {
  return (
    path.length <= 800 &&
    !path.startsWith('/') &&
    !path.includes('\\') &&
    !path.includes('\0') &&
    path.split('/').every((part) => part && part !== '.' && part !== '..')
  );
}

export async function getCatalogFile(
  collection: 'cbse' | 'formulas',
  path: string,
  pagination?: QuestionPageOptions,
): Promise<unknown> {
  if (!isSafeRelativePath(path)) {
    throw errors.badRequest('Invalid data file path.');
  }

  let objectKey: string | undefined;
  let isQuestionFile = false;
  if (collection === 'formulas') {
    const catalog = await getFormulaCatalog();
    for (const subject of catalog.subjects) {
      for (const chapter of subject.chapters) {
        const chapterPath = `${subject.subject}/${chapter.chapter}/chapter.json`;
        if (path === chapterPath) objectKey = `Formula_Card/${chapterPath}`;
        for (const topic of chapter.topics) {
          if (path === topic.data_file) {
            objectKey = `Formula_Card/${topic.data_file.replace(
              /\.json$/,
              `/${topic.topic}.json`,
            )}`;
          }
        }
      }
    }
  } else {
    const index = await getCbseIndex();
    for (const subject of index.subjects) {
      if (path === `${subject.localFolder}/subject.json`) {
        objectKey = `CBSE_Previous_Year_Question/${path}`;
      }
      for (const chapter of subject.chapters) {
        const chapterPath = chapter.localFolder;
        const chapterName = chapterPath.split('/').at(-1);
        if (
          path === `${chapterPath}/chapter.json` ||
          path === `${chapterPath}/${chapterName}.json`
        ) {
          objectKey = `CBSE_Previous_Year_Question/${path}`;
          isQuestionFile = path === `${chapterPath}/${chapterName}.json`;
        }
      }
    }
  }

  if (!objectKey) throw errors.notFound('Data file is not listed in the catalog.');
  if (pagination && !isQuestionFile) {
    throw errors.badRequest('Pagination is only supported for question files.');
  }
  const data = await getR2JsonObject(objectKey);
  return signPrivateImageUrls(pagination ? getQuestionPage(data, pagination) : data);
}
