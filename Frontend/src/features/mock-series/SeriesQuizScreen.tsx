import { useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Text, View } from 'react-native';
import { CustomButton } from '../../components/Button';
import { QuizPlayer } from '../../components/QuizPlayer';
import type { QuizPlayerQuestion } from '../../components/QuizPlayer';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useAppDispatch, useAppSelector } from '../../redux/hooks';
import {
  mockSeriesApi,
  useGetSeriesNextQuery,
  useLazyGetSeriesReviewQuery,
  useStartSeriesTestMutation,
  useSubmitSeriesTestMutation,
} from '../../redux/api/mockSeriesApi';
import { createSeriesResultRecord } from '../backup/backupModel';
import { putLocalQuizRecord } from '../../services/localQuizData';
import { getContentErrorMessage } from '../../redux/api/contentApi';
import { clearMockTestDraft, loadMockTestDraft, saveMockTestDraft } from '../quiz-core/draft';
import { QuizResultSummary } from '../quiz-core/QuizResultSummary';
import { quizStyles as styles } from '../quiz-core/styles';
import {
  CADENCE_LABELS, selectedAnswer,
  type DailyAnswers, type DailyQuiz, type SeriesCadence, type SeriesExam,
} from './model';
import type { DailyResult } from '../quiz-core/model';

