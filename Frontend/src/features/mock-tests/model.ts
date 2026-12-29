export const MOCK_TEST_EXAMS = ['JEE_MAINS', 'NEET', 'JEE_ADVANCE', 'BITSAT', 'CBSE'] as const;
export const MOCK_TEST_CADENCES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type MockTestExam = (typeof MOCK_TEST_EXAMS)[number];
export type MockTestCadence = (typeof MOCK_TEST_CADENCES)[number];

export const MOCK_TEST_EXAM_LABELS: Record<MockTestExam, string> = {
  JEE_MAINS: 'JEE Mains',
  NEET: 'NEET',
  JEE_ADVANCE: 'JEE Advanced',
  BITSAT: 'BITSAT',
  CBSE: 'CBSE',
};

export const MOCK_TEST_CADENCE_COPY: Record<MockTestCadence, { title: string; description: string }> = {
  DAILY: { title: 'Daily Mock Test', description: 'A focused practice set to build a strong daily rhythm.' },
  WEEKLY: { title: 'Weekly Mock Test', description: 'A broader checkpoint to measure your week of preparation.' },
  MONTHLY: { title: 'Monthly Mock Test', description: 'A full-length challenge to track your progress this month.' },
};

export interface MockTestQuestion {
  id: string;
  type: string;
  question: string;
  options: string[];
  marks: number;
  wrongMarks?: number;
  subject?: string;
  chapter?: string;
  displayType?: string;
  questionImages: string[];
  optionImageGroups?: string[][];
  optionImages?: string[];
  correctAnswer?: string;
  explanation?: string;
  explanationImages?: string[];
}

export interface MockTestQuiz {
  id: string;
  exam: MockTestExam;
  cadence: MockTestCadence;
  date: string;
  quizDate: string;
  title: string;
  durationSeconds: number;
  questionCount: number;
  maxScore: number;
  subjects: string[];
  questions: MockTestQuestion[];
}

export interface MockTestCalendar {
  exam: MockTestExam;
  cadences: Record<MockTestCadence, { dates: string[] }>;
}

export interface MockTestResult {
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  submittedAt: string;
  durationSeconds?: number;
}

export interface MockTestCompletionSummary {
  attemptId: string;
  exam: MockTestExam;
  cadence: MockTestCadence;
  date: string;
  title: string;
  completedAt: string;
  questionCount: number;
  answeredCount: number;
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  durationSeconds: number;
}

export interface MockTestAttempt {
  attemptId: string;
  updatedAt?: string;
  exam: MockTestExam;
  cadence: MockTestCadence;
  date: string;
  title: string;
  quiz: MockTestQuiz;
  selected: Record<string, string>;
  result: MockTestResult;
  synced: boolean;
}

