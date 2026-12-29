import { createApi, type BaseQueryFn } from '@reduxjs/toolkit/query/react';
import { isAxiosError } from 'axios';

import { apiClient } from '../../services/api/apiClient';
import { endpoints } from '../../services/api/endpoints';
import { parseExamCatalog } from '../../features/exams/catalog';
import { isRecord } from '../../services/auth/identity';
import { currentSessionRevision } from '../../services/auth/session';
import type {
  StudyChapterContent,
  StudyChapterPdf,
  StudyChapterProgress,
  StudyLibrary,
} from '../../features/study/types';
import type {
  CbseIndex,
  CollegeCutoffResponse,
  CollegeIndexEntry,
  CollegePredictionRequest,
  CollegePredictionResponse,
  AttemptCategory,
  AttemptListResponse,
  AttemptReference,
  ExamId,
  ExamIndexMode,
  ExamIndexResponse,
  FormulaCatalog,
  FormulaTopicData,
  NotesPdfUrl,
  NotesSubjectIndex,
  NotesSubjectId,
  SyllabusIndex,
  SyllabusPdfUrl,
  NcertBook,
  NcertExerciseIndex,
  NcertExercisePdf,
  NcertExerciseQuestionPage,
  NcertExerciseSubjectId,
  CreateAttemptPayload,
  QuizAttempt,
  QuestionPage,
  ExamDefinition,
} from '../../types/exam.types';

interface ContentRequest {
  url: string;
  params?: Record<string, string | number>;
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
}

interface ContentApiError {
  status: number | 'FETCH_ERROR';
  message: string;
}

interface ExamRequest {
  examId: ExamId;
  mode: ExamIndexMode;
}

function userIdFromState(state: unknown): string | undefined {
  return isRecord(state) && isRecord(state.auth) && isRecord(state.auth.user) &&
    typeof state.auth.user.id === 'string' ? state.auth.user.id : undefined;
}

function parseStudyProgress(value: unknown): StudyChapterProgress[] {
  if (!isRecord(value) || !isRecord(value.data) || !Array.isArray(value.data.progress) ||
      value.data.progress.length > 2000) throw new Error('Study progress response is invalid.');
  return value.data.progress.map((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.examId !== 'string' || typeof entry.bookId !== 'string' ||
        typeof entry.bookTitle !== 'string' || !['BIOLOGY', 'CHEMISTRY', 'MATHEMATICS', 'PHYSICS'].includes(String(entry.subject)) ||
        typeof entry.chapterId !== 'string' || typeof entry.chapterTitle !== 'string' ||
        (entry.status !== 'in_progress' && entry.status !== 'completed') ||
        !Number.isSafeInteger(entry.completedQuestions) || Number(entry.completedQuestions) < 1 ||
        !Number.isSafeInteger(entry.totalQuestions) || Number(entry.totalQuestions) < Number(entry.completedQuestions) ||
        typeof entry.updatedAt !== 'string' || !Number.isFinite(Date.parse(entry.updatedAt))) {
      throw new Error('Study progress response is invalid.');
    }
    return {
      examId: entry.examId,
      bookId: entry.bookId,
      bookTitle: entry.bookTitle,
      subject: entry.subject as StudyChapterProgress['subject'],
      chapterId: entry.chapterId,
      chapterTitle: entry.chapterTitle,
      status: entry.status,
      completedQuestions: Number(entry.completedQuestions),
      totalQuestions: Number(entry.totalQuestions),
      updatedAt: entry.updatedAt,
    };
  });
}