function QuizSession({ userId, quiz, seq, exam, cadence }: {
  userId: string;
  quiz: DailyQuiz;
  seq: number;
  exam: SeriesExam;
  cadence: SeriesCadence;
}) {
  const dispatch = useAppDispatch();
  const [selected, setSelected] = useState<DailyAnswers>({});
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));
  const [marked, setMarked] = useState<Set<number>>(() => new Set());
  const [clock, setClock] = useState(Date.now());
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [completionToNavigate, setCompletionToNavigate] = useState<DailyResult | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftWarning, setDraftWarning] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [testSession, setTestSession] = useState<{ deadlineAt: number; serverOffsetMs: number } | null>(null);
  const [startTest, starting] = useStartSeriesTestMutation();
  const [submit, submission] = useSubmitSeriesTestMutation();
  const [loadReview] = useLazyGetSeriesReviewQuery();
  const lock = useRef(false);
  const autoSubmitStarted = useRef(false);
  const draftWrites = useRef(Promise.resolve());
  const mounted = useRef(true);
  const answered = quiz.questions.reduce(
    (count, entry) => count + (selectedAnswer(selected, entry.id) !== undefined ? 1 : 0), 0);
  const secondsLeft = testSession
    ? Math.max(0, Math.ceil((testSession.deadlineAt - (clock + testSession.serverOffsetMs)) / 1000))
    : null;
  const playerQuestions = useMemo<QuizPlayerQuestion[]>(() => quiz.questions.map((question) => ({
    id: question.id,
    subject: question.subject ? `${question.subject}${question.chapter ? ` · ${question.chapter}` : ''}` : question.chapter,
    type: question.displayType,
    prompt: question.question,
    marks: question.marks,
    wrongMarks: question.wrongMarks,
    questionImages: question.questionImages ?? [],
    optionImages: question.optionImages,
    options: question.options.map((option, optionIndex) => ({
      value: option,
      label: String.fromCharCode(65 + optionIndex),
      text: option,
      images: question.optionImageGroups?.[optionIndex],
    })),
  })), [quiz.questions]);
  const playerAnswers = useMemo(() => Object.fromEntries(quiz.questions.flatMap((question, questionIndex) => {
    const answer = selectedAnswer(selected, question.id);
    return answer === undefined ? [] : [[questionIndex, answer]];
  })), [quiz.questions, selected]);

  function navigateTo(questionIndex: number) {
    if (questionIndex < 0 || questionIndex >= quiz.questions.length) return;
    setIndex(questionIndex);
    setVisited((current) => new Set(current).add(questionIndex));
  }

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!completionToNavigate) return;
    router.replace({
      pathname: '/(tabs)/home/series-result',
      params: { justSubmitted: quiz.id, completion: JSON.stringify(completionToNavigate) },
    });
  }, [completionToNavigate, quiz.id]);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    autoSubmitStarted.current = false;
    setTestSession(null);
    setStartError(null);
    setDraftError(null);
    setDraftReady(false);
    setSelected({});
    void startTest({ userId, quiz }).unwrap().then((session) => {
      if (active) setTestSession({
        deadlineAt: Date.parse(session.deadlineAt),
        serverOffsetMs: Date.parse(session.serverTime) - Date.now(),
      });
    }).catch((error: unknown) => {
      if (active) setStartError(getContentErrorMessage(error, 'Could not start the mock test. Retry.'));
    });
    void loadMockTestDraft(userId, quiz).then((answers) => {
      if (active) setSelected(answers);
    }).catch((error: unknown) => {
      if (active) setDraftError(getContentErrorMessage(error, 'Could not restore saved answers.'));
    }).finally(() => {
      if (active) setDraftReady(true);
    });
    return () => { active = false; };
  }, [userId, quiz, startTest]);
  useEffect(() => {
    if (!draftReady || draftError) return;
    draftWrites.current = draftWrites.current
      .then(() => saveMockTestDraft(userId, quiz.id, selected))
      .catch((error: unknown) => {
        if (mounted.current) setDraftWarning(getContentErrorMessage(error, 'Could not save your answers on this device.'));
      });
  }, [userId, quiz.id, selected, draftReady, draftError]);

  async function performSubmit() {
    if (lock.current || !testSession) return;
    lock.current = true;
    setFinishing(true);
    setSubmitError(null);
    let navigatingToResult = false;
    try {
      const result = await submit({ userId, quiz, selected }).unwrap();
      void putLocalQuizRecord(
        userId,
        createSeriesResultRecord(quiz, result, selected, { exam, cadence, seq }),
      ).catch((localError: unknown) => {
        Alert.alert(
          'Result synced; local save failed',
          `Your score is safely synced, but this device could not save the detailed review: ${
            localError instanceof Error ? localError.message : 'Local storage is unavailable.'
          }`,
        );
      });
      void loadReview({ userId, quizId: quiz.id }).unwrap().then((review) =>
        putLocalQuizRecord(userId,
          createSeriesResultRecord(quiz, result, selected, { exam, cadence, seq }, review))).catch((error: unknown) => {
        Alert.alert(
          'Answer key not cached',
          getContentErrorMessage(error, 'Your result is saved. Reconnect and open the review to load solutions.'),
        );
      });
      void draftWrites.current.then(() => clearMockTestDraft(userId, quiz.id)).catch((error: unknown) => {
        Alert.alert(
          'Draft cleanup failed',
          getContentErrorMessage(error, 'Your result is saved, but this device could not clear the submitted draft.'),
        );
      });
      if (!mounted.current) return;
      void dispatch(mockSeriesApi.util.upsertQueryData('getSeriesResult', { userId, quizId: result.quizId }, result));
      setCompletionToNavigate(result);
      navigatingToResult = true;
    } catch (error) {
      if (mounted.current) setSubmitError(getContentErrorMessage(error, 'Submission failed. Your answers are preserved. Retry submission.'));
    } finally {
      lock.current = false;
      if (mounted.current && !navigatingToResult) setFinishing(false);
    }
  }
  useEffect(() => {
    if (secondsLeft !== 0 || !testSession || !draftReady || autoSubmitStarted.current) return;
    autoSubmitStarted.current = true;
    void performSubmit();
  }, [secondsLeft, testSession, draftReady]);

  const modeLabel = `${CADENCE_LABELS[cadence]} mock test · ${exam} · Test ${seq}`;
  const details = (
    <View style={{ gap: 8 }}>
      {quiz.description ? <Text style={styles.muted}>{quiz.description}</Text> : null}
      <Text style={styles.small}>{modeLabel} · {answered} of {quiz.questionCount} answered</Text>
      {starting.isLoading && <Text style={styles.muted}>Starting your timed test…</Text>}
      {startError && (
        <View style={styles.content}>
          <Text accessibilityRole="alert" style={styles.error}>{startError}</Text>
          <CustomButton title="Retry start" variant="secondary" loading={starting.isLoading}
            onPress={() => {
              void startTest({ userId, quiz }).unwrap().then((session) => {
                setTestSession({ deadlineAt: Date.parse(session.deadlineAt),
                  serverOffsetMs: Date.parse(session.serverTime) - Date.now() });
                setStartError(null);
              }).catch((error: unknown) => setStartError(getContentErrorMessage(error, 'Could not start the mock test.')));
            }} />
        </View>
      )}
      {draftError && (
        <View style={styles.content}>
          <Text accessibilityRole="alert" style={styles.error}>{draftError}</Text>
          <CustomButton title="Clear saved answers" variant="secondary" onPress={() => {
            void clearMockTestDraft(userId, quiz.id).then(() => {
              setSelected({});
              setDraftError(null);
              setDraftReady(true);
            }).catch((error: unknown) => setDraftWarning(getContentErrorMessage(error, 'Could not clear the saved test draft.')));
          }} />
        </View>
      )}
      {draftWarning && <Text accessibilityRole="alert" style={styles.error}>{draftWarning}</Text>}
      {!draftReady && <Text style={styles.muted}>Restoring your saved answers…</Text>}
      {!testSession && <Text style={styles.muted}>Connect to start the timed test. Saved answers remain on this device.</Text>}
      <Text style={styles.small}>One submission per test. Marks and correct answers are calculated only by the server.</Text>
    </View>
  );
  const notice = secondsLeft === 0
    ? <Text accessibilityLiveRegion="polite" style={styles.error}>Time is up — submitting your answers…</Text>
    : null;

  return (
    <QuizPlayer
      title={quiz.title}
      modeLabel={modeLabel}
      questions={playerQuestions}
      selected={playerAnswers}
      visited={visited}
      marked={marked}
      currentIndex={index}
      timerText={secondsLeft === null ? undefined
        : `${Math.floor(secondsLeft / 3600).toString().padStart(2, '0')}:${Math.floor((secondsLeft % 3600) / 60).toString().padStart(2, '0')}:${(secondsLeft % 60).toString().padStart(2, '0')}`}
      details={details}
      notice={notice}
      disabled={!testSession || !draftReady || !!draftError || secondsLeft === 0}
      submitting={finishing || submission.isLoading}
      navigationAllowed={completionToNavigate !== null}
      submitError={submitError ? `${submitError} Your answers have not been cleared.` : null}
      submitLabel={secondsLeft === 0 || submitError ? 'Retry submission' : 'Review and submit'}
      confirmTitle={`Submit ${CADENCE_LABELS[cadence].toLowerCase()} mock test?`}
      confirmMessage="You cannot change answers after the server accepts your submission."
      showClear
      onAnswer={(questionIndex, answer) => {
        const question = quiz.questions[questionIndex];
        setSelected((answers) => ({ ...answers, [question.id]: answer }));
      }}
      onClear={(questionIndex) => setSelected((answers) => {
        const copy = { ...answers };
        delete copy[quiz.questions[questionIndex].id];
        return copy;
      })}
      onNavigate={navigateTo}
      onToggleMark={() => setMarked((current) => {
        const next = new Set(current);
        if (next.has(index)) next.delete(index);
        else next.add(index);
        return next;
      })}
      onSubmit={() => { if (!lock.current) void performSubmit(); }}
      onRetry={() => { void performSubmit(); }}
      onExit={() => router.navigate('/(tabs)/home/mock-test')}
    />
  );
}

