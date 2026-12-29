import { contentApi } from './contentApi';
import {
  MOCK_TEST_CADENCES, MOCK_TEST_EXAMS, parseMockTestCompletionSummary,
  parseMockTestCalendar, parseMockTestQuiz,
  type MockTestCalendar, type MockTestCadence, type MockTestCompletionSummary as MockTestDateCompletion,
  type MockTestExam, type MockTestQuiz,
} from '../../features/mock-tests/model';

export interface MockTestRemoteHistory {
  total: number;
  completed: {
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
  }[];
}

export type MockTestCompletionSummary = MockTestDateCompletion;

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parseHistory(value: unknown): MockTestRemoteHistory {
  if (typeof value !== 'object' || value === null || !('total' in value) ||
      !Number.isSafeInteger(value.total) || Number(value.total) < 0 ||
      !('completed' in value) || !Array.isArray(value.completed) || value.completed.length > 500) {
    throw new Error('Mock test history is invalid. Please retry.');
  }
  const completed = value.completed.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null || !('attempt_id' in entry) ||
        typeof entry.attempt_id !== 'string' || !('exam' in entry) ||
        !MOCK_TEST_EXAMS.includes(entry.exam as MockTestExam) || !('cadence' in entry) ||
        !MOCK_TEST_CADENCES.includes(entry.cadence as MockTestCadence) || !('test_date' in entry) ||
        typeof entry.test_date !== 'string' || !/^\d{2}-\d{2}-\d{4}$/.test(entry.test_date) ||
        !('title' in entry) || typeof entry.title !== 'string' ||
        !('completed_at' in entry) || typeof entry.completed_at !== 'string' ||
        !Number.isFinite(Date.parse(entry.completed_at)) ||
        !('question_count' in entry) || !Number.isSafeInteger(entry.question_count) || Number(entry.question_count) < 0 ||
        !('answered_count' in entry) || !Number.isSafeInteger(entry.answered_count) || Number(entry.answered_count) < 0 ||
        !('score' in entry) || !isNonNegativeNumber(entry.score) ||
        !('max_score' in entry) || !isNonNegativeNumber(entry.max_score) || Number(entry.score) > Number(entry.max_score) ||
        !('correct_count' in entry) || !Number.isSafeInteger(entry.correct_count) || Number(entry.correct_count) < 0 ||
        !('wrong_count' in entry) || !Number.isSafeInteger(entry.wrong_count) || Number(entry.wrong_count) < 0 ||
        !('unanswered_count' in entry) || !Number.isSafeInteger(entry.unanswered_count) || Number(entry.unanswered_count) < 0 ||
        !('duration_seconds' in entry) || !Number.isSafeInteger(entry.duration_seconds) || Number(entry.duration_seconds) < 0) {
      throw new Error('Mock test history is invalid. Please retry.');
    }
    if (Number(entry.correct_count) + Number(entry.wrong_count) !== Number(entry.answered_count) ||
        Number(entry.answered_count) + Number(entry.unanswered_count) !== Number(entry.question_count)) {
      throw new Error('Mock test history is invalid. Please retry.');
    }
    return {
      attemptId: entry.attempt_id,
      exam: entry.exam as MockTestExam,
      cadence: entry.cadence as MockTestCadence,
      date: entry.test_date,
      title: entry.title,
      completedAt: entry.completed_at,
      questionCount: Number(entry.question_count),
      answeredCount: Number(entry.answered_count),
      score: Number(entry.score),
      maxScore: Number(entry.max_score),
      correctCount: Number(entry.correct_count),
      wrongCount: Number(entry.wrong_count),
      unansweredCount: Number(entry.unanswered_count),
      durationSeconds: Number(entry.duration_seconds),
    };
  });
  return { total: Number(value.total), completed };
}

