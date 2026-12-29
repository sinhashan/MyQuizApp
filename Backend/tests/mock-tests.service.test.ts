import assert from 'node:assert/strict';
import test from 'node:test';

import {
  completeMockTest, getMockTest, getMockTestReview, mockTestCompletion, mockTestIndex,
} from '../src/services/mock-tests.service.ts';
import { withBindings, type Bindings } from '../src/config/env.ts';
import type { BucketMetadata, PrivateBucket } from '../src/types/platform.ts';
import { verifyAssetUrl } from '../src/utils/media.ts';

const testJson = {
  subjects: {
    physics: {
      chapters: ['Motion'],
      questions: [{
        id: 1,
        type: 'MCQ',
        question: 'What is speed?',
        options: ['Distance per time', 'Force'],
        correct_answer: 'Distance per time',
        explanation: 'Speed is distance divided by time.',
        question_images: ['images/diagram.png'],
        diagrams: [],
        options_images: [],
        option_image_groups: [[], []],
        explanation_images: [],
        answer_images: [],
        correct_answer_marke: '+4',
        wrong: '-1',
      }],
    },
  },
};

class MockBucket implements PrivateBucket {
  readonly files = new Map<string, Uint8Array>([
    ['All_Exam_Mock_Test/JEE_MAINS/index.json', new TextEncoder().encode(JSON.stringify({
      DAILY: {
        '26-12-2026': { files: '26-12-2026.json' },
        '25-12-2026': { files: '25-12-2026.json' },
      },
      WEEKLY: {},
      MONTHLY: {},
    }))],
    ['All_Exam_Mock_Test/JEE_MAINS/DAILY/26-12-2026/26-12-2026.json',
      new TextEncoder().encode(JSON.stringify(testJson))],
    ['All_Exam_Mock_Test/JEE_MAINS/DAILY/25-12-2026/25-12-2026.json', new Uint8Array()],
    ['All_Exam_Mock_Test/JEE_MAINS/DAILY/26-12-2026/images/diagram.png', new Uint8Array([1, 2, 3])],
  ]);

  async get(key: string) {
    const bytes = this.files.get(key);
    if (!bytes) return null;
    return {
      key, size: bytes.byteLength, etag: 'etag', version: 'v1',
      body: new ReadableStream<Uint8Array>(),
      async arrayBuffer() { return bytes.slice().buffer; },
    };
  }

  async head(key: string): Promise<BucketMetadata | null> {
    const bytes = this.files.get(key);
    return bytes ? { key, size: bytes.byteLength, etag: 'etag', version: 'v1' } : null;
  }

  async put() { throw new Error('not used'); }
  async delete() { throw new Error('not used'); }

  async list(options: { prefix: string; limit: number }) {
    const objects = [...this.files.entries()]
      .filter(([key]) => key.startsWith(options.prefix))
      .slice(0, options.limit)
      .map(([key, bytes]) => ({ key, size: bytes.byteLength, etag: 'etag', version: 'v1' }));
    return { objects, truncated: false };
  }
}

function bindings(store: MockBucket, completed = false): Bindings {
  const limiter = { limit: async () => ({ success: true }) };
  const statement = {
    bind() { return this; },
    async first() { return completed ? { completed: 1 } : null; },
    async all() { return { success: true, results: [] }; },
    async run() { return { success: true, results: [], meta: { changes: 0 } }; },
  };
  return {
    DB: { prepare: () => statement } as unknown as Bindings['DB'],
    CONTENT_BUCKET: store,
    MOCK_TEST_BUCKET: store,
    IP_RATE_LIMITER: limiter,
    USER_RATE_LIMITER: limiter,
    ENVIRONMENT: 'development',
    FIREBASE_PROJECT_ID: 'myquizapp-81df3',
    CORS_ORIGINS: 'http://localhost:8081',
    SERVER_URL: 'https://myquizapp-api-development.example.workers.dev',
    R2_BUCKET_NAME: 'quiz-app-all-data',
    ASSET_SIGNING_SECRET: 'test-secret-with-more-than-thirty-two-characters',
  };
}

