import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDailyResultRecord,
  createExamAttemptRecord,
  createMockTestRecord,
  createRecordEnvelope,
  createSeriesResultRecord,
  createStudyProgressRecord,
  parseBackupBatch,
  parseBackupRecord,
  shouldMergeBackupRecord,
} from '../src/features/backup/backupModel.ts';

const userId = 'firebase-uid-1';
const quiz = {
  id: 'daily-2025-01-01',
  kind: 'daily',
  title: 'Daily practice',
  quizDate: '2025-01-01',
  publishAt: '2025-01-01T00:00:00+05:30',
  expiresAt: '2025-01-02T00:00:00+05:30',
  questions: [{
    id: 'q1',
    type: 'single',
    question: 'Choose one',
    options: ['A', 'B'],
    marks: 1,
  }],
  questionCount: 1,
  maxScore: 1,
};
const result = {
  quizId: quiz.id,
  title: quiz.title,
  quizDate: quiz.quizDate,
  score: 1,
  maxScore: 1,
  correctCount: 1,
  wrongCount: 0,
  unansweredCount: 0,
  submittedAt: '2025-01-01T12:00:00.000Z',
};

function examRecord(updatedAt = '2025-01-01T12:00:00.000Z') {
  const payload = {
    clientAttemptId: 'attempt-1',
    sourceType: 'exam',
    examId: 'jee-mains',
    contentMode: 'year-wise',
    contentPath: '2019/paper.json',
    title: 'JEE Main 2019',
    attemptType: 'test',
    questionCount: 1,
    answeredCount: 1,
    correctCount: 1,
    wrongCount: 0,
    unansweredCount: 0,
    markedCount: 0,
    durationSeconds: 30,
    responses: [{
      questionIndex: 0,
      questionId: 'question-1',
      selectedOption: 'A',
      isCorrect: true,
      markedForReview: false,
      visited: true,
    }],
  };
  return {
    ...createExamAttemptRecord(payload, 'jee', null, updatedAt, [{
      id: 'question-1',
      prompt: 'Choose one',
      questionImages: [],
      options: [
        { value: 'A', label: 'A', isCorrect: true },
        { value: 'B', label: 'B', isCorrect: false },
      ],
      answer: 'A',
      explanation: 'A is correct.',
    }]),
    updatedAt,
  };
}

test('validates account ownership and merges only newer local records', () => {
  const record = examRecord();
  const envelope = createRecordEnvelope(userId, record);
  assert.equal(parseBackupRecord(envelope, userId)?.recordId, 'attempt-1');
  assert.equal(parseBackupRecord(envelope, 'different-user'), null);
  assert.equal(shouldMergeBackupRecord(null, record), true);
  assert.equal(shouldMergeBackupRecord(examRecord('2025-01-02T12:00:00.000Z'), record), false);
  assert.equal(shouldMergeBackupRecord(record, examRecord('2025-01-02T12:00:00.000Z')), true);
});

test('normalizes previously grouped BITSAT and COMEDK backup categories', () => {
  const attempt = {
    clientAttemptId: 'bitsat-attempt-1',
    sourceType: 'exam',
    examId: 'bitsat',
    contentMode: 'year-wise',
    contentPath: 'BITSAT_DATA/2025/paper.json',
    title: 'BITSAT 2025',
    attemptType: 'test',
    questionCount: 1,
    answeredCount: 1,
    correctCount: 1,
    wrongCount: 0,
    unansweredCount: 0,
    markedCount: 0,
    durationSeconds: 30,
    responses: [{
      questionIndex: 0,
      questionId: 'question-1',
      selectedOption: 'A',
      isCorrect: true,
      markedForReview: false,
      visited: true,
    }],
  };
  const legacy = createExamAttemptRecord(attempt, 'bitsat', {
    id: 'server-attempt-1',
    category: 'bitsat',
    sourceType: 'exam',
    examId: 'bitsat',
    contentMode: 'year-wise',
    contentPath: attempt.contentPath,
    title: attempt.title,
    attemptType: 'test',
    questionCount: 1,
    answeredCount: 1,
    correctCount: 1,
    wrongCount: 0,
    unansweredCount: 0,
    markedCount: 0,
    durationSeconds: 30,
    createdAt: '2025-01-01T12:00:00.000Z',
  });
  const oldRecord = structuredClone(legacy);
  oldRecord.payload.category = 'jee';
  oldRecord.payload.serverAttempt.category = 'jee';
  const restored = parseBackupRecord(createRecordEnvelope(userId, oldRecord), userId);

  assert.equal(restored?.recordType, 'exam-attempt');
  if (restored?.recordType === 'exam-attempt') {
    assert.equal(restored.payload.category, 'bitsat');
    assert.equal(restored.payload.serverAttempt?.category, 'bitsat');
  }

  const staleServerSummary = structuredClone(oldRecord);
  staleServerSummary.payload.serverAttempt.durationSeconds += 1;
  const preserved = parseBackupRecord(createRecordEnvelope(userId, staleServerSummary), userId);
  assert.equal(preserved?.recordType, 'exam-attempt');
  if (preserved?.recordType === 'exam-attempt') {
    assert.equal(preserved.payload.serverAttempt, null);
    assert.equal(preserved.payload.payload.clientAttemptId, 'bitsat-attempt-1');
  }
});

