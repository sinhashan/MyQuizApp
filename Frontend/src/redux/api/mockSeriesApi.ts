import type { AppDispatch, RootState } from '../store';
import { contentApi } from './contentApi';
import { quizFailure, QuizRequestError } from '../../features/quiz-core/errors';
import { createSingleflight } from '../../features/quiz-core/requests';
import { buildAnswers, resultForQuiz } from '../../features/quiz-core/model';
import {
  parseSeriesHistory, parseSeriesNext, parseSeriesProgress, parseSeriesResultResponse,
  parseSeriesReview, parseSeriesSession,
  type SeriesCadence, type SeriesExam, type SeriesHistory, type SeriesNextResponse,
  type SeriesProgressEntry,
} from '../../features/mock-series/model';
import type { DailyAnswers, DailyQuiz, DailyQuizReview, DailyResult, DailyTestSession } from '../../features/quiz-core/model';

const resultFlights = createSingleflight<DailyResult | null>();
const submissionFlights = createSingleflight<DailyResult>();
let identityGeneration = 0;

function requestKey(userId: string, quizId: string) {
  return `${encodeURIComponent(userId)}:${encodeURIComponent(quizId)}`;
}

function hasIdentity(state: unknown, userId: string): boolean {
  if (typeof state !== 'object' || state === null || !('auth' in state)) return false;
  const auth = state.auth;
  if (typeof auth !== 'object' || auth === null || !('user' in auth)) return false;
  const user = auth.user;
  return typeof user === 'object' && user !== null && 'id' in user && user.id === userId;
}

function identityError() {
  return { error: { status: 401, message: 'Sign in to load your mock tests.' } };
}

function identityGuard(getState: () => unknown, userId: string) {
  const generation = identityGeneration;
  return () => generation === identityGeneration && hasIdentity(getState(), userId);
}

function failure(error: unknown) {
  return { error: quizFailure(error) };
}

function examCadenceFromId(quizId: string): { exam: SeriesExam; cadence: SeriesCadence } | null {
  const match = /^(jee|neet|bitsat|cbse|aiims)-(daily|weekly|monthly)-\d{1,6}$/.exec(quizId.toLowerCase());
  if (!match) return null;
  return { exam: match[1].toUpperCase() as SeriesExam, cadence: match[2].toUpperCase() as SeriesCadence };
}

