import { z } from 'zod';

import { examIds } from '../config/exam-registry';
import { examIndexModes, getExamContentFile } from './exam-index.service';
import { getCatalogFile } from './catalog.service';
import { getNcertExerciseQuestion } from './ncert-books.service';
import { errors } from '../utils/errors';
import { getSocialQuestionReview, gradeSocialQuestion, sanitizeSocialQuestion } from '../utils/social-question';

export const challengeSourceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('exam'),
    examId: z.enum(examIds),
    mode: z.enum(examIndexModes),
    path: z.string().min(1).max(800),
    questionIndex: z.number().int().min(0).max(100_000),
  }).strict(),
  z.object({
    kind: z.literal('cbse'),
    path: z.string().min(1).max(800),
    questionIndex: z.number().int().min(0).max(100_000),
  }).strict(),
  z.object({
    kind: z.literal('ncert-exercise'),
    subject: z.enum(['CHEMISTRY', 'PHYSICS', 'MATHEMATICS', 'BIOLOGY']),
    classLevel: z.enum(['11', '12']),
    file: z.string().regex(/^chapter-\d{1,3}\.json$/i),
    questionIndex: z.number().int().min(0).max(100_000),
  }).strict(),
]);
export type ChallengeSource = z.infer<typeof challengeSourceSchema>;

const questionPageSize = 50;

export function socialQuestionReference(source: ChallengeSource): string {
  if (source.kind === 'exam') {
    return `exam:${source.examId}:${source.mode}:${source.path}:${source.questionIndex}`;
  }
  if (source.kind === 'cbse') return `cbse:${source.path}:${source.questionIndex}`;
  return `ncert-exercise:${source.subject}:${source.classLevel}:${source.file.toLowerCase()}:${source.questionIndex}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractQuestion(value: unknown, index: number): Record<string, unknown> {
  if (!isRecord(value) || !Array.isArray(value.questions)) {
    throw errors.notFound('Question not found at that source index.');
  }
  const question = value.questions[index];
  if (!isRecord(question)) throw errors.notFound('Question not found at that source index.');
  return question;
}

export interface ResolvedQuestion {
  question: unknown;
  gradable: boolean;
  review: ReturnType<typeof getSocialQuestionReview>;
  isCorrect(answer: string): boolean | null;
}

export async function resolveSocialQuestion(source: ChallengeSource): Promise<ResolvedQuestion> {
  let rawQuestion: Record<string, unknown>;
  if (source.kind === 'exam') {
    const page = Math.floor(source.questionIndex / questionPageSize) + 1;
    const result = await getExamContentFile(source.examId, source.mode, source.path, {
      page,
      pageSize: questionPageSize,
    });
    rawQuestion = extractQuestion(result, source.questionIndex % questionPageSize);
  } else if (source.kind === 'cbse') {
    const page = Math.floor(source.questionIndex / questionPageSize) + 1;
    const result = await getCatalogFile('cbse', source.path, { page, pageSize: questionPageSize });
    rawQuestion = extractQuestion(result, source.questionIndex % questionPageSize);
  } else {
    const result = await getNcertExerciseQuestion(
      source.subject,
      source.classLevel,
      source.file,
      source.questionIndex + 1,
    );
    if (!isRecord(result.question)) throw errors.serviceUnavailable('NCERT question data is invalid.');
    rawQuestion = result.question;
  }

  const graded = gradeSocialQuestion(rawQuestion, '', source.kind !== 'ncert-exercise');
  return {
    question: sanitizeSocialQuestion(rawQuestion),
    gradable: graded.gradable,
    review: getSocialQuestionReview(rawQuestion),
    isCorrect(answer: string) {
      return gradeSocialQuestion(rawQuestion, answer, source.kind !== 'ncert-exercise').isCorrect;
    },
  };
}