test('rejects invalid exam responses and legacy quiz answers', () => {
  const invalidAttempt = examRecord();
  invalidAttempt.payload.payload.responses[0].questionIndex = 5;
  assert.equal(parseBackupRecord(createRecordEnvelope(userId, invalidAttempt), userId), null);

  const daily = createDailyResultRecord(quiz, result, { q1: 'A' });
  const invalidDaily = {
    ...daily,
    payload: { ...daily.payload, selected: { q1: 'not-an-option' } },
  };
  assert.equal(parseBackupRecord(createRecordEnvelope(userId, invalidDaily), userId), null);
});

test('keeps series mock-test scores and review data in portable local backup records', () => {
  const seriesQuiz = {
    ...quiz,
    id: 'jee-daily-0001',
    title: 'JEE Daily Mock Test 1',
  };
  const seriesResult = { ...result, quizId: seriesQuiz.id, title: seriesQuiz.title };
  const record = createSeriesResultRecord(seriesQuiz, seriesResult, { q1: 'A' }, {
    exam: 'JEE',
    cadence: 'DAILY',
    seq: 1,
  });
  const restored = parseBackupRecord(createRecordEnvelope(userId, record), userId);

  assert.equal(restored?.recordType, 'series-result');
  if (restored?.recordType === 'series-result') {
    assert.equal(restored.payload.result.score, seriesResult.score);
    assert.equal(restored.payload.series.exam, 'JEE');
    assert.deepEqual(restored.payload.selected, { q1: 'A' });
  }
});

test('backs up dated mock-test answers, solutions, and image links', () => {
  const attempt = {
    attemptId: 'mock-attempt-1',
    updatedAt: '2025-02-01T12:30:00.000Z',
    exam: 'JEE_MAINS',
    cadence: 'DAILY',
    date: '01-02-2025',
    title: 'Daily JEE Mock',
    quiz: {
      id: 'jee_mains-daily-01-02-2025',
      exam: 'JEE_MAINS',
      cadence: 'DAILY',
      date: '01-02-2025',
      quizDate: '2025-02-01',
      title: 'Daily JEE Mock',
      durationSeconds: 3600,
      questionCount: 1,
      maxScore: 4,
      subjects: ['Physics'],
      questions: [{
        id: 'q1',
        type: 'single',
        question: 'Question with an image?',
        options: ['A', 'B'],
        marks: 4,
        wrongMarks: -1,
        subject: 'Physics',
        questionImages: ['https://cdn.example.test/question.png'],
        optionImageGroups: [['https://cdn.example.test/option.png'], []],
        correctAnswer: 'A',
        explanation: 'A is correct.',
        explanationImages: ['https://cdn.example.test/solution.png'],
      }],
    },
    selected: { q1: 'A' },
    result: {
      score: 4,
      maxScore: 4,
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 0,
      submittedAt: '2025-02-01T12:00:00.000Z',
      durationSeconds: 1800,
    },
    synced: true,
  };
  const record = createMockTestRecord(attempt);
  const restored = parseBackupRecord(createRecordEnvelope(userId, record), userId);

  assert.equal(restored?.recordType, 'mock-test');
  if (restored?.recordType === 'mock-test') {
    assert.deepEqual(restored.payload.selected, { q1: 'A' });
    assert.equal(restored.payload.result.score, 4);
    assert.equal(restored.payload.quiz.questions[0].correctAnswer, 'A');
    assert.equal(restored.payload.quiz.questions[0].explanation, 'A is correct.');
    assert.deepEqual(restored.payload.quiz.questions[0].questionImages, [
      'https://cdn.example.test/question.png',
    ]);
    assert.deepEqual(restored.payload.quiz.questions[0].explanationImages, [
      'https://cdn.example.test/solution.png',
    ]);
  }

  const legacyAttempt = { ...attempt };
  delete legacyAttempt.updatedAt;
  const legacyRecord = createMockTestRecord(legacyAttempt);
  assert.equal(legacyRecord.updatedAt, attempt.result.submittedAt);

  const invalid = {
    ...record,
    payload: { ...record.payload, selected: { q1: 'not-an-option' } },
  };
  assert.equal(parseBackupRecord(createRecordEnvelope(userId, invalid), userId), null);
});