test('only dates with non-empty indexed R2 test objects are selectable', async () => {
  const store = new MockBucket();
  const index = await withBindings(bindings(store), () => mockTestIndex('JEE_MAINS'));
  assert.deepEqual(index.cadences.DAILY.dates, ['26-12-2026']);
  assert.deepEqual(index.cadences.WEEKLY.dates, []);
  assert.deepEqual(index.cadences.MONTHLY.dates, []);
});

test('serves questions without answer keys until the review request', async () => {
  const store = new MockBucket();
  const { publicQuiz, review } = await withBindings(bindings(store, true), async () => ({
    publicQuiz: await getMockTest('JEE_MAINS', 'DAILY', '26-12-2026'),
    review: await getMockTestReview('user-1', 'JEE_MAINS', 'DAILY', '26-12-2026'),
  }));
  assert.equal(publicQuiz.questions.length, 1);
  assert.equal('correctAnswer' in publicQuiz.questions[0], false);
  assert.equal('explanation' in publicQuiz.questions[0], false);
  assert.match(publicQuiz.questions[0].questionImages[0], /\/api\/assets\?/);
  assert.equal(review.questions[0].correctAnswer, 'Distance per time');
  assert.equal(review.questions[0].explanation, 'Speed is distance divided by time.');
  assert.equal(
    await verifyAssetUrl(new URL(publicQuiz.questions[0].questionImages[0]),
      bindings(store, true).ASSET_SIGNING_SECRET),
    'All_Exam_Mock_Test/JEE_MAINS/DAILY/26-12-2026/images/diagram.png',
  );
});

test('does not reveal review answers until the user has a recorded completion', async () => {
  const store = new MockBucket();
  await assert.rejects(
    withBindings(bindings(store), () => getMockTestReview('user-1', 'JEE_MAINS', 'DAILY', '26-12-2026')),
    /Submit this mock test/,
  );
});

test('returns completion status for one user, exam, cadence, and date', async () => {
  const store = new MockBucket();
  const row = {
    attempt_id: 'attempt-already-taken',
    exam: 'JEE_MAINS',
    cadence: 'DAILY',
    test_date: '26-12-2026',
    completed_at: '2026-12-26T06:00:00.000Z',
    title: 'JEE Mains daily mock test',
    question_count: 1,
    answered_count: 1,
    score: 4,
    max_score: 4,
    correct_count: 1,
    wrong_count: 0,
    unanswered_count: 0,
    duration_seconds: 42,
  };
  const db = {
    prepare(sql: string) {
      assert.match(sql, /WHERE user_id=\? AND exam=\? AND cadence=\? AND test_date=\?/);
      return {
        bind(...values: unknown[]) {
          assert.deepEqual(values, ['user-1', 'JEE_MAINS', 'DAILY', '26-12-2026']);
          return this;
        },
        async first() { return row; },
      };
    },
  };
  const completion = await withBindings({
    ...bindings(store),
    DB: db as unknown as Bindings['DB'],
  }, () => mockTestCompletion('user-1', 'JEE_MAINS', 'DAILY', '26-12-2026'));
  assert.deepEqual(completion, {
    attemptId: 'attempt-already-taken',
    exam: 'JEE_MAINS',
    cadence: 'DAILY',
    date: '26-12-2026',
    title: 'JEE Mains daily mock test',
    completedAt: '2026-12-26T06:00:00.000Z',
    questionCount: 1,
    answeredCount: 1,
    score: 4,
    maxScore: 4,
    correctCount: 1,
    wrongCount: 0,
    unansweredCount: 0,
    durationSeconds: 42,
  });
});