export const mockSeriesApi = contentApi.injectEndpoints({
  endpoints: (builder) => ({
    getSeriesProgress: builder.query<SeriesProgressEntry[], { userId: string }>({
      keepUnusedDataFor: 300,
      async queryFn({ userId }, api, _options, baseQuery) {
        const isCurrentUser = identityGuard(api.getState, userId);
        if (!userId || !isCurrentUser()) return identityError();
        const response = await baseQuery({ url: '/mock-series/progress' });
        if (!isCurrentUser()) return identityError();
        if (response.error) return failure(new QuizRequestError(
          response.error.status, undefined, response.error.message,
        ));
        try { return { data: parseSeriesProgress(response.data) }; }
        catch (error) { return failure(error); }
      },
    }),
    getSeriesNext: builder.query<SeriesNextResponse,
      { userId: string; exam: SeriesExam; cadence: SeriesCadence; readOnly?: boolean }>({
      keepUnusedDataFor: 60,
      async queryFn({ userId, exam, cadence, readOnly }, api, _options, baseQuery) {
        const isCurrentUser = identityGuard(api.getState, userId);
        if (!userId || !isCurrentUser()) return identityError();
        const response = await baseQuery({
          url: '/mock-series/next',
          params: { exam, cadence, ...(readOnly ? { readOnly: 'true' } : {}) },
        });
        if (!isCurrentUser()) return identityError();
        if (response.error) return failure(new QuizRequestError(
          response.error.status, undefined, response.error.message,
        ));
        try { return { data: parseSeriesNext(response.data, exam, cadence) }; }
        catch (error) { return failure(error); }
      },
    }),
    getSeriesResult: builder.query<DailyResult | null, { userId: string; quizId: string }>({
      keepUnusedDataFor: 0,
      async queryFn({ userId, quizId }, api, _options, baseQuery) {
        const isCurrentUser = identityGuard(api.getState, userId);
        if (!isCurrentUser()) return identityError();
        try {
          const result = await resultFlights.run(requestKey(userId, quizId), async () => {
            if (!isCurrentUser()) throw new QuizRequestError(401);
            const response = await baseQuery({
              url: `/mock-series/${encodeURIComponent(quizId)}/result`,
            });
            if (response.error?.status === 404) return null;
            if (response.error) throw new QuizRequestError(response.error.status, undefined, response.error.message);
            return parseSeriesResultResponse(response.data, quizId);
          });
          if (!isCurrentUser()) return identityError();
          return { data: result };
        } catch (error) { return failure(error); }
      },
    }),
    getSeriesReview: builder.query<DailyQuizReview, { userId: string; quizId: string }>({
      keepUnusedDataFor: 0,
      async queryFn({ userId, quizId }, api, _options, baseQuery) {
        const isCurrentUser = identityGuard(api.getState, userId);
        if (!isCurrentUser()) return identityError();
        const parsed = examCadenceFromId(quizId);
        if (!parsed) return failure(new Error('Invalid mock test id.'));
        const response = await baseQuery({
          url: `/mock-series/${encodeURIComponent(quizId)}/review`,
        });
        if (!isCurrentUser()) return identityError();
        if (response.error) return failure(new QuizRequestError(
          response.error.status, undefined, response.error.message,
        ));
        try { return { data: parseSeriesReview(response.data, quizId, parsed.exam, parsed.cadence) }; }
        catch (error) { return failure(error); }
      },
    }),
    getSeriesHistory: builder.query<SeriesHistory, { userId: string; page: number }>({
      keepUnusedDataFor: 0,
      async queryFn({ userId, page }, api, _options, baseQuery) {
        const isCurrentUser = identityGuard(api.getState, userId);
        if (!isCurrentUser()) return identityError();
        const response = await baseQuery({ url: '/mock-series/history', params: { page, pageSize: 20 } });
        if (!isCurrentUser()) return identityError();
        if (response.error) return failure(new QuizRequestError(
          response.error.status, undefined, response.error.message,
        ));
        try { return { data: parseSeriesHistory(response.data) }; }
        catch (error) { return failure(error); }
      },
    }),
    startSeriesTest: builder.mutation<DailyTestSession, { userId: string; quiz: DailyQuiz }>({
      async queryFn({ userId, quiz }, api, _options, baseQuery) {
        const isCurrentUser = identityGuard(api.getState, userId);
        if (!isCurrentUser()) return identityError();
        const response = await baseQuery({
          url: `/mock-series/${encodeURIComponent(quiz.id)}/start`,
          method: 'POST',
        });
        if (!isCurrentUser()) return identityError();
        if (response.error) return failure(new QuizRequestError(
          response.error.status, undefined, response.error.message,
        ));
        try { return { data: parseSeriesSession(response.data, quiz) }; }
        catch (error) { return failure(error); }
      },
    }),
    submitSeriesTest: builder.mutation<DailyResult,
      { userId: string; quiz: DailyQuiz; selected: DailyAnswers }>({
      async queryFn({ userId, quiz, selected }, api, _options, baseQuery) {
        const isCurrentUser = identityGuard(api.getState, userId);
        if (!isCurrentUser()) return identityError();
        try {
          const answers = buildAnswers(quiz, selected);
          const key = requestKey(userId, quiz.id);
          const result = await submissionFlights.run(key, async () => {
            if (!isCurrentUser()) throw new QuizRequestError(401);
            const response = await baseQuery({
              url: `/mock-series/${encodeURIComponent(quiz.id)}/submit`,
              method: 'POST',
              body: { answers },
            });
            if (!isCurrentUser()) throw new QuizRequestError(401);
            if (response.error) throw new QuizRequestError(response.error.status, undefined, response.error.message);
            const accepted = resultForQuiz(parseSeriesResultResponse(response.data, quiz.id), quiz);
            resultFlights.forget(key);
            return accepted;
          });
          if (!isCurrentUser()) return identityError();
          return { data: result };
        } catch (error) { return failure(error); }
      },
    }),
  }),
});

export const {
  useGetSeriesProgressQuery, useGetSeriesNextQuery, useLazyGetSeriesNextQuery,
  useGetSeriesResultQuery, useGetSeriesReviewQuery, useLazyGetSeriesReviewQuery, useGetSeriesHistoryQuery,
  useStartSeriesTestMutation, useSubmitSeriesTestMutation,
} = mockSeriesApi;

/** Warms progress + next-test cards so the mock test screen opens instantly. */
export async function prefetchMockSeries(dispatch: AppDispatch, userId: string): Promise<void> {
  if (!userId) return;
  const request = dispatch(mockSeriesApi.endpoints.getSeriesProgress.initiate(
    { userId }, { subscribe: false, forceRefetch: true },
  ));
  try { await request.unwrap(); } finally { request.unsubscribe(); }
}

export function selectSeriesUserId(state: RootState): string | undefined {
  return state.auth.user?.id;
}

export function clearMockSeriesMemory() {
  identityGeneration++;
  resultFlights.clear();
  submissionFlights.clear();
}