export const mockTestsApi = contentApi.injectEndpoints({
  endpoints: (builder) => ({
    getMockTestCalendar: builder.query<MockTestCalendar, { userId: string; exam: MockTestExam }>({
      query: ({ exam }) => ({ url: `/mock-tests/${exam}/index` }),
      transformResponse: (response: unknown, _meta, { exam }) => parseMockTestCalendar(response, exam),
      keepUnusedDataFor: 30,
    }),
    getMockTestCompletion: builder.query<MockTestDateCompletion | null, {
      userId: string; exam: MockTestExam; cadence: MockTestCadence; date: string;
    }>({
      query: ({ exam, cadence, date }) => ({
        url: `/mock-tests/${exam}/${cadence}/${date}/completion`,
      }),
      transformResponse: (value: unknown) => {
        if (value === null) return null;
        const completion = parseMockTestCompletionSummary(value);
        if (!completion) throw new Error('Mock test completion status is invalid.');
        return completion;
      },
      keepUnusedDataFor: 0,
    }),
    getMockTestQuiz: builder.query<MockTestQuiz, {
      userId: string; exam: MockTestExam; cadence: MockTestCadence; date: string;
    }>({
      query: ({ exam, cadence, date }) => ({ url: `/mock-tests/${exam}/${cadence}/${date}` }),
      transformResponse: (response: unknown) => parseMockTestQuiz(response),
      keepUnusedDataFor: 0,
    }),
    getMockTestReview: builder.query<MockTestQuiz, {
      userId: string; exam: MockTestExam; cadence: MockTestCadence; date: string;
    }>({
      query: ({ exam, cadence, date }) => ({
        url: `/mock-tests/${exam}/${cadence}/${date}/review`,
      }),
      transformResponse: (response: unknown) => parseMockTestQuiz(response, true),
      keepUnusedDataFor: 0,
    }),
    completeMockTest: builder.mutation<MockTestCompletionSummary, {
      userId: string; exam: MockTestExam; cadence: MockTestCadence; date: string; attemptId: string;
      answers: { questionId: string; answer: string | null }[];
      durationSeconds: number;
      expectedSummary?: {
        questionCount: number;
        answeredCount: number;
        score: number;
        maxScore: number;
        correctCount: number;
        wrongCount: number;
        unansweredCount: number;
      };
    }>({
      query: ({ exam, cadence, date, attemptId, answers, durationSeconds, expectedSummary }) => ({
        url: `/mock-tests/${exam}/${cadence}/${date}/complete`,
        method: 'POST',
        body: { attemptId, answers, durationSeconds, ...(expectedSummary ? { expectedSummary } : {}) },
      }),
      transformResponse: (value: unknown) => {
        if (typeof value !== 'object' || value === null || !('attemptId' in value) ||
            typeof value.attemptId !== 'string' || !('completedAt' in value) ||
            typeof value.completedAt !== 'string' || !Number.isFinite(Date.parse(value.completedAt)) ||
            !('exam' in value) || !MOCK_TEST_EXAMS.includes(value.exam as MockTestExam) ||
            !('cadence' in value) || !MOCK_TEST_CADENCES.includes(value.cadence as MockTestCadence) ||
            !('date' in value) || typeof value.date !== 'string' ||
            !('title' in value) || typeof value.title !== 'string' ||
            !('questionCount' in value) || !Number.isSafeInteger(value.questionCount) ||
            !('answeredCount' in value) || !Number.isSafeInteger(value.answeredCount) ||
            !('score' in value) || !isNonNegativeNumber(value.score) ||
            !('maxScore' in value) || !isNonNegativeNumber(value.maxScore) ||
            !('correctCount' in value) || !Number.isSafeInteger(value.correctCount) ||
            !('wrongCount' in value) || !Number.isSafeInteger(value.wrongCount) ||
            !('unansweredCount' in value) || !Number.isSafeInteger(value.unansweredCount) ||
            !('durationSeconds' in value) || !Number.isSafeInteger(value.durationSeconds)) {
          throw new Error('Mock test completion response is invalid.');
        }
        return {
          attemptId: value.attemptId,
          exam: value.exam as MockTestExam,
          cadence: value.cadence as MockTestCadence,
          date: value.date,
          title: value.title,
          completedAt: value.completedAt,
          questionCount: Number(value.questionCount),
          answeredCount: Number(value.answeredCount),
          score: Number(value.score),
          maxScore: Number(value.maxScore),
          correctCount: Number(value.correctCount),
          wrongCount: Number(value.wrongCount),
          unansweredCount: Number(value.unansweredCount),
          durationSeconds: Number(value.durationSeconds),
        };
      },
      invalidatesTags: (_result, _error, { userId }) => [{ type: 'MockTestHistory', id: userId }],
    }),
    getMockTestHistory: builder.query<MockTestRemoteHistory, { userId: string }>({
      query: () => ({ url: '/mock-tests/history' }),
      transformResponse: parseHistory,
      providesTags: (_result, _error, { userId }) => [{ type: 'MockTestHistory', id: userId }],
      keepUnusedDataFor: 0,
    }),
  }),
});

export const {
  useGetMockTestCalendarQuery,
  useLazyGetMockTestCompletionQuery,
  useGetMockTestQuizQuery,
  useGetMockTestReviewQuery,
  useLazyGetMockTestReviewQuery,
  useCompleteMockTestMutation,
  useGetMockTestHistoryQuery,
} = mockTestsApi;