export default function SeriesQuizScreen() {
  const params = useLocalSearchParams<{ exam?: string | string[]; cadence?: string | string[] }>();
  const examParam = (Array.isArray(params.exam) ? params.exam[0] : params.exam)?.toUpperCase();
  const cadenceParam = (Array.isArray(params.cadence) ? params.cadence[0] : params.cadence)?.toUpperCase();
  const exam = examParam === 'NEET' || examParam === 'BITSAT' || examParam === 'CBSE' || examParam === 'AIIMS'
    ? examParam : 'JEE';
  const cadence = cadenceParam === 'WEEKLY' || cadenceParam === 'MONTHLY' ? cadenceParam : 'DAILY';
  const userId = useAppSelector((state) => state.auth.user?.id);
  const next = useGetSeriesNextQuery(
    { userId: userId ?? '', exam, cadence },
    { skip: !userId, refetchOnMountOrArgChange: true },
  );
  const data = next.currentData;
  const session = data?.available && data.quiz && userId ? { userId, data } : null;

  if (!userId) {
    return (
      <ScreenWrapper>
        <View style={styles.content}>
          <Text style={styles.heading}>Mock tests</Text>
          <Text style={styles.muted}>Sign in to take your mock test.</Text>
          <CustomButton title="Back to Home" variant="ghost" onPress={() => router.navigate('/(tabs)/home')} />
        </View>
      </ScreenWrapper>
    );
  }
  if (session) {
    const { quiz, attempt, seq } = session.data;
    if (attempt) {
      return (
        <ScreenWrapper>
          <View style={styles.content}>
            <Text style={styles.heading}>Already submitted</Text>
            <QuizResultSummary result={attempt} />
            <CustomButton title="Review your answers" onPress={() => router.replace({
              pathname: '/(tabs)/home/series-review', params: { quizId: quiz.id },
            })} />
            <CustomButton title="Go to Dashboard" onPress={() => router.replace({
              pathname: '/(tabs)/home/6',
              params: { openSeriesQuizId: quiz.id, openSeriesRecordId: quiz.id },
            })} />
            <CustomButton title="Back to mock tests" variant="ghost"
              onPress={() => router.navigate('/(tabs)/home/mock-test')} />
          </View>
        </ScreenWrapper>
      );
    }
    return (
      <QuizSession
        key={`${userId}:${quiz.id}`}
        userId={userId}
        quiz={quiz}
        seq={seq}
        exam={exam}
        cadence={cadence}
      />
    );
  }

  const message = next.isFetching && !data
    ? 'Loading your next mock test…'
    : data && !data.available
      ? (data.reason === 'ALREADY_DONE_THIS_PERIOD'
        ? `This ${CADENCE_LABELS[cadence].toLowerCase()} test is already done. Open your mock test history to review it.`
        : data.reason === 'ALL_DONE'
          ? 'You finished every test in this series. New tests are added regularly.'
          : 'New tests are being prepared. Check back soon.')
      : 'Your next mock test could not be loaded.';
  return (
    <ScreenWrapper>
      <View style={styles.content}>
        <Text style={styles.heading}>{`${CADENCE_LABELS[cadence]} mock test · ${exam}`}</Text>
        <Text style={styles.muted}>{message}</Text>
        {next.error ? (
          <CustomButton title="Retry" variant="secondary"
            onPress={() => { void next.refetch(); }} />
        ) : null}
        <CustomButton title="Back to mock tests" variant="ghost"
          onPress={() => router.navigate('/(tabs)/home/mock-test')} />
      </View>
    </ScreenWrapper>
  );
}