const baseQuery: BaseQueryFn<ContentRequest, unknown, ContentApiError> = async (
  { url, params, method, body },
  { signal, getState },
) => {
  const initialState: unknown = getState();
  const initialUserId = isRecord(initialState) && isRecord(initialState.auth) &&
    isRecord(initialState.auth.user) ? initialState.auth.user.id : undefined;
  const requestConfig = {
    params,
    signal,
    ...(typeof initialUserId === 'string' ? {
      authUserId: initialUserId,
      authRevision: currentSessionRevision(),
    } : {}),
  };
  try {
    const response = method === 'POST'
      ? await apiClient.post<unknown>(url, body, requestConfig)
      : method === 'DELETE'
        ? await apiClient.delete<unknown>(url, requestConfig)
        : await apiClient.get<unknown>(url, requestConfig);
    const finalState: unknown = getState();
    const finalUserId = isRecord(finalState) && isRecord(finalState.auth) &&
      isRecord(finalState.auth.user) ? finalState.auth.user.id : undefined;
    if (initialUserId !== finalUserId) {
      return { error: { status: 'FETCH_ERROR', message: 'The account changed. Please retry.' } };
    }
    return { data: response.data };
  } catch (error) {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    const responseMessage =
      isAxiosError(error) &&
      typeof error.response?.data === 'object' &&
      error.response.data !== null &&
      'error' in error.response.data &&
      typeof error.response.data.error === 'object' &&
      error.response.data.error !== null &&
      'message' in error.response.data.error &&
      typeof error.response.data.error.message === 'string'
        ? error.response.data.error.message
        : undefined;
    const message =
      responseMessage ??
      (status === 401
        ? 'Your session has expired. Please sign in again.'
        : status === 404
          ? 'This content file is not available yet.'
          : status === 503
          ? 'Content is temporarily unavailable. Please try again shortly.'
          : 'Could not load content. Check your connection and retry.');
    return { error: { status: status ?? 'FETCH_ERROR', message } };
  }
};

