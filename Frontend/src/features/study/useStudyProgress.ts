import { useCallback, useEffect, useRef, useState } from 'react';

import {
  createStudyProgressRecord,
  type StudyProgressBackup,
  type StudyQuestionProgress,
} from '../backup/backupModel';
import { getLocalQuizRecord, putLocalQuizRecord } from '../../services/localQuizData';
import { getContentErrorMessage, useSaveStudyProgressMutation } from '../../redux/api/contentApi';
import { legacyStudyBookId } from './model';
import type { StudySubjectId } from './types';

export interface StudyChapterInfo {
  examId: string;
  bookId: string;
  bookTitle: string;
  subject: StudySubjectId;
  chapterId: string;
  chapterTitle: string;
}

const progressListeners = new Set<(userId: string) => void>();

export function subscribeToStudyProgress(listener: (userId: string) => void) {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

export function useStudyProgress(
  userId: string | undefined,
  chapter: StudyChapterInfo,
  questionCount: number,
) {
  const [states, setStates] = useState<Record<string, StudyQuestionProgress>>({});
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const stateRef = useRef(states);
  const writeQueue = useRef(Promise.resolve());
  const lastTimestamp = useRef(0);
  const lastCloudSummary = useRef('');
  const [saveCloudProgress] = useSaveStudyProgressMutation();
  const recordId = `${chapter.examId}:${chapter.bookId}:${chapter.chapterId}`;

  const syncSummary = useCallback(async (progressStates: Record<string, StudyQuestionProgress>) => {
    if (!userId || !chapter.examId || !chapter.bookId || !chapter.chapterId || questionCount < 1) return;
    const completedQuestions = Math.min(
      questionCount,
      Object.values(progressStates).filter((state) => state.solved).length,
    );
    const summaryKey = `${userId}:${recordId}:${completedQuestions}:${questionCount}`;
    if (summaryKey === lastCloudSummary.current) return;
    try {
      await saveCloudProgress({
        userId,
        examId: chapter.examId,
        bookId: chapter.bookId,
        bookTitle: chapter.bookTitle,
        subject: chapter.subject,
        chapterId: chapter.chapterId,
        chapterTitle: chapter.chapterTitle,
        completedQuestions,
        totalQuestions: questionCount,
      }).unwrap();
      lastCloudSummary.current = summaryKey;
    } catch (error) {
      setStorageError(`Saved on this device, but cloud progress sync failed: ${
        getContentErrorMessage(error, 'Please retry when connected.')
      }`);
    }
  }, [userId, chapter.examId, chapter.bookId, chapter.bookTitle, chapter.subject,
    chapter.chapterId, chapter.chapterTitle, questionCount, recordId, saveCloudProgress]);

  useEffect(() => {
    let active = true;
    setReady(false);
    setStorageError(null);
    stateRef.current = {};
    setStates({});
    if (!userId || !chapter.examId || !chapter.bookId || !chapter.chapterId) {
      setReady(true);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const record = await getLocalQuizRecord(userId, 'study-progress', recordId);
        let hasLocalRecord = record?.recordType === 'study-progress';
        let restored = record?.recordType === 'study-progress'
          ? record.payload.questionStates
          : {};
        if (!record) {
          const previousBookId = legacyStudyBookId(chapter.bookId);
          if (previousBookId) {
            const previousRecordId = `${chapter.examId}:${previousBookId}:${chapter.chapterId}`;
            const previousRecord = await getLocalQuizRecord(userId, 'study-progress', previousRecordId);
            if (previousRecord?.recordType === 'study-progress') {
              hasLocalRecord = true;
              restored = previousRecord.payload.questionStates;
              stateRef.current = restored;
              setStates(restored);
              await putLocalQuizRecord(userId, createStudyProgressRecord({
                ...previousRecord.payload,
                ...chapter,
                questionCount: previousRecord.payload.questionCount,
              }, previousRecord.updatedAt));
            }
          }
        }
        if (!active) return;
        stateRef.current = restored;
        setStates(restored);
        setReady(true);
        if (hasLocalRecord) void syncSummary(restored);
      } catch (error: unknown) {
        if (!active) return;
        setStorageError(error instanceof Error ? error.message : 'Could not load saved chapter progress.');
        setReady(true);
      }
    })();
    return () => { active = false; };
  }, [userId, recordId, chapter.examId, chapter.bookId, chapter.chapterId, syncSummary]);

  const save = useCallback((next: Record<string, StudyQuestionProgress>) => {
    stateRef.current = next;
    setStates(next);
    if (!userId) {
      setStorageError('Sign in to save chapter progress on this device.');
      return;
    }
    const payload: StudyProgressBackup = {
      ...chapter,
      questionCount,
      questionStates: next,
    };
    const timestamp = new Date(Math.max(Date.now(), lastTimestamp.current + 1)).toISOString();
    lastTimestamp.current = Date.parse(timestamp);
    writeQueue.current = writeQueue.current.then(async () => {
      await putLocalQuizRecord(userId, createStudyProgressRecord(payload, timestamp));
      progressListeners.forEach((listener) => listener(userId));
      await syncSummary(next);
      if (lastCloudSummary.current === `${userId}:${recordId}:${Math.min(questionCount,
        Object.values(next).filter((state) => state.solved).length)}:${questionCount}`) {
        setStorageError(null);
      }
    }).catch((error: unknown) => {
      setStorageError(error instanceof Error ? error.message : 'Could not save chapter progress.');
    });
  }, [userId, chapter, questionCount, syncSummary, recordId]);

  const updateQuestion = useCallback((
    questionId: string,
    update: Partial<StudyQuestionProgress>,
  ) => {
    const current = stateRef.current[questionId] ?? {
      solved: false,
      selectedOption: null,
      isCorrect: null,
      answerShown: false,
      solutionShown: false,
    };
    save({ ...stateRef.current, [questionId]: { ...current, ...update } });
  }, [save]);

  const clearAll = useCallback(() => save({}), [save]);

  return { states, ready, storageError, updateQuestion, clearAll };
}
