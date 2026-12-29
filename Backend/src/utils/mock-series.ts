import { errors } from './errors.ts';
import type { QuizContent, QuizQuestion } from './quiz.ts';

export const SERIES_EXAMS = ['JEE', 'NEET', 'BITSAT', 'CBSE', 'AIIMS'] as const;
export const SERIES_CADENCES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;

export type SeriesExam = (typeof SERIES_EXAMS)[number];
export type SeriesCadence = (typeof SERIES_CADENCES)[number];

export const SERIES_ROOT = 'quiz-app-all-data/Weekly_Quiz_of_All_Chapters/All_Json_Files';

export function isSeriesExam(value: unknown): value is SeriesExam {
  return typeof value === 'string' && (SERIES_EXAMS as readonly string[]).includes(value);
}

export function isSeriesCadence(value: unknown): value is SeriesCadence {
  return typeof value === 'string' && (SERIES_CADENCES as readonly string[]).includes(value);
}

export function parseSeriesExamParam(value: unknown): SeriesExam {
  const exam = typeof value === 'string' ? value.toUpperCase() : '';
  if (!isSeriesExam(exam)) throw errors.badRequest('exam must be one of JEE, NEET, BITSAT, CBSE, AIIMS.');
  return exam;
}

export function parseSeriesCadenceParam(value: unknown): SeriesCadence {
  const cadence = typeof value === 'string' ? value.toUpperCase() : '';
  if (!isSeriesCadence(cadence)) throw errors.badRequest('cadence must be one of DAILY, WEEKLY, MONTHLY.');
  return cadence;
}

export function seriesTestKey(exam: SeriesExam, cadence: SeriesCadence, seq: number): string {
  return `${SERIES_ROOT}/${exam}/${cadence}/${String(seq).padStart(4, '0')}.json`;
}

export function seriesTestId(exam: SeriesExam, cadence: SeriesCadence, seq: number): string {
  return `${exam.toLowerCase()}-${cadence.toLowerCase()}-${String(seq).padStart(4, '0')}`;
}

const SERIES_ID_RE = /^(jee|neet|bitsat|cbse|aiims)-(daily|weekly|monthly)-(\d{1,6})$/;

export function parseSeriesTestId(value: unknown): {
  exam: SeriesExam;
  cadence: SeriesCadence;
  seq: number;
} | null {
  if (typeof value !== 'string') return null;
  const match = SERIES_ID_RE.exec(value.toLowerCase());
  if (!match) return null;
  return {
    exam: match[1].toUpperCase() as SeriesExam,
    cadence: match[2].toUpperCase() as SeriesCadence,
    seq: Number(match[3]),
  };
}

// ---------- IST calendar helpers ----------

function istParts(date: Date) {
  const shifted = new Date(date.getTime() + 330 * 60 * 1000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  };
}