export const contentApi = createApi({
  reducerPath: 'contentApi',
  baseQuery,
  tagTypes: ['Attempts', 'StudyProgress', 'MockTestHistory', 'NotificationInbox'],
  keepUnusedDataFor: 300,
  refetchOnMountOrArgChange: 120,
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: (builder) => ({
    getStudyProgress: builder.query<StudyChapterProgress[], { userId: string }>({
      async queryFn({ userId }, api, _extraOptions, runQuery) {
        if (userIdFromState(api.getState()) !== userId) {
          return { error: { status: 'FETCH_ERROR', message: 'The account changed. Please retry.' } };
        }
        const response = await runQuery({ url: '/study/progress' });
        if (response.error) return { error: response.error };
        if (userIdFromState(api.getState()) !== userId) {
          return { error: { status: 'FETCH_ERROR', message: 'The account changed. Please retry.' } };
        }
        try {
          return { data: parseStudyProgress(response.data) };
        } catch (error) {
          return { error: { status: 'FETCH_ERROR', message: error instanceof Error ? error.message : 'Study progress response is invalid.' } };
        }
      },
      providesTags: (_result, _error, { userId }) => [{ type: 'StudyProgress', id: userId }],
    }),
    saveStudyProgress: builder.mutation<StudyChapterProgress | null, {
      userId: string;
      examId: string;
      bookId: string;
      bookTitle: string;
      subject: StudyChapterProgress['subject'];
      chapterId: string;
      chapterTitle: string;
      completedQuestions: number;
      totalQuestions: number;
    }>({
      async queryFn({ userId, ...body }, api, _extraOptions, runQuery) {
        if (userIdFromState(api.getState()) !== userId) {
          return { error: { status: 'FETCH_ERROR', message: 'The account changed. Please retry.' } };
        }
        const response = await runQuery({ url: '/study/progress', method: 'POST', body });
        if (response.error) return { error: response.error };
        if (userIdFromState(api.getState()) !== userId) {
          return { error: { status: 'FETCH_ERROR', message: 'The account changed. Please retry.' } };
        }
        try {
          const progress = isRecord(response.data) && isRecord(response.data.data)
            ? response.data.data.progress
            : undefined;
          if (progress === null) return { data: null };
          const parsed = parseStudyProgress({ data: { progress: [progress] } });
          return { data: parsed[0] };
        } catch (error) {
          return { error: { status: 'FETCH_ERROR', message: error instanceof Error ? error.message : 'Study progress response is invalid.' } };
        }
      },
      invalidatesTags: (_result, _error, { userId }) => [{ type: 'StudyProgress', id: userId }],
    }),
    getExamCatalog: builder.query<ExamDefinition[], void>({
      query: () => ({ url: endpoints.examCatalog }),
      transformResponse: (response: unknown) => parseExamCatalog(response),
    }),
    getExamIndex: builder.query<ExamIndexResponse, ExamRequest>({
      query: ({ examId, mode }) => ({ url: endpoints.examIndex(examId, mode) }),
    }),
    getFormulaCatalog: builder.query<FormulaCatalog, void>({
      query: () => ({ url: endpoints.contentIndex('formulas') }),
      transformResponse: (response: { data: FormulaCatalog }) => response.data,
    }),
    getNotesSubject: builder.query<NotesSubjectIndex, NotesSubjectId>({
      query: (subject) => ({ url: endpoints.notesSubjectIndex(subject) }),
      transformResponse: (response: { data: NotesSubjectIndex }) => response.data,
      keepUnusedDataFor: 300,
    }),
    getNotesPdfUrl: builder.query<NotesPdfUrl, { subject: NotesSubjectId; path: string }>({
      query: ({ subject, path }) => ({
        url: endpoints.notesPdf(subject),
        params: { path },
      }),
      transformResponse: (response: { data: NotesPdfUrl }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getStudyLibrary: builder.query<StudyLibrary, { exam: string; subject: string }>({
      query: ({ exam, subject }) => ({
        url: endpoints.studyIndex,
        params: { exam, subject },
      }),
      transformResponse: (response: { data: StudyLibrary }) => response.data,
      keepUnusedDataFor: 300,
    }),
    getStudyChapter: builder.query<StudyChapterContent, { exam: string; book: string; chapter: string }>({
      query: ({ exam, book, chapter }) => ({
        url: endpoints.studyChapter,
        params: { exam, book, chapter },
      }),
      transformResponse: (response: { data: StudyChapterContent }) => response.data,
      keepUnusedDataFor: 300,
    }),
    getStudyChapterPdf: builder.query<StudyChapterPdf, { exam: string; book: string; chapter: string }>({
      query: ({ exam, book, chapter }) => ({
        url: endpoints.studyPdf,
        params: { exam, book, chapter },
      }),
      transformResponse: (response: { data: StudyChapterPdf }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getSyllabusIndex: builder.query<SyllabusIndex, void>({
      query: () => ({ url: endpoints.syllabusIndex }),
      transformResponse: (response: { data: SyllabusIndex }) => response.data,
      keepUnusedDataFor: 300,
    }),
    getSyllabusPdfUrl: builder.query<SyllabusPdfUrl, string>({
      query: (path) => ({
        url: endpoints.syllabusPdf,
        params: { path },
      }),
      transformResponse: (response: { data: SyllabusPdfUrl }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getCbseIndex: builder.query<CbseIndex, void>({
      query: () => ({ url: endpoints.contentIndex('cbse') }),
      transformResponse: (response: { data: CbseIndex }) => response.data,
    }),
    getNcertIndex: builder.query<NcertBook[], void>({
      query: () => ({ url: endpoints.contentIndex('ncert') }),
      transformResponse: (response: { data: NcertBook[] }) => response.data,
    }),
    getNcertQuestion: builder.query<
      QuestionPage,
      { bookId: string; path: string; page: number }
    >({
      query: ({ bookId, path, page }) => ({
        url: endpoints.contentFile('ncert'),
        params: { subject: bookId, path, page, pageSize: 1 },
      }),
      transformResponse: (response: { data: QuestionPage }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getNcertExerciseIndex: builder.query<
      NcertExerciseIndex,
      { subject: NcertExerciseSubjectId; refreshNonce: number }
    >({
      query: ({ subject, refreshNonce }) => ({
        url: endpoints.ncertBooksIndex,
        params: { subject, refresh: refreshNonce ? '1' : '0' },
      }),
      transformResponse: (response: { data: NcertExerciseIndex }) => response.data,
      keepUnusedDataFor: 300,
    }),
    getNcertExerciseQuestion: builder.query<
      NcertExerciseQuestionPage,
      { subject: NcertExerciseSubjectId; classLevel: '11' | '12'; file: string; page: number }
    >({
      query: ({ subject, classLevel, file, page }) => ({
        url: endpoints.ncertBooksQuestion,
        params: { subject, classLevel, file, page },
      }),
      transformResponse: (response: { data: NcertExerciseQuestionPage }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getNcertExercisePdf: builder.query<
      NcertExercisePdf,
      { subject: NcertExerciseSubjectId; classLevel: '11' | '12'; file: string }
    >({
      query: ({ subject, classLevel, file }) => ({
        url: endpoints.ncertBooksPdf,
        params: { subject, classLevel, file },
      }),
      transformResponse: (response: { data: NcertExercisePdf }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getCollegeIndex: builder.query<CollegeIndexEntry[], void>({
      query: () => ({ url: endpoints.collegeIndex }),
      transformResponse: (response: { data: CollegeIndexEntry[] }) => response.data,
    }),
    getCollegeCutoff: builder.query<
      CollegeCutoffResponse,
      { id: string; year: string }
    >({
      query: ({ id, year }) => ({
        url: endpoints.collegeCutoff,
        params: { id, year },
      }),
      transformResponse: (response: { data: CollegeCutoffResponse }) => response.data,
      keepUnusedDataFor: 300,
    }),
    predictColleges: builder.mutation<CollegePredictionResponse, CollegePredictionRequest>({
      query: (body) => ({
        url: endpoints.predictColleges,
        method: 'POST',
        body,
      }),
      transformResponse: (response: { data: CollegePredictionResponse }) => response.data,
    }),
    getExamFile: builder.query<QuestionPage, ExamRequest & { path: string; page: number; pageSize?: number }>({
      query: ({ examId, mode, path, page, pageSize = 20 }) => ({
        url: endpoints.examFile(examId, mode),
        params: { path, page, pageSize },
      }),
      transformResponse: (response: { data: QuestionPage }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getCbseQuestions: builder.query<QuestionPage, { path: string; page: number; pageSize?: number }>({
      query: ({ path, page, pageSize = 20 }) => ({
        url: endpoints.contentFile('cbse'),
        params: { path, page, pageSize },
      }),
      transformResponse: (response: { data: QuestionPage }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getFormulaTopic: builder.query<FormulaTopicData, string>({
      query: (path) => ({
        url: endpoints.contentFile('formulas'),
        params: { path },
      }),
      transformResponse: (response: { data: FormulaTopicData }) => response.data,
      keepUnusedDataFor: 30,
    }),
    getAttempts: builder.query<AttemptListResponse, { category?: AttemptCategory; page?: number }>({
      query: ({ category, page = 1 }) => ({
        url: endpoints.attempts,
        params: { ...(category ? { category } : {}), page, pageSize: 25 },
      }),
      providesTags: ['Attempts'],
    }),
    getAttempt: builder.query<QuizAttempt, string>({
      query: (id) => ({ url: endpoints.attempt(id) }),
      transformResponse: (response: { attempt: QuizAttempt }) => response.attempt,
    }),
    saveAttempt: builder.mutation<{ attempt: AttemptReference }, CreateAttemptPayload>({
      query: (attempt) => ({
        url: endpoints.attempts,
        method: 'POST',
        body: attempt,
      }),
      invalidatesTags: ['Attempts'],
    }),
  }),
});

export const {
  useGetStudyProgressQuery,
  useSaveStudyProgressMutation,
  useGetExamCatalogQuery,
  useGetExamIndexQuery,
  useGetFormulaCatalogQuery,
  useGetNotesSubjectQuery,
  useGetNotesPdfUrlQuery,
  useGetStudyLibraryQuery,
  useGetStudyChapterQuery,
  useGetStudyChapterPdfQuery,
  useGetSyllabusIndexQuery,
  useGetSyllabusPdfUrlQuery,
  useGetCbseIndexQuery,
  useGetNcertIndexQuery,
  useGetNcertQuestionQuery,
  useGetNcertExerciseIndexQuery,
  useGetNcertExerciseQuestionQuery,
  useGetNcertExercisePdfQuery,
  useGetCollegeIndexQuery,
  useGetCollegeCutoffQuery,
  usePredictCollegesMutation,
  useGetExamFileQuery,
  useLazyGetExamFileQuery,
  useGetCbseQuestionsQuery,
  useLazyGetCbseQuestionsQuery,
  useGetFormulaTopicQuery,
  useGetAttemptsQuery,
  useGetAttemptQuery,
  useSaveAttemptMutation,
} = contentApi;

export const contentQueryOptions = {
  pollingInterval: 180_000,
  skipPollingIfUnfocused: true,
  refetchOnMountOrArgChange: 60,
} as const;

export function getContentErrorMessage(error: unknown, fallback: string): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return fallback;
}