import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { CustomButton } from '../../components/Button';
import { QuizPlayer } from '../../components/QuizPlayer';
import type { QuizPlayerQuestion } from '../../components/QuizPlayer';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { getContentErrorMessage } from '../../redux/api/contentApi';
import {
  useCompleteMockTestMutation, useGetMockTestQuizQuery,
} from '../../redux/api/mockTestsApi';
import { useAppSelector } from '../../redux/hooks';
import { quizStyles as styles } from '../quiz-core/styles';
import { colors } from '../../theme';
import {
  MOCK_TEST_CADENCE_COPY, MOCK_TEST_EXAM_LABELS, MOCK_TEST_EXAMS, MOCK_TEST_CADENCES,
  type MockTestAttempt, type MockTestCadence, type MockTestCompletionSummary,
  type MockTestExam, type MockTestQuiz,
} from './model';
import {
  clearMockTestDraft, getMockTestAttemptId, loadMockTestDraft, saveMockTestAttempt, saveMockTestDraft,
} from './localHistory';
import type { DailyAnswers } from '../quiz-core/model';

function QuizSession({ userId, quiz }: { userId: string; quiz: MockTestQuiz }) {
  const [selected, setSelected] = useState<DailyAnswers>({});
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));
  const [marked, setMarked] = useState<Set<number>>(() => new Set());
  const [clock, setClock] = useState(Date.now());
  const [draftReady, setDraftReady] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftWarning, setDraftWarning] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completionToNavigate, setCompletionToNavigate] = useState<MockTestCompletionSummary | null>(null);
  const [deadline] = useState(() => Date.now() + quiz.durationSeconds * 1000);
  const startedAt = useRef(Date.now());
  const [complete] = useCompleteMockTestMutation();
  const lock = useRef(false);
  const autoSubmitStarted = useRef(false);
  const mounted = useRef(true);
  const draftWrites = useRef(Promise.resolve());
  const attemptIdRef = useRef<string | null>(null);
  const secondsLeft = Math.max(0, Math.ceil((deadline - clock) / 1000));
  const answered = quiz.questions.reduce((count, question) =>
    count + (selected[question.id] !== undefined ? 1 : 0), 0);

  const questions = useMemo<QuizPlayerQuestion[]>(() => quiz.questions.map((question) => ({
    id: question.id,
    subject: question.subject ? `${question.subject}${question.chapter ? ` · ${question.chapter}` : ''}` : question.chapter,
    type: question.displayType ?? question.type,
    prompt: question.question,
    marks: question.marks,
    wrongMarks: question.wrongMarks,
    questionImages: question.questionImages,
    options: question.options.map((option, optionIndex) => ({
      value: option,
      label: String.fromCharCode(65 + optionIndex),
      text: option,
      images: question.optionImageGroups?.[optionIndex] ??
        (question.optionImages?.[optionIndex] ? [question.optionImages[optionIndex]] : undefined),
    })),
  })), [quiz.questions]);
  const playerAnswers = useMemo(() => {
    const answers: Record<number, string> = {};
    quiz.questions.forEach((question, questionIndex) => {
      const answer = selected[question.id];
      if (answer !== undefined) answers[questionIndex] = answer;
    });
    return answers;
  }, [quiz.questions, selected]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!completionToNavigate) return;
    router.replace({
      pathname: '/(tabs)/home/mock-test-history',
      params: {
        justSubmitted: completionToNavigate.attemptId,
        completion: JSON.stringify(completionToNavigate),
      },
    });
  }, [completionToNavigate]);

  useEffect(() => {
    const interval = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    void loadMockTestDraft(userId, quiz).then((answers) => {
      if (active) setSelected(answers);
    }).catch((error: unknown) => {
      if (active) setDraftError(getContentErrorMessage(error, 'Could not restore saved answers.'));
    }).finally(() => {
      if (active) setDraftReady(true);
    });
    return () => { active = false; };
  }, [quiz, userId]);

  useEffect(() => {
    if (!draftReady || draftError) return;
    draftWrites.current = draftWrites.current
      .then(() => saveMockTestDraft(userId, quiz.id, selected))
      .catch((error: unknown) => {
        if (mounted.current) setDraftWarning(getContentErrorMessage(error, 'Could not save answers on this device.'));
      });
  }, [draftReady, draftError, quiz.id, selected, userId]);

  const performSubmit = useCallback(async () => {
    if (lock.current || !draftReady || draftError) return;
    lock.current = true;
    setSubmitting(true);
    setSubmitError(null);
    let navigatingToResult = false;
    try {
      const attemptId = attemptIdRef.current ?? (attemptIdRef.current = await getMockTestAttemptId(userId, quiz.id));
      const completion = await complete({
        userId, exam: quiz.exam, cadence: quiz.cadence, date: quiz.date, attemptId,
        answers: quiz.questions.map((question) => ({
          questionId: question.id,
          answer: selected[question.id] ?? null,
        })),
        durationSeconds: Math.min(quiz.durationSeconds,
          Math.max(0, Math.floor((Date.now() - startedAt.current) / 1000))),
      }).unwrap();
      const attempt: MockTestAttempt = {
        attemptId,
        exam: quiz.exam,
        cadence: quiz.cadence,
        date: quiz.date,
        title: quiz.title,
        quiz,
        selected: Object.fromEntries(Object.entries(selected).filter((entry): entry is [string, string] =>
          typeof entry[1] === 'string')),
        result: {
          score: completion.score,
          maxScore: completion.maxScore,
          correctCount: completion.correctCount,
          wrongCount: completion.wrongCount,
          unansweredCount: completion.unansweredCount,
          submittedAt: completion.completedAt,
          durationSeconds: completion.durationSeconds,
        },
        synced: true,
      };
      void saveMockTestAttempt(userId, attempt).catch((error: unknown) => {
        Alert.alert(
          'Result synced; review not saved',
          getContentErrorMessage(error, 'Your score is synced, but this device could not save answers and solutions. Keep the app open to review this test now.'),
        );
      });
      void draftWrites.current.then(() => clearMockTestDraft(userId, quiz.id)).catch((error: unknown) => {
        Alert.alert(
          'Result synced; draft cleanup failed',
          getContentErrorMessage(error, 'Your result is saved, but this device could not clear the submitted draft.'),
        );
      });
      if (!mounted.current) return;
      setCompletionToNavigate(completion);
      navigatingToResult = true;
    } catch (error) {
      if (mounted.current) {
        setSubmitError(getContentErrorMessage(error, 'Could not finish the test. Your answers are saved; retry when connected.'));
      }
    } finally {
      lock.current = false;
      if (mounted.current && !navigatingToResult) setSubmitting(false);
    }
  }, [complete, draftError, draftReady, quiz, selected, userId]);

  useEffect(() => {
    if (secondsLeft !== 0 || !draftReady || autoSubmitStarted.current) return;
    autoSubmitStarted.current = true;
    void performSubmit();
  }, [draftReady, performSubmit, secondsLeft]);

  function navigateTo(questionIndex: number) {
    if (questionIndex < 0 || questionIndex >= quiz.questions.length) return;
    setIndex(questionIndex);
    setVisited((current) => new Set(current).add(questionIndex));
  }

  const details = (
    <View style={{ gap: 8 }}>
      <Text style={styles.muted}>
        {`${MOCK_TEST_EXAM_LABELS[quiz.exam]} · ${MOCK_TEST_CADENCE_COPY[quiz.cadence].title} · ${quiz.date}`}
      </Text>
      <Text style={styles.small}>{`${answered} of ${quiz.questionCount} questions answered`}</Text>
      {!draftReady ? <Text style={styles.muted}>Restoring saved answers…</Text> : null}
      {draftError ? (
        <View style={styles.content}>
          <Text accessibilityRole="alert" style={styles.error}>{draftError}</Text>
          <CustomButton title="Clear saved answers" variant="secondary" onPress={() => {
            void clearMockTestDraft(userId, quiz.id).then(() => {
              setSelected({});
              setDraftError(null);
            }).catch((error: unknown) => setDraftWarning(
              getContentErrorMessage(error, 'Could not clear saved answers.'),
            ));
          }} />
        </View>
      ) : null}
      {draftWarning ? <Text accessibilityRole="alert" style={styles.error}>{draftWarning}</Text> : null}
      <Text style={styles.small}>Your answers and detailed review are saved on this device.</Text>
    </View>
  );

  return (
    <QuizPlayer
      title={quiz.title}
      modeLabel={`${MOCK_TEST_EXAM_LABELS[quiz.exam]} · ${quiz.cadence.toLowerCase()} mock test`}
      questions={questions}
      selected={playerAnswers}
      visited={visited}
      marked={marked}
      currentIndex={index}
      timerText={`${Math.floor(secondsLeft / 3600).toString().padStart(2, '0')}:${Math.floor((secondsLeft % 3600) / 60).toString().padStart(2, '0')}:${(secondsLeft % 60).toString().padStart(2, '0')}`}
      details={details}
      notice={secondsLeft === 0
        ? <Text accessibilityLiveRegion="polite" style={styles.error}>Time is up — saving your test…</Text>
        : undefined}
      disabled={!draftReady || !!draftError || secondsLeft === 0}
      submitting={submitting}
      navigationAllowed={completionToNavigate !== null}
      submitError={submitError}
      submitLabel={submitError ? 'Retry saving test' : 'Review and submit'}
      confirmTitle={`Submit ${quiz.title}?`}
      confirmMessage="Your score and test summary will sync to your account. Answers and solutions stay on this device for review."
      showClear
      onAnswer={(questionIndex, answer) => {
        const question = quiz.questions[questionIndex];
        setSelected((current) => ({ ...current, [question.id]: answer }));
      }}
      onClear={(questionIndex) => setSelected((current) => {
        const next = { ...current };
        delete next[quiz.questions[questionIndex].id];
        return next;
      })}
      onNavigate={navigateTo}
      onToggleMark={() => setMarked((current) => {
        const next = new Set(current);
        if (next.has(index)) next.delete(index);
        else next.add(index);
        return next;
      })}
      onSubmit={() => { void performSubmit(); }}
      onRetry={() => { void performSubmit(); }}
      onExit={() => router.navigate('/(tabs)/home/mock-test')}
    />
  );
}

