import type { D1Database } from '../types/platform';
import { errors } from '../utils/errors.ts';

export interface StudyProgressInput {
  examId: string;
  bookId: string;
  bookTitle: string;
  subject: 'BIOLOGY' | 'CHEMISTRY' | 'MATHEMATICS' | 'PHYSICS';
  chapterId: string;
  chapterTitle: string;
  completedQuestions: number;
  totalQuestions: number;
}

export async function saveStudyProgress(db: D1Database, userId: string, input: StudyProgressInput) {
  if (!input.totalQuestions || input.completedQuestions > input.totalQuestions) {
    throw errors.badRequest('Study progress counts are invalid.');
  }
  const updatedAt = new Date().toISOString();
  if (input.completedQuestions === 0) {
    const result = await db.prepare(`DELETE FROM study_chapter_progress
      WHERE user_id=? AND exam_id=? AND book_id=? AND chapter_id=?`)
      .bind(userId, input.examId, input.bookId, input.chapterId).run();
    if (!result.success) throw errors.serviceUnavailable('Study progress could not be saved.');
    return null;
  }
  const status = input.completedQuestions === input.totalQuestions ? 'completed' : 'in_progress';
  const result = await db.prepare(`INSERT INTO study_chapter_progress
    (user_id,exam_id,book_id,book_title,subject,chapter_id,chapter_title,status,
     completed_questions,total_questions,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,exam_id,book_id,chapter_id) DO UPDATE SET
      book_title=excluded.book_title,subject=excluded.subject,chapter_title=excluded.chapter_title,
      status=excluded.status,completed_questions=excluded.completed_questions,
      total_questions=excluded.total_questions,updated_at=excluded.updated_at`)
    .bind(userId, input.examId, input.bookId, input.bookTitle, input.subject, input.chapterId,
      input.chapterTitle, status, input.completedQuestions, input.totalQuestions, updatedAt).run();
  if (!result.success) throw errors.serviceUnavailable('Study progress could not be saved.');
  return { ...input, status, updatedAt };
}

export async function getStudyProgress(db: D1Database, userId: string) {
  const result = await db.prepare(`SELECT exam_id,book_id,book_title,subject,chapter_id,chapter_title,
    status,completed_questions,total_questions,updated_at FROM study_chapter_progress
    WHERE user_id=? ORDER BY updated_at DESC LIMIT 2000`).bind(userId)
    .all<{
      exam_id: string; book_id: string; book_title: string; subject: string;
      chapter_id: string; chapter_title: string; status: 'in_progress' | 'completed';
      completed_questions: number; total_questions: number; updated_at: string;
    }>();
  if (!result.success) throw errors.serviceUnavailable('Study progress could not be loaded.');
  return result.results.map((row) => ({
    examId: row.exam_id, bookId: row.book_id, bookTitle: row.book_title, subject: row.subject,
    chapterId: row.chapter_id, chapterTitle: row.chapter_title, status: row.status,
    completedQuestions: row.completed_questions, totalQuestions: row.total_questions,
    updatedAt: row.updated_at,
  }));
}