test('backs up per-chapter study status, selected options, and revealed answers', () => {
  const record = createStudyProgressRecord({
    examId: 'jee-mains',
    bookId: 'Physics_DC_Pandey',
    bookTitle: 'DC Pandey Mechanics - Volume 1',
    subject: 'PHYSICS',
    chapterId: 'basic-mathematics',
    chapterTitle: 'Basic Mathematics',
    questionCount: 2,
    questionStates: {
      'Exercises / Question 1': {
        solved: true,
        selectedOption: 'A',
        isCorrect: true,
        answerShown: true,
        solutionShown: false,
      },
    },
  });
  const restored = parseBackupRecord(createRecordEnvelope(userId, record), userId);

  assert.equal(restored?.recordType, 'study-progress');
  if (restored?.recordType === 'study-progress') {
    assert.equal(restored.payload.questionCount, 2);
    assert.deepEqual(restored.payload.questionStates['Exercises / Question 1'], {
      solved: true,
      selectedOption: 'A',
      isCorrect: true,
      answerShown: true,
      solutionShown: false,
    });
  }

  const invalid = {
    ...record,
    recordId: 'another-chapter',
  };
  assert.equal(parseBackupRecord(createRecordEnvelope(userId, invalid), userId), null);
});

test('accepts a valid incremental batch and rejects duplicate records', () => {
  const envelope = createRecordEnvelope(userId, examRecord());
  const batch = {
    schemaVersion: 1,
    ownerUid: userId,
    batchId: 'batch-1',
    createdAt: '2025-01-01T12:00:00.000Z',
    records: [envelope],
  };
  assert.equal(parseBackupBatch(batch, userId)?.records.length, 1);
  assert.equal(parseBackupBatch({ ...batch, records: [envelope, envelope] }, userId), null);
});

test('preserves complete exam review snapshots and rejects invalid snapshot assets', () => {
  const record = examRecord();
  const parsed = parseBackupRecord(createRecordEnvelope(userId, record), userId);
  assert.equal(parsed?.recordType, 'exam-attempt');
  if (parsed?.recordType === 'exam-attempt') {
    assert.equal(parsed.payload.questionSnapshot?.[0].answer, 'A');
    assert.equal(parsed.payload.questionSnapshot?.[0].explanation, 'A is correct.');
  }

  const invalid = structuredClone(record);
  invalid.payload.questionSnapshot[0].questionImages = ['javascript:alert(1)'];
  const recovered = parseBackupRecord(createRecordEnvelope(userId, invalid), userId);
  assert.equal(recovered?.recordType, 'exam-attempt');
  if (recovered?.recordType === 'exam-attempt') {
    assert.equal(recovered.payload.questionSnapshot, undefined);
    assert.equal(recovered.payload.payload.clientAttemptId, 'attempt-1');
  }
});

test('rejects legacy shared records', () => {
  const legacy = { ...examRecord(), sharedTransferId: 'transfer-1' };
  assert.equal(parseBackupRecord(createRecordEnvelope(userId, legacy), userId), null);
});
