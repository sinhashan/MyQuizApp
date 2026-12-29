import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getContentErrorMessage,
  useLazyGetCbseQuestionsQuery,
  useLazyGetExamFileQuery,
  useSaveAttemptMutation,
} from '../redux/api/contentApi';
import { useAppSelector } from '../redux/hooks';
import { createExamAttemptRecord } from '../features/backup/backupModel';
import { putLocalQuizRecord } from '../services/localQuizData';
import { colors, spacing } from '../theme';
import type {
  AttemptCategory,
  AttemptResponse,
  AttemptType,
  CreateAttemptPayload,
  ExamQuestionSnapshot,
  QuestionRecord,
  QuestionSource,
  QuizAttempt,
} from '../types/exam.types';
import { getQuestionContent } from '../utils/question-content';
import { QuizPlayer } from './QuizPlayer';
import type { QuizPlayerQuestion } from './QuizPlayer';
import { ScreenWrapper } from './ScreenWrapper';
import { areNumericalAnswersEqual, isValidNumericalAnswer } from '../utils/numerical-answer';
import type { QuestionChallengeSource } from '../features/social/types';
import { awardPracticeAnswer } from '../features/social/api';

const EXAM_DURATION_MS = 3 * 60 * 60 * 1000;
const QUESTIONS_PER_PAGE = 50;

interface ExamQuizProps {
  source: QuestionSource;
  title: string;
  quizMode: AttemptType | 'review';
  savedAttempt?: QuizAttempt;
}