export function seriesDateStamp(date: Date): string {
  const { year, month, day } = istParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// Monday-based week start expressed as an IST date stamp.
export function seriesWeekStamp(date: Date): string {
  const { year, month, day, weekday } = istParts(date);
  const diffToMonday = (weekday + 6) % 7;
  const monday = new Date(Date.UTC(year, month - 1, day - diffToMonday));
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, '0')}-${String(monday.getUTCDate()).padStart(2, '0')}`;
}

export function seriesMonthStamp(date: Date): string {
  const { year, month } = istParts(date);
  return `${year}-${String(month).padStart(2, '0')}`;
}

// Attempt windows run midnight-to-midnight IST so a test stays open all local day.
export function seriesWindow(now: Date, cadence: SeriesCadence): { startsAt: string; expiresAt: string } {
  const { year, month, day } = istParts(now);
  const istMidnightUtc = (offsetDays: number) =>
    new Date(Date.UTC(year, month - 1, day + offsetDays) - 330 * 60 * 1000);
  let endOffset = 1;
  if (cadence === 'WEEKLY') {
    const { weekday } = istParts(now);
    endOffset = ((7 - ((weekday + 6) % 7)) % 7) + 1; // next Monday midnight IST
  } else if (cadence === 'MONTHLY') {
    endOffset = Math.round((Date.UTC(year, month, 1) - Date.UTC(year, month - 1, day)) / 86400000) + 1;
  }
  return {
    startsAt: istMidnightUtc(0).toISOString(),
    expiresAt: istMidnightUtc(endOffset).toISOString(),
  };
}

// ---------- Catalog ----------

export interface SeriesCatalogEntry {
  seq: number;
  title: string;
  questionCount: number;
  durationSeconds: number;
}

export interface SeriesCatalog {
  exam: SeriesExam;
  cadence: SeriesCadence;
  entries: SeriesCatalogEntry[];
}

const CADENCE_TITLES: Record<SeriesCadence, string> = {
  DAILY: 'Daily Mock Test',
  WEEKLY: 'Weekly Mock Test',
  MONTHLY: 'Monthly Mock Test',
};

export function seriesTitle(cadence: SeriesCadence, seq: number): string {
  return `${CADENCE_TITLES[cadence]} ${seq}`;
}

// ---------- Owner JSON parsing (same format as daily/weekly mocks) ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function imageList(value: unknown): string[] {
  if (typeof value === 'string') {
    if (value.trim().length > 2000) throw errors.serviceUnavailable('Series test JSON is invalid.');
    return value.trim() ? [value.trim()] : [];
  }
  if (Array.isArray(value)) return value.flatMap(imageList).slice(0, 20);
  if (isRecord(value)) return Object.values(value).flatMap(imageList).slice(0, 20);
  return [];
}

function optionText(option: unknown): string {
  if (typeof option === 'string') return option.trim();
  if (isRecord(option) && typeof option.text === 'string') return option.text.trim();
  return '';
}

export function validateSeriesMock(value: unknown, cadence: SeriesCadence, seq: number): QuizContent {
  const invalid = () => errors.serviceUnavailable(`Series test ${seq} JSON is invalid.`);
  if (!isRecord(value) || !isRecord(value.subjects)) throw invalid();
  const subjects: string[] = [];
  const ids = new Set<string>();
  const questions: QuizQuestion[] = [];
  for (const [sourceName, subjectValue] of Object.entries(value.subjects)) {
    const subjectKey = sourceName.trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '');
    if (!subjectKey || !isRecord(subjectValue)) throw invalid();
    const rawQuestions = subjectValue.questions;
    if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) throw invalid();
    const chapters = Array.isArray(subjectValue.chapters)
      ? subjectValue.chapters.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
      : [];
    subjects.push(sourceName.trim() || subjectKey);
    for (const rawQuestion of rawQuestions) {
      if (!isRecord(rawQuestion)) throw invalid();
      const prompt = typeof rawQuestion.question === 'string' ? rawQuestion.question.trim() : '';
      if (!prompt) throw invalid();
      if (!Array.isArray(rawQuestion.options) || rawQuestion.options.length < 2 || rawQuestion.options.length > 8) throw invalid();
      const options = rawQuestion.options.map(optionText);
      if (options.some((entry) => !entry) || new Set(options).size !== options.length) throw invalid();
      const correctAnswer = typeof rawQuestion.correct_answer === 'string' ? rawQuestion.correct_answer.trim() : '';
      if (!options.includes(correctAnswer)) throw invalid();
      const rawId = typeof rawQuestion.id === 'string' || typeof rawQuestion.id === 'number'
        ? String(rawQuestion.id).trim() : '';
      if (!rawId) throw invalid();
      const id = `${subjectKey}-${rawId}`;
      if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) throw invalid();
      ids.add(id);
      const marks = typeof rawQuestion.correct_answer_marke === 'number' &&
        Number.isFinite(rawQuestion.correct_answer_marke) ? rawQuestion.correct_answer_marke : 4;
      const wrongMarks = -Math.abs(typeof rawQuestion.wrong === 'number' && Number.isFinite(rawQuestion.wrong)
        ? rawQuestion.wrong : 1);
      const chapter = typeof rawQuestion.chapter === 'string' && rawQuestion.chapter.trim()
        ? rawQuestion.chapter.trim()
        : chapters.length === 1 ? chapters[0] : undefined;
      const questionImages = [...imageList(rawQuestion.question_images), ...imageList(rawQuestion.diagrams)]
        .filter((entry, index, list) => list.indexOf(entry) === index).slice(0, 10);
      const optionImageGroups = Array.isArray(rawQuestion.option_image_groups)
        ? rawQuestion.option_image_groups.map((entry) => imageList(entry).slice(0, 4)).slice(0, options.length)
        : undefined;
      const optionImages = Array.isArray(rawQuestion.options_images)
        ? rawQuestion.options_images.map((entry) => imageList(entry)[0] ?? '').slice(0, options.length)
        : undefined;
      const explanationImages = [...imageList(rawQuestion.explanation_images), ...imageList(rawQuestion.answer_images)]
        .filter((entry, index, list) => list.indexOf(entry) === index).slice(0, 10);
      questions.push({
        id,
        type: rawQuestion.type === 'true_false' || rawQuestion.type === 'True/False' ? 'true_false' : 'single',
        question: prompt,
        options,
        correctAnswer,
        marks,
        wrongMarks,
        subject: sourceName.trim() || subjectKey,
        ...(chapter ? { chapter } : {}),
        ...(typeof rawQuestion.type === 'string' && rawQuestion.type.trim() ? { displayType: rawQuestion.type.trim() } : {}),
        ...(questionImages.length ? { questionImages } : {}),
        ...(optionImages && optionImages.some(Boolean) ? { optionImages } : {}),
        ...(optionImageGroups && optionImageGroups.some((group) => group.length > 0) ? { optionImageGroups } : {}),
        ...(typeof rawQuestion.explanation === 'string' && rawQuestion.explanation.trim()
          ? { explanation: rawQuestion.explanation.trim() } : {}),
        ...(explanationImages.length ? { explanationImages } : {}),
      });
    }
  }
  if (questions.length === 0 || questions.length > 500) throw invalid();
  return {
    title: seriesTitle(cadence, seq),
    durationSeconds: questions.length * 120,
    subjects: [...new Set(subjects)],
    questions,
  };
}

