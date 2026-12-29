import { z } from 'zod';

import { AppError, errors } from '../utils/errors';
import { getQuestionPage, type QuestionPageOptions } from '../utils/question-page';
import { getR2JsonObject, signPrivateImageUrls } from './r2-storage.service';

import { examRegistry, type ExamId } from '../config/exam-registry';
export { examIds } from '../config/exam-registry';
export type { ExamId } from '../config/exam-registry';

export const examIndexModes = ['year-wise', 'chapter-wise'] as const;

export type ExamIndexMode = (typeof examIndexModes)[number];

const examFolders = Object.fromEntries(examRegistry.map((exam) => [exam.id, exam.root])) as Record<ExamId, string>;

const chapterEntrySchema = z.object({
  chapter: z.string().min(1).max(200),
  file: z
    .string()
    .regex(/^CHAPTER_WISE\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.json$/),
  count: z.number().int().nonnegative(),
});

const chapterIndexSchema = z.object({
  subjects: z.record(
    z.string().regex(/^[A-Z_]{1,30}$/),
    z.array(chapterEntrySchema),
  ),
  total_chapters: z.number().int().nonnegative().optional(),
  total_questions: z.number().int().nonnegative().optional(),
});

const yearEntrySchema = z.object({
  exam: z.string().min(1).max(200),
  exam_slug: z.string().regex(/^[A-Za-z0-9_-]+$/),
  folder: z.string().regex(/^YEAR_WISE\/[A-Za-z0-9_-]+$/),
  file: z.string().regex(/^YEAR_WISE\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.json$/),
  count: z.number().int().nonnegative(),
  subject_counts: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

const yearIndexSchema = z.object({
  total_exams: z.number().int().nonnegative().optional(),
  total_questions: z.number().int().nonnegative().optional(),
  exams: z.array(yearEntrySchema),
});

const comedkTopicSchema = z.object({
  title: z.string(),
  key: z.string(),
  question_count: z.number().int().nonnegative(),
}).passthrough();

const comedkChapterSchema = z.object({
  chapter: z.string(),
  chapter_key: z.string(),
  chapter_group: z.string().optional(),
  folder: z.string(),
  json: z.string(),
  images_folder: z.string().optional(),
  total_questions: z.number().int().nonnegative(),
  topics: z.array(comedkTopicSchema),
}).passthrough();

const comedkSubjectSchema = z.object({
  subject: z.string(),
  title: z.string(),
  folder: z.string(),
  total_chapters: z.number().int().nonnegative(),
  total_questions: z.number().int().nonnegative(),
  chapters: z.array(comedkChapterSchema),
}).passthrough();

const comedkIndexSchema = z.object({
  exam: z.literal('COMEDK'),
  total_questions: z.number().int().nonnegative(),
  subjects: z.array(comedkSubjectSchema),
}).passthrough();

export type ChapterIndex = z.infer<typeof chapterIndexSchema>;
export type YearIndex = z.infer<typeof yearIndexSchema>;
export type ExamIndex = ChapterIndex | YearIndex;

const maxIndexBytes = 2 * 1024 * 1024;
const cacheTtlMs = 5 * 60 * 1000;
const cache = new Map<string, { expiresAt: number; index: ExamIndex }>();

const comedkYearCounts: ReadonlyArray<readonly [number, number]> = [
  [2020, 180],
  [2021, 180],
  [2022, 180],
  [2023, 360],
  [2024, 540],
  [2025, 540],
  [2026, 360],
];

function collectComedkQuestions(value: unknown): Record<string, unknown>[] {
  const questions: Record<string, unknown>[] = [];
  function visit(item: unknown, context: { subject?: string; chapter?: string; topic?: string } = {}) {
    if (Array.isArray(item)) {
      item.forEach((child) => visit(child, context));
      return;
    }
    if (!item || typeof item !== 'object') return;
    const record = item as Record<string, unknown>;
    const nextContext = {
      subject: typeof record.subject === 'string' ? record.subject : context.subject,
      chapter: typeof record.chapter === 'string' ? record.chapter : context.chapter,
      topic: typeof record.title === 'string' && Array.isArray(record.questions)
        ? record.title
        : context.topic,
    };
    if (Array.isArray(record.questions)) {
      for (const question of record.questions) {
        if (!question || typeof question !== 'object' || Array.isArray(question)) continue;
        questions.push({
          ...question as Record<string, unknown>,
          _comedkSubject: nextContext.subject,
          _comedkChapter: nextContext.chapter,
          _comedkTopic: nextContext.topic,
        });
      }
    }
    for (const child of Object.values(record)) {
      if (child !== record.questions) visit(child, nextContext);
    }
  }
  visit(value);
  return questions;
}

export function validateExamIndex(mode: ExamIndexMode, value: unknown): ExamIndex {
  if (mode === 'year-wise') {
    const parsed = yearIndexSchema.safeParse(value);
    if (!parsed.success) {
      throw errors.serviceUnavailable(
        'Exam data storage returned an invalid index.',
      );
    }
    return parsed.data;
  }

  const parsed = chapterIndexSchema.safeParse(value);
  if (!parsed.success) {
    throw errors.serviceUnavailable('Exam data storage returned an invalid index.');
  }

  const index = parsed.data;
  for (const [subject, entries] of Object.entries(index.subjects)) {
    index.subjects[subject] = entries.map((entry) => {
      const fileName = entry.file.split('/').pop();
      if (!fileName) return entry;
      const pathParts = entry.file.split('/');
      return pathParts.length === 3
        ? {
            ...entry,
            file: `${pathParts.slice(0, -1).join('/')}/${fileName.replace(/\.json$/, '')}/${fileName}`,
          }
        : entry;
    });
  }
  return index;
}

export async function getExamIndex(
  examId: ExamId,
  mode: ExamIndexMode,
): Promise<ExamIndex> {
  const cacheKey = `${examId}:${mode}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.index;

  if (examId === 'comedk') {
    const raw = await getR2JsonObject('Comedk/index.json', 2 * 1024 * 1024);
    const parsed = comedkIndexSchema.safeParse(raw);
    if (!parsed.success) {
      throw errors.serviceUnavailable('Exam data storage returned an invalid COMEDK catalog.');
    }

    if (mode === 'chapter-wise') {
      const subjects: Record<string, z.infer<typeof chapterEntrySchema>[]> = {};
      for (const subject of parsed.data.subjects) {
        subjects[subject.subject.toUpperCase()] = subject.chapters.map((chapter) => ({
          chapter: chapter.chapter,
          file: chapter.json,
          count: chapter.total_questions,
        }));
      }
      const index: ChapterIndex = {
        subjects,
        total_chapters: parsed.data.subjects.reduce((total, subject) => total + subject.total_chapters, 0),
        total_questions: parsed.data.total_questions,
      };
      cache.set(cacheKey, { index, expiresAt: Date.now() + cacheTtlMs });
      return index;
    }

    const counts = new Map(comedkYearCounts);
    const index: YearIndex = {
      total_exams: counts.size,
      total_questions: parsed.data.total_questions,
      exams: [...counts.entries()]
        .sort(([left], [right]) => right - left)
        .map(([year, count]) => ({
          exam: `COMEDK ${year}`,
          exam_slug: `comedk-${year}`,
          folder: `YEAR_WISE/${year}`,
          file: `YEAR_WISE/${year}/${year}.json`,
          count,
        })),
    };
    cache.set(cacheKey, { index, expiresAt: Date.now() + cacheTtlMs });
    return index;
  }

  const key = `${examFolders[examId]}/${mode === 'year-wise' ? 'YEAR_WISE' : 'CHAPTER_WISE'}/index.json`;

  try {
    const raw = await getR2JsonObject(key, maxIndexBytes);
    const index = validateExamIndex(mode, raw);
    cache.set(cacheKey, { index, expiresAt: Date.now() + cacheTtlMs });
    return index;
  } catch (error) {
    if (error instanceof AppError) throw error;

    throw errors.serviceUnavailable('Unable to load exam index from storage.');
  }
}

export async function getExamContentFile(
  examId: ExamId,
  mode: ExamIndexMode,
  path: string,
  pagination?: QuestionPageOptions,
): Promise<unknown> {
  if (examId === 'comedk') {
    const rawIndex = await getR2JsonObject('Comedk/index.json', 2 * 1024 * 1024);
    const parsed = comedkIndexSchema.safeParse(rawIndex);
    if (!parsed.success) {
      throw errors.serviceUnavailable('Exam data storage returned an invalid COMEDK catalog.');
    }

    if (mode === 'chapter-wise') {
      const chapter = parsed.data.subjects
        .flatMap((subject) => subject.chapters)
        .find((entry) => entry.json === path);
      if (!chapter) throw errors.notFound('Data file is not listed in this exam index.');
      const data = await getR2JsonObject(`Comedk/${chapter.json}`, 20 * 1024 * 1024);
      const flattened = collectComedkQuestions(data);
      return signPrivateImageUrls(pagination
        ? getQuestionPage(flattened, pagination)
        : flattened);
    }

    const match = /^YEAR_WISE\/(\d{4})\/\d{4}\.json$/.exec(path);
    if (!match) throw errors.badRequest('Invalid COMEDK year file.');
    const year = Number(match[1]);
    if (!comedkYearCounts.some(([knownYear]) => knownYear === year)) {
      throw errors.notFound('COMEDK year is not available.');
    }
    const questions = await getR2JsonObject(
      `Comedk/YEAR_WISE/${year}/${year}.json`,
      20 * 1024 * 1024,
    );
    return signPrivateImageUrls(pagination
      ? getQuestionPage(questions, pagination)
      : questions);
  }

  const index = await getExamIndex(examId, mode);
  const entries =
    mode === 'year-wise'
      ? (index as YearIndex).exams.map((entry) => entry.file)
      : Object.values((index as ChapterIndex).subjects)
          .flat()
          .map((entry) => entry.file);

  if (!entries.includes(path)) {
    throw errors.notFound('Data file is not listed in this exam index.');
  }

  const data = await getR2JsonObject(`${examFolders[examId]}/${path}`);
  return signPrivateImageUrls(pagination ? getQuestionPage(data, pagination) : data);
}