test('rejects a second distinct submission for a completed mock test date', async () => {
  const store = new MockBucket();
  let contentRead = false;
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async first() { return { attempt_id: 'attempt-already-taken' }; },
      };
    },
  };
  const guardedStore = {
    ...store,
    async get(key: string) {
      contentRead = true;
      return store.get(key);
    },
  } as MockBucket;
  await assert.rejects(withBindings({
    ...bindings(guardedStore),
    DB: db as unknown as Bindings['DB'],
  }, () => completeMockTest('user-1', 'JEE_MAINS', 'DAILY', '26-12-2026', {
    attemptId: 'attempt-second-submission',
    answers: [{ questionId: 'physics-1', answer: 'Distance per time' }],
    durationSeconds: 42,
  })), (error: unknown) => {
    assert.equal((error as { status?: number }).status, 409);
    assert.match((error as Error).message, /already been completed/);
    return true;
  });
  assert.equal(contentRead, false);
});

test('scores a mock submission on the server and persists only its summary', async () => {
  const store = new MockBucket();
  const writes: unknown[][] = [];
  const statements: string[] = [];
  let persisted: Record<string, unknown> | null = null;
  const db = {
    prepare(sql: string) {
      statements.push(sql);
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) { values = args; return this; },
        async run() {
          writes.push(values);
          if (sql.includes('INSERT INTO mock_test')) {
            persisted = {
              exam: values[2], cadence: values[3], test_date: values[4], completed_at: values[5],
              title: values[6], question_count: values[7], answered_count: values[8],
              score: values[9], max_score: values[10], correct_count: values[11],
              wrong_count: values[12], unanswered_count: values[13], duration_seconds: values[14],
            };
          }
          return { success: true, results: [], meta: { changes: 1 } };
        },
        async first() { return persisted; },
        async all() { return { success: true, results: [] }; },
      };
    },
  };
  const completion = await withBindings({
    ...bindings(store),
    DB: db as unknown as Bindings['DB'],
  }, () => completeMockTest('user-1', 'JEE_MAINS', 'DAILY', '26-12-2026', {
    attemptId: 'attempt-123456',
    answers: [{ questionId: 'physics-1', answer: 'Distance per time' }],
    durationSeconds: 42,
    expectedSummary: {
      questionCount: 1, answeredCount: 1, score: 4, maxScore: 4,
      correctCount: 1, wrongCount: 0, unansweredCount: 0,
    },
  }));
  assert.equal(completion.attemptId, 'attempt-123456');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].length, 15);
  const insert = statements.find((statement) => statement.includes('INSERT INTO mock_test'));
  assert.ok(insert);
  assert.match(insert, /score,max_score,correct_count,wrong_count,unanswered_count,duration_seconds/);
  assert.doesNotMatch(insert, /selectedOption|correctAnswer|explanation|answers\s*TEXT/i);
  assert.equal(completion.questionCount, 1);
  assert.equal(completion.score, 4);
  assert.equal(completion.maxScore, 4);
  assert.equal(completion.correctCount, 1);
  assert.equal(completion.durationSeconds, 42);
  assert.equal(writes[0].includes('Distance per time'), false);
});

test('rejects legacy summary sync when its saved result differs from the current test', async () => {
  const store = new MockBucket();
  let databaseRead = false;
  const db = {
    prepare(sql: string) {
      databaseRead = true;
      assert.match(sql, /SELECT attempt_id FROM mock_test/);
      return {
        bind() { return this; },
        async first() { return null; },
      };
    },
  };
  await assert.rejects(withBindings({
    ...bindings(store),
    DB: db as unknown as Bindings['DB'],
  }, () => completeMockTest('user-1', 'JEE_MAINS', 'DAILY', '26-12-2026', {
    attemptId: 'attempt-123456',
    answers: [{ questionId: 'physics-1', answer: 'Distance per time' }],
    durationSeconds: 0,
    expectedSummary: {
      questionCount: 1, answeredCount: 1, score: 3, maxScore: 4,
      correctCount: 1, wrongCount: 0, unansweredCount: 0,
    },
  })), /does not match the currently published mock test/);
  assert.equal(databaseRead, true);
});

test('rejects an invalid calendar date before reading R2', async () => {
  const store = new MockBucket();
  await assert.rejects(
    withBindings(bindings(store), () => getMockTest('JEE_MAINS', 'DAILY', '31-02-2026')),
    /valid mock test date/,
  );
});