export function ExamQuiz({ source, title, quizMode, savedAttempt }: ExamQuizProps) {
  const router = useRouter();
  const [loadQuestions] = useLazyGetExamFileQuery();
  const [loadCbseQuestions] = useLazyGetCbseQuestionsQuery();
  const [saveAttempt] = useSaveAttemptMutation();
  const user = useAppSelector((state) => state.auth.user);
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [questionSnapshot, setQuestionSnapshot] = useState<ExamQuestionSnapshot[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingRemaining, setLoadingRemaining] = useState(false);
  const [totalQuestionCount, setTotalQuestionCount] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      savedAttempt?.responses
        .filter((response) => response.selectedOption)
        .map((response) => [response.questionIndex, response.selectedOption as string]) ?? [],
    ),
  );
  const [visited, setVisited] = useState<Set<number>>(() =>
    new Set(savedAttempt?.responses.filter((response) => response.visited).map((response) => response.questionIndex) ?? [0]),
  );
  const [marked, setMarked] = useState<Set<number>>(() =>
    new Set(savedAttempt?.responses.filter((response) => response.markedForReview).map((response) => response.questionIndex) ?? []),
  );
  const [finished, setFinished] = useState(false);
  const [remainingTime, setRemainingTime] = useState(EXAM_DURATION_MS);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hasSavedResult, setHasSavedResult] = useState(false);
  const [dashboardAttemptId, setDashboardAttemptId] = useState<string | null>(null);
  const completionScale = useRef(new Animated.Value(0.92)).current;
  const completionOpacity = useRef(new Animated.Value(0)).current;
  const endTime = useRef(0);
  const startTime = useRef(0);
  const clientAttemptId = useRef('');
  const submissionInProgress = useRef(false);
  const awardedAnswers = useRef(new Set<string>());
  const expirationHandled = useRef(false);
  const questionsRef = useRef<QuestionRecord[]>([]);
  const nextPageRef = useRef(1);
  const pageCountRef = useRef(0);
  const totalQuestionCountRef = useRef(0);
  const hasFirstPageRef = useRef(false);
  const requestKeyRef = useRef<string | null>(null);
  const requestKey = [
    quizMode,
    source.kind,
    source.kind === 'exam' ? source.examId : '',
    source.kind === 'exam' ? source.mode : '',
    source.path,
    savedAttempt?.id ?? '',
  ].join(':');

  useEffect(() => {
    if (!finished) return undefined;
    const animation = Animated.parallel([
      Animated.spring(completionScale, {
        toValue: 1,
        damping: 14,
        useNativeDriver: true,
      }),
      Animated.timing(completionOpacity, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [completionOpacity, completionScale, finished]);

  useEffect(() => {
    let cancelled = false;
    if (requestKeyRef.current !== requestKey) {
      requestKeyRef.current = requestKey;
      questionsRef.current = [];
      nextPageRef.current = 1;
      pageCountRef.current = 0;
      totalQuestionCountRef.current = 0;
      hasFirstPageRef.current = false;
      setQuestions([]);
      setQuestionSnapshot(null);
      setTotalQuestionCount(0);
      setLoading(true);
      setLoadingRemaining(false);
      setError(null);
      setRemainingTime(EXAM_DURATION_MS);
      expirationHandled.current = false;
    }

    async function fetchQuestions() {
      setError(null);
      try {
        if (quizMode === 'review' && savedAttempt?.questionSnapshot) {
          setQuestionSnapshot(savedAttempt.questionSnapshot);
          setVisited(new Set(savedAttempt.responses.filter((response) => response.visited)
            .map((response) => response.questionIndex)));
          setLoading(false);
          return;
        }
        const fetchPage = (page: number) => source.kind === 'exam'
          ? loadQuestions({
              examId: source.examId,
              mode: source.mode,
              path: source.path,
              page,
              pageSize: QUESTIONS_PER_PAGE,
            }).unwrap()
          : loadCbseQuestions({ path: source.path, page, pageSize: QUESTIONS_PER_PAGE }).unwrap();
        if (!hasFirstPageRef.current) {
          setLoading(true);
          const firstPage = await fetchPage(1);
          if (cancelled) return;
          questionsRef.current = firstPage.questions;
          totalQuestionCountRef.current = firstPage.total;
          pageCountRef.current = Math.ceil(firstPage.total / Math.max(1, firstPage.pageSize));
          nextPageRef.current = 2;
          hasFirstPageRef.current = true;
          setQuestions([...firstPage.questions]);
          setTotalQuestionCount(firstPage.total);
          setLoading(false);
          startTime.current = Date.now();
          endTime.current = startTime.current + EXAM_DURATION_MS;
          if (savedAttempt) {
            setVisited(new Set(savedAttempt.responses.filter((response) => response.visited).map((response) => response.questionIndex)));
          }
        }

        if (questionsRef.current.length === 0) {
          setError('No questions are available in this paper.');
          return;
        }
        setLoadingRemaining(nextPageRef.current <= pageCountRef.current);
        while (nextPageRef.current <= pageCountRef.current) {
          if (cancelled) return;
          const page = nextPageRef.current;
          const nextPage = await fetchPage(page);
          if (cancelled) return;
          if (!nextPage.questions.length) throw new Error('The remaining question page was empty.');
          questionsRef.current = [...questionsRef.current, ...nextPage.questions];
          setQuestions([...questionsRef.current]);
          nextPageRef.current = page + 1;
        }
        if (questionsRef.current.length !== totalQuestionCountRef.current) {
          throw new Error('The complete question set could not be loaded.');
        }
      } catch (loadError) {
        if (!cancelled) setError(getContentErrorMessage(loadError, 'Could not load questions. Please try again.'));
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingRemaining(false);
        }
      }
    }

    void fetchQuestions();
    return () => { cancelled = true; };
  }, [loadAttempt, loadCbseQuestions, loadQuestions, quizMode, requestKey, savedAttempt, source]);

  const answeredCount = Object.values(answers).filter((answer) => answer.trim().length > 0).length;
  const playerQuestions = useMemo<QuizPlayerQuestion[]>(() => questions.map((item, index) => {
    const content = getQuestionContent(item);
    return {
      id: String(item.id ?? item.sequence ?? index),
      prompt: content.prompt,
      type: content.type,
      topic: content.topic,
      answerMode: content.answerMode,
      subject: content.exam,
      questionImages: content.questionImages,
      options: content.options.map((option) => ({
        value: option.label,
        label: option.label,
        text: option.text,
        images: option.images,
        isCorrect: option.isCorrect,
      })),
      answer: content.answer,
      explanation: content.solution,
      explanationImages: content.solutionImages,
    };
  }), [questions]);
  const displayedQuestions = questionSnapshot ?? playerQuestions;
  const challengeSource: QuestionChallengeSource | null = quizMode !== 'practice' || questionSnapshot
    ? null
    : source.kind === 'exam'
      ? {
          kind: 'exam',
          examId: source.examId,
          mode: source.mode,
          path: source.path,
          questionIndex: currentIndex,
        }
      : {
          kind: 'cbse',
          path: source.path,
          questionIndex: currentIndex,
        };
  const questionSetComplete = quizMode === 'review' ||
    (questions.length > 0 && questions.length === totalQuestionCount &&
      !loading && !loadingRemaining && !error);
  const correctCount = displayedQuestions.reduce((total, question, index) => {
    const response = answers[index]?.trim();
    const isCorrect = response && (question.answerMode === 'numeric'
      ? areNumericalAnswersEqual(response, question.answer)
      : question.options.some((option) =>
        option.isCorrect && (option.label === response || option.value === response)));
    return total + (isCorrect ? 1 : 0);
  }, 0);

  function navigateTo(index: number) {
    // Review mode can render from the local snapshot without fetching Cloudflare questions,
    // so navigation must be bounded by the displayed list rather than the fetched array.
    if (index < 0 || index >= displayedQuestions.length) return;
    setCurrentIndex(index);
    setVisited((current) => new Set(current).add(index));
  }

  const submitSession = useCallback(async (automatic = false) => {
    if (quizMode === 'review') {
      setFinished(true);
      return;
    }
    if (!questionSetComplete) {
      setSaveError('Please wait until all questions have loaded before ending the test.');
      return;
    }
    if (submissionInProgress.current) return;
    const invalidAnswerIndex = questions.findIndex((item, index) => {
      const response = answers[index]?.trim();
      return response !== undefined && response.length > 0 &&
        getQuestionContent(item).answerMode === 'numeric' &&
        !isValidNumericalAnswer(response);
    });
    if (invalidAnswerIndex >= 0 && !automatic) {
      setCurrentIndex(invalidAnswerIndex);
      setVisited((current) => new Set(current).add(invalidAnswerIndex));
      setSaveError(`Enter a complete numerical answer for Question ${invalidAnswerIndex + 1}.`);
      return;
    }
    submissionInProgress.current = true;
    setFinished(true);
    setSaving(true);
    setSaveError(null);
    if (invalidAnswerIndex >= 0) {
      setAnswers((current) => {
        const next = { ...current };
        questions.forEach((item, index) => {
          const response = next[index]?.trim();
          if (response && getQuestionContent(item).answerMode === 'numeric' &&
              !isValidNumericalAnswer(response)) delete next[index];
        });
        return next;
      });
    }
    if (!clientAttemptId.current) {
      clientAttemptId.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    }

    const responses: AttemptResponse[] = questions.map((item, index) => {
      const question = playerQuestions[index];
      const response = answers[index]?.trim();
      const selectedOption = response && (question.answerMode !== 'numeric' || isValidNumericalAnswer(response))
        ? response
        : null;
      const correctOptions = question.options
        .filter((option) => option.isCorrect)
        .map((option) => option.label);
      const isCorrect = selectedOption === null
        ? null
        : question.answerMode === 'numeric'
          ? areNumericalAnswersEqual(selectedOption, question.answer)
          : correctOptions.includes(selectedOption);
      return {
        questionIndex: index,
        questionId: question.id,
        selectedOption,
        isCorrect,
        markedForReview: marked.has(index),
        visited: visited.has(index),
      };
    });
    const answered = responses.filter((response) => !!response.selectedOption).length;
    const correct = responses.filter((response) => response.isCorrect === true).length;
    const payload: CreateAttemptPayload = {
      clientAttemptId: clientAttemptId.current,
      sourceType: source.kind,
      examId: source.kind === 'exam' ? source.examId : null,
      contentMode: source.kind === 'exam' ? source.mode : null,
      contentPath: source.path,
      title,
      attemptType: quizMode,
      questionCount: questions.length,
      answeredCount: answered,
      correctCount: correct,
      wrongCount: answered - correct,
      unansweredCount: questions.length - answered,
      markedCount: responses.filter((response) => response.markedForReview).length,
      durationSeconds: Math.min(7 * 24 * 60 * 60, Math.max(0, Math.floor((Date.now() - startTime.current) / 1000))),
      responses,
    };

    const category: AttemptCategory = source.kind === 'cbse'
      ? 'cbse'
      : source.examId === 'bitsat' || source.examId === 'comedk'
        ? source.examId
        : source.examId === 'aiims' || source.examId === 'neet'
          ? 'neet'
          : 'jee';
    let locallySaved = false;
    try {
      if (user?.id) {
        await putLocalQuizRecord(
          user.id,
          createExamAttemptRecord(payload, category, null, undefined, playerQuestions),
        );
        locallySaved = true;
        setHasSavedResult(true);
      }
    } catch (localError) {
      setSaveError(`Could not save a local copy: ${
        localError instanceof Error ? localError.message : 'Storage is unavailable.'
      }`);
    }

    try {
      const { attempt } = await saveAttempt(payload).unwrap();
      setDashboardAttemptId(attempt.id);
      if (user?.id) {
        void putLocalQuizRecord(
          user.id,
          createExamAttemptRecord(payload, category, attempt, undefined, playerQuestions),
        ).then(() => {
          locallySaved = true;
          setHasSavedResult(true);
          setSaveError(null);
        }).catch((localError: unknown) => {
          setSaveError(`Your result synced to your account, but the local copy could not be updated: ${
            localError instanceof Error ? localError.message : 'Storage is unavailable.'
          }`);
        });
      }
      if (locallySaved) setSaveError(null);
    } catch (submitError) {
      const serverMessage = getContentErrorMessage(
        submitError,
        'Could not sync your result. Check your connection and retry.',
      );
      setSaveError(locallySaved
        ? `Your result is safe on this device. Cloud sync is pending. ${serverMessage}`
        : `${serverMessage} A local copy could not be saved.`);
      clientAttemptId.current = payload.clientAttemptId;
      submissionInProgress.current = false;
    } finally {
      setSaving(false);
    }
  }, [answers, marked, questions, questionSetComplete, quizMode, saveAttempt, source, title, user?.id, visited]);

  useEffect(() => {
    if (quizMode !== 'test' || finished || loading || questions.length === 0) return undefined;
    const updateTimer = () => {
      const timeLeft = Math.max(0, endTime.current - Date.now());
      setRemainingTime(timeLeft);
      if (timeLeft === 0 && questionSetComplete && !expirationHandled.current) {
        expirationHandled.current = true;
        void submitSession(true);
      }
    };
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [finished, loading, questionSetComplete, questions.length, quizMode, submitSession]);

  if (loading) {
    return (
      <ScreenWrapper>
        <StatusBar hidden />
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.mutedText}>Loading the first questions...</Text>
        </View>
      </ScreenWrapper>
    );
  }

  if ((error && questions.length === 0) ||
      (questions.length === 0 && displayedQuestions.length === 0 && !loading)) {
    return (
      <ScreenWrapper>
        <StatusBar hidden />
        <View style={styles.centerState}>
          <Text style={styles.errorText}>{error ?? 'Question content is not available.'}</Text>
          <Pressable accessibilityRole="button" onPress={() => setLoadAttempt((attempt) => attempt + 1)} style={styles.primaryButton}>
            <Text style={styles.primaryButtonLabel}>Try again</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.primaryButton}>
            <Text style={styles.primaryButtonLabel}>Go back</Text>
          </Pressable>
        </View>
      </ScreenWrapper>
    );
  }

  if (finished) {
    return (
      <ScreenWrapper>
        <StatusBar hidden={false} />
        <View style={styles.finishedContainer}>
          <Animated.View
            style={[
              styles.finishedIcon,
              { opacity: completionOpacity, transform: [{ scale: completionScale }] },
            ]}
          >
            <Ionicons name="trophy-outline" size={34} color={colors.white} />
          </Animated.View>
          <Animated.View
            accessibilityLiveRegion="polite"
            style={[
              styles.celebrationMessage,
              {
                opacity: completionOpacity,
                transform: [{ scale: completionScale }],
              },
            ]}
          >
            <Ionicons name="sparkles-outline" size={18} color={colors.successDark} />
            <Text style={styles.celebrationText}>Hurray! You did it!</Text>
          </Animated.View>
          <View style={styles.finishedHeading}>
            <Text style={styles.finishedTitle}>
              {quizMode === 'test' ? 'Exam Completed' : 'Practice Completed'}
            </Text>
            <Text style={styles.finishedSubtitle}>
              Great effort! Every question brings you closer to your goal.
            </Text>
          </View>
          <View style={styles.paperTag}>
            <Ionicons name="document-text-outline" size={15} color={colors.primary} />
            <Text numberOfLines={2} style={styles.paperTagText}>{title}</Text>
          </View>
          <View style={styles.resultCard}>
            <View style={styles.resultMetric}>
              <View style={[styles.metricIcon, styles.answeredMetricIcon]}>
                <Ionicons name="checkmark-done-outline" size={19} color={colors.infoDark} />
              </View>
              <Text style={styles.resultValue}>{answeredCount}<Text style={styles.resultTotal}> / {questions.length}</Text></Text>
              <Text style={styles.resultLabel}>Answered</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.resultMetric}>
              <View style={[styles.metricIcon, styles.correctMetricIcon]}>
                <Ionicons name="sparkles-outline" size={19} color={colors.successDark} />
              </View>
              <Text style={[styles.resultValue, styles.correctResultValue]}>{correctCount}</Text>
              <Text style={styles.resultLabel}>Correct</Text>
            </View>
          </View>
          {saving ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          {saveError ? <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text> : null}
          {saveError && !saving ? (
            <Pressable accessibilityRole="button" onPress={() => void submitSession()} style={styles.primaryButton}>
              <Text style={styles.primaryButtonLabel}>Retry saving result</Text>
            </Pressable>
          ) : null}
          {!saving && (hasSavedResult || dashboardAttemptId) ? (
            <Pressable accessibilityRole="button" onPress={() => router.replace({
              pathname: '/(tabs)/home/6',
              params: { openExamAttemptId: dashboardAttemptId ?? `local-${clientAttemptId.current}` },
            })} style={styles.primaryButton}>
              <Text style={styles.primaryButtonLabel}>Go to Dashboard</Text>
              <Ionicons name="arrow-forward" size={18} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      </ScreenWrapper>
    );
  }

  return (
    <>
      <StatusBar hidden />
      <QuizPlayer
        title={title}
        modeLabel={quizMode === 'test' ? 'Mock test' : quizMode === 'review' ? 'Read-only review' : 'Practice mode'}
        questions={displayedQuestions}
        questionCount={questionSnapshot?.length ?? totalQuestionCount}
        challengeSource={challengeSource}
        selected={answers}
        visited={visited}
        marked={marked}
        currentIndex={currentIndex}
        canSubmit={questionSetComplete}
        confirmMessage={loadingRemaining
          ? 'The remaining questions are loading. Please wait before ending the test.'
          : error
            ? 'Some questions could not be loaded. Retry loading them before ending the test.'
            : 'Your current answers will be submitted.'}
        notice={loadingRemaining ? (
          <View accessibilityLiveRegion="polite" style={styles.loadNotice}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadNoticeText}>
              Loading remaining questions · {questions.length} of {totalQuestionCount}
            </Text>
          </View>
        ) : error && questions.length > 0 ? (
          <View style={styles.loadErrorNotice}>
            <Text accessibilityRole="alert" style={styles.errorText}>
              Could not load the remaining questions. {error}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setLoadAttempt((attempt) => attempt + 1)}>
              <Text style={styles.retryLabel}>Retry loading</Text>
            </Pressable>
          </View>
        ) : null}
        timerText={quizMode === 'test' ? formatTime(remainingTime) : undefined}
        submitting={saving}
        submitError={saveError}
        submitLabel={quizMode === 'test' ? 'End exam' : 'End practice'}
        confirmTitle={quizMode === 'test' ? 'End exam?' : 'End practice?'}
        showMark={quizMode !== 'review'}
        readOnly={quizMode === 'review'}
        onAnswer={(index, value) => {
          setSaveError(null);
          const item = playerQuestions[index];
          const correct = Boolean(value.trim()) && (item?.answerMode === 'numeric'
            ? areNumericalAnswersEqual(value, item.answer)
            : item
              ? item.options.length > 0
                ? item.options.some((option) => option.isCorrect &&
                  (option.label === value || option.value === value))
                : !!item.answer && item.answer.trim().toLowerCase() === value.trim().toLowerCase()
              : false);
          if (quizMode === 'practice' && correct && source.kind === 'exam') {
            const scoreKey = `${source.examId}:${source.mode}:${source.path}:${index}:${value}`;
            if (!awardedAnswers.current.has(scoreKey)) {
              awardedAnswers.current.add(scoreKey);
              void awardPracticeAnswer({
                kind: 'exam',
                examId: source.examId,
                mode: source.mode,
                path: source.path,
                questionIndex: index,
              }, value).catch((failure: unknown) => {
                awardedAnswers.current.delete(scoreKey);
                setSaveError(failure instanceof Error
                  ? `Your answer is saved here, but points could not sync: ${failure.message}`
                  : 'Your answer is saved here, but points could not sync.');
              });
            }
          } else if (quizMode === 'practice' && correct && source.kind === 'cbse') {
            const scoreKey = `cbse:${source.path}:${index}:${value}`;
            if (!awardedAnswers.current.has(scoreKey)) {
              awardedAnswers.current.add(scoreKey);
              void awardPracticeAnswer({
                kind: 'cbse',
                path: source.path,
                questionIndex: index,
              }, value).catch((failure: unknown) => {
                awardedAnswers.current.delete(scoreKey);
                setSaveError(failure instanceof Error
                  ? `Your answer is saved here, but points could not sync: ${failure.message}`
                  : 'Your answer is saved here, but points could not sync.');
              });
            }
          }
          setAnswers((current) => {
            if (value.trim()) return { ...current, [index]: value };
            const next = { ...current };
            delete next[index];
            return next;
          });
        }}
        onNavigate={navigateTo}
        onToggleMark={() => setMarked((current) => {
          const next = new Set(current);
          if (next.has(currentIndex)) next.delete(currentIndex);
          else next.add(currentIndex);
          return next;
        })}
        onSubmit={() => { void submitSession(); }}
        onRetry={() => { void submitSession(); }}
        onExit={() => router.back()}
      />
    </>
  );
}

function formatTime(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

const styles = StyleSheet.create({
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  mutedText: { color: colors.textSecondary },
  errorText: { color: colors.error, textAlign: 'center' },
  loadNotice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    padding: spacing.sm, borderRadius: 12, backgroundColor: colors.primaryTint },
  loadNoticeText: { color: colors.textSecondary, fontSize: 12, textAlign: 'center' },
  loadErrorNotice: { alignItems: 'center', gap: spacing.xs, padding: spacing.sm,
    borderRadius: 12, backgroundColor: colors.errorSoft },
  retryLabel: { color: colors.primary, fontWeight: '700' },
  primaryButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.xl, borderRadius: 12, backgroundColor: colors.primary },
  primaryButtonLabel: { color: colors.white, fontWeight: '700' },
  finishedContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: spacing.md },
  finishedIcon: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center',
    borderRadius: 25, backgroundColor: colors.success, shadowColor: colors.successDark,
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.18, shadowRadius: 12, elevation: 5 },
  celebrationMessage: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 999,
    backgroundColor: colors.successSoft },
  celebrationText: { color: colors.successDark, fontSize: 14, fontWeight: '700' },
  finishedHeading: { alignItems: 'center', gap: spacing.xs },
  finishedTitle: { fontSize: 25, fontWeight: '800', color: colors.text, textAlign: 'center' },
  finishedSubtitle: { maxWidth: 300, fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: 'center' },
  paperTag: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 999, backgroundColor: colors.primaryTint },
  paperTagText: { flexShrink: 1, color: colors.primary, fontSize: 12, fontWeight: '600' },
  resultCard: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    paddingVertical: spacing.md, borderRadius: 18, backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.border },
  resultMetric: { flex: 1, alignItems: 'center', gap: spacing.xs },
  metricIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  answeredMetricIcon: { backgroundColor: colors.infoTint },
  correctMetricIcon: { backgroundColor: colors.successSoft },
  metricDivider: { width: 1, height: 68, backgroundColor: colors.border },
  resultValue: { fontSize: 22, fontWeight: '800', color: colors.primary },
  correctResultValue: { color: colors.successDark },
  resultTotal: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  resultLabel: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
});