export default function MockTestQuizScreen() {
  const params = useLocalSearchParams<{ exam?: string | string[]; cadence?: string | string[]; date?: string | string[] }>();
  const examValue = Array.isArray(params.exam) ? params.exam[0] : params.exam;
  const cadenceValue = Array.isArray(params.cadence) ? params.cadence[0] : params.cadence;
  const dateValue = Array.isArray(params.date) ? params.date[0] : params.date;
  const exam = MOCK_TEST_EXAMS.includes(examValue as MockTestExam) ? examValue as MockTestExam : null;
  const cadence = MOCK_TEST_CADENCES.includes(cadenceValue as MockTestCadence) ? cadenceValue as MockTestCadence : null;
  const userId = useAppSelector((state) => state.auth.user?.id);
  const validDate = dateValue && /^\d{2}-\d{2}-\d{4}$/.test(dateValue) ? dateValue : null;
  const query = useGetMockTestQuizQuery({
    userId: userId ?? '',
    exam: exam ?? 'JEE_MAINS',
    cadence: cadence ?? 'DAILY',
    date: validDate ?? '01-01-2000',
  }, { skip: !userId || !exam || !cadence || !validDate, refetchOnMountOrArgChange: true });
  const quiz = query.currentData;

  if (!userId || !exam || !cadence || !validDate) {
    return (
      <ScreenWrapper>
        <View style={styles.content}>
          <Text style={styles.heading}>Mock test unavailable</Text>
          <Text style={styles.muted}>This test link is incomplete or has expired. Choose a date from the mock test calendar.</Text>
          <CustomButton title="Back to mock tests" onPress={() => router.replace('/(tabs)/home/mock-test')} />
        </View>
      </ScreenWrapper>
    );
  }
  if (quiz) return <QuizSession key={`${userId}:${quiz.id}`} userId={userId} quiz={quiz} />;

  return (
    <ScreenWrapper>
      <View style={styles.content}>
        <Text style={styles.heading}>Loading your mock test</Text>
        {query.isFetching ? <ActivityIndicator color={colors.primary} /> : null}
        <Text style={styles.muted}>
          {query.isFetching
            ? 'Preparing your questions and images…'
            : getContentErrorMessage(query.error, 'This test could not be loaded.')}
        </Text>
        {!query.isFetching && query.error ? (
          <CustomButton title="Retry" variant="secondary" onPress={() => { void query.refetch(); }} />
        ) : null}
        <CustomButton title="Back to calendar" variant="ghost" onPress={() => router.replace('/(tabs)/home/mock-test')} />
      </View>
    </ScreenWrapper>
  );
}