export function scoreMockTest(quiz: MockTestQuiz, selected: Record<string, string | undefined>) {
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  let scoreInCents = 0;
  let maxScoreInCents = 0;
  for (const question of quiz.questions) {
    if (question.correctAnswer === undefined) throw new Error('The answer key is missing for this mock test.');
    maxScoreInCents += Math.round(question.marks * 100);
    const answer = selected[question.id];
    if (answer === undefined) unansweredCount += 1;
    else if (answer === question.correctAnswer) {
      correctCount += 1;
      scoreInCents += Math.round(question.marks * 100);
    } else {
      wrongCount += 1;
      scoreInCents -= Math.round(Math.abs(question.wrongMarks ?? 0) * 100);
    }
  }
  return {
    score: Math.max(0, scoreInCents) / 100,
    maxScore: maxScoreInCents / 100,
    correctCount,
    wrongCount,
    unansweredCount,
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{2}-\d{2}-\d{4}$/.test(value)) return false;
  const [day, month, year] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function isExam(value: unknown): value is MockTestExam {
  return typeof value === 'string' && MOCK_TEST_EXAMS.includes(value as MockTestExam);
}

function isCadence(value: unknown): value is MockTestCadence {
  return typeof value === 'string' && MOCK_TEST_CADENCES.includes(value as MockTestCadence);
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function text(value: unknown, max = 4000): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function stringList(value: unknown, max = 20): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every((item) => typeof item === 'string' && item.length <= 2000);
}

export function parseMockTestCalendar(value: unknown, expectedExam: MockTestExam): MockTestCalendar {
  if (!object(value) || value.exam !== expectedExam || !object(value.cadences)) {
    throw new Error('The mock test calendar is invalid. Please retry.');
  }
  const cadences = {} as MockTestCalendar['cadences'];
  for (const cadence of MOCK_TEST_CADENCES) {
    const entry = value.cadences[cadence];
    if (!object(entry) || !Array.isArray(entry.dates) || entry.dates.length > 2000 ||
        !entry.dates.every(validDate) || new Set(entry.dates).size !== entry.dates.length) {
      throw new Error('The mock test calendar is invalid. Please retry.');
    }
    cadences[cadence] = { dates: [...entry.dates].sort((left, right) => {
      const [ld, lm, ly] = left.split('-');
      const [rd, rm, ry] = right.split('-');
      return `${ry}${rm}${rd}`.localeCompare(`${ly}${lm}${ld}`);
    }) };
  }
  return { exam: expectedExam, cadences };
}

export function parseMockTestQuiz(value: unknown, includeAnswers = false): MockTestQuiz {
  if (!object(value)) throw new Error('The mock test data is invalid. Please retry.');
  const id = value.id;
  const exam = value.exam;
  const cadence = value.cadence;
  const date = value.date;
  const quizDate = value.quizDate;
  const title = value.title;
  const durationSeconds = value.durationSeconds;
  const questionCount = value.questionCount;
  const expectedMaxScore = value.maxScore;
  const subjects = value.subjects;
  const rawQuestions = value.questions;
  if (!text(id, 200) || !isExam(exam) || !isCadence(cadence) ||
      !validDate(date) || typeof quizDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(quizDate) ||
      !text(title, 200) || !integer(durationSeconds) || durationSeconds < 1 ||
      durationSeconds > 86_400 || !integer(questionCount) ||
      questionCount < 1 || questionCount > 500 || !finite(expectedMaxScore) ||
      !Array.isArray(rawQuestions) || rawQuestions.length !== questionCount ||
      !Array.isArray(subjects) || subjects.length > 60 ||
      !subjects.every((subject) => text(subject, 100))) {
    throw new Error('The mock test data is invalid. Please retry.');
  }
  const questions: MockTestQuestion[] = [];
  const ids = new Set<string>();
  for (const raw of rawQuestions) {
    if (!object(raw) || !text(raw.id, 100) || !/^[A-Za-z0-9_-]+$/.test(raw.id) || ids.has(raw.id) ||
        !text(raw.type, 100) || !text(raw.question) || !Array.isArray(raw.options) ||
        raw.options.length < 2 || raw.options.length > 8 ||
        !raw.options.every((option) => text(option, 1000)) || new Set(raw.options).size !== raw.options.length ||
        !finite(raw.marks) || raw.marks <= 0 || (raw.wrongMarks !== undefined &&
          (typeof raw.wrongMarks !== 'number' || !Number.isFinite(raw.wrongMarks) || raw.wrongMarks > 0)) ||
        (raw.subject !== undefined && !text(raw.subject, 100)) ||
        (raw.chapter !== undefined && !text(raw.chapter, 200)) ||
        (raw.displayType !== undefined && !text(raw.displayType, 100)) ||
        (raw.questionImages !== undefined && !stringList(raw.questionImages, 20)) ||
        (raw.optionImages !== undefined && !stringList(raw.optionImages, 8)) ||
        (raw.optionImageGroups !== undefined && (!Array.isArray(raw.optionImageGroups) ||
          raw.optionImageGroups.length > 8 || !raw.optionImageGroups.every((group) => stringList(group, 20)))) ||
        (raw.explanation !== undefined && typeof raw.explanation !== 'string') ||
        (raw.explanationImages !== undefined && !stringList(raw.explanationImages, 20)) ||
        (includeAnswers && raw.correctAnswer !== undefined &&
          (typeof raw.correctAnswer !== 'string' || !raw.options.includes(raw.correctAnswer)))) {
      throw new Error('The mock test question data is invalid. Please retry.');
    }
    ids.add(raw.id);
    questions.push({
      id: raw.id, type: raw.type, question: raw.question, options: [...raw.options],
      marks: raw.marks, questionImages: raw.questionImages ? [...raw.questionImages] : [],
      ...(raw.wrongMarks !== undefined ? { wrongMarks: raw.wrongMarks } : {}),
      ...(raw.subject !== undefined ? { subject: raw.subject } : {}),
      ...(raw.chapter !== undefined ? { chapter: raw.chapter } : {}),
      ...(raw.displayType !== undefined ? { displayType: raw.displayType } : {}),
      ...(raw.optionImages !== undefined ? { optionImages: [...raw.optionImages] } : {}),
      ...(raw.optionImageGroups !== undefined ? {
        optionImageGroups: raw.optionImageGroups.map((group) => [...group]),
      } : {}),
      ...(includeAnswers && typeof raw.correctAnswer === 'string' ? { correctAnswer: raw.correctAnswer } : {}),
      ...(includeAnswers && typeof raw.explanation === 'string' ? { explanation: raw.explanation } : {}),
      ...(includeAnswers && raw.explanationImages !== undefined
        ? { explanationImages: [...raw.explanationImages] } : {}),
    });
  }
  const maxScore = questions.reduce((sum, question) => sum + Math.round(question.marks * 100), 0) / 100;
  if (Math.abs(maxScore - expectedMaxScore) > 0.001 ||
      id !== `${exam.toLowerCase()}-${cadence.toLowerCase()}-${date}` ||
      quizDate !== `${date.slice(6)}-${date.slice(3, 5)}-${date.slice(0, 2)}`) {
    throw new Error('The mock test data does not match its index. Please retry.');
  }
  return {
    id, exam, cadence, date, quizDate, title, durationSeconds,
    questionCount, maxScore: expectedMaxScore, subjects: [...subjects], questions,
  };
}

export function parseMockTestCompletionSummary(value: unknown): MockTestCompletionSummary | null {
  if (!object(value) || !text(value.attemptId, 100) || !isExam(value.exam) ||
      !isCadence(value.cadence) || !validDate(value.date) || !text(value.title, 200) ||
      typeof value.completedAt !== 'string' || !Number.isFinite(Date.parse(value.completedAt)) ||
      !integer(value.questionCount) || value.questionCount < 1 ||
      !integer(value.answeredCount) || value.answeredCount > value.questionCount ||
      !finite(value.score) || !finite(value.maxScore) || value.score > value.maxScore ||
      !integer(value.correctCount) || !integer(value.wrongCount) ||
      !integer(value.unansweredCount) || !integer(value.durationSeconds) ||
      value.correctCount + value.wrongCount !== value.answeredCount ||
      value.answeredCount + value.unansweredCount !== value.questionCount) return null;
  return {
    attemptId: value.attemptId,
    exam: value.exam,
    cadence: value.cadence,
    date: value.date,
    title: value.title,
    completedAt: value.completedAt,
    questionCount: value.questionCount,
    answeredCount: value.answeredCount,
    score: value.score,
    maxScore: value.maxScore,
    correctCount: value.correctCount,
    wrongCount: value.wrongCount,
    unansweredCount: value.unansweredCount,
    durationSeconds: value.durationSeconds,
  };
}

export function parseMockTestAttempt(value: unknown): MockTestAttempt | null {
  if (!object(value)) return null;
  const attemptId = value.attemptId;
  const exam = value.exam;
  const cadence = value.cadence;
  const date = value.date;
  const title = value.title;
  const rawSelected = value.selected;
  const rawResult = value.result;
  const synced = value.synced;
  if (!text(attemptId, 100) || !isExam(exam) || !isCadence(cadence) || !validDate(date) ||
      !text(title, 200) || !object(rawSelected) || !object(rawResult) || typeof synced !== 'boolean') return null;
  const submittedAt = rawResult.submittedAt;
  const scoreValue = rawResult.score;
  const maxScore = rawResult.maxScore;
  const correctCount = rawResult.correctCount;
  const wrongCount = rawResult.wrongCount;
  const unansweredCount = rawResult.unansweredCount;
  const durationSeconds = rawResult.durationSeconds;
  const updatedAt = value.updatedAt ?? submittedAt;
  if (typeof submittedAt !== 'string' || !Number.isFinite(Date.parse(submittedAt)) ||
      typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt)) ||
      !finite(scoreValue) || !finite(maxScore) || !integer(correctCount) ||
      !integer(wrongCount) || !integer(unansweredCount) ||
      (durationSeconds !== undefined && !integer(durationSeconds))) return null;
  try {
    if (!object(value.quiz) || !Array.isArray(value.quiz.questions)) return null;
    let quiz: MockTestQuiz;
    try {
      quiz = parseMockTestQuiz(value.quiz, true);
    } catch {
      quiz = parseMockTestQuiz(value.quiz, false);
    }
    if (quiz.exam !== exam || quiz.cadence !== cadence || quiz.date !== date ||
        correctCount + wrongCount + unansweredCount !== quiz.questionCount) return null;
    const selected: Record<string, string> = {};
    for (const [id, answer] of Object.entries(rawSelected)) {
      const question = quiz.questions.find((entry) => entry.id === id);
      if (!question || typeof answer !== 'string' || !question.options.includes(answer)) return null;
      selected[id] = answer;
    }
    if (maxScore !== quiz.maxScore || scoreValue > maxScore) return null;
    return {
      attemptId, updatedAt, exam, cadence, date, title, quiz, selected,
      result: {
        score: scoreValue, maxScore,
        correctCount, wrongCount, unansweredCount, submittedAt,
        durationSeconds: durationSeconds ?? 0,
      },
      synced,
    };
  } catch {
    return null;
  }
}
