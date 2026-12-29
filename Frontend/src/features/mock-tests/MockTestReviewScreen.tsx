import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CustomButton } from '../../components/Button';
import { QuizPlayer } from '../../components/QuizPlayer';
import type { QuizPlayerQuestion } from '../../components/QuizPlayer';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { getContentErrorMessage } from '../../redux/api/contentApi';
import { useGetMockTestReviewQuery } from '../../redux/api/mockTestsApi';
import { useAppSelector } from '../../redux/hooks';
import { colors } from '../../theme';
import { QuizResultSummary } from '../quiz-core/QuizResultSummary';
import { quizStyles as styles } from '../quiz-core/styles';
import { getMockTestAttempt, saveMockTestAttempt } from './localHistory';
import {
  MOCK_TEST_CADENCE_COPY, MOCK_TEST_EXAM_LABELS,
  type MockTestAttempt,
} from './model';

export default function MockTestReviewScreen() {
  const params = useLocalSearchParams<{ attemptId?: string | string[] }>();
  const attemptId = Array.isArray(params.attemptId) ? params.attemptId[0] : params.attemptId;
  const userId = useAppSelector((state) => state.auth.user?.id);
  const [loaded, setLoaded] = useState<{ key: string; attempt: MockTestAttempt | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshWarning, setRefreshWarning] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const key = `${userId ?? ''}:${attemptId ?? ''}`;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    if (!userId || !attemptId) {
      setLoaded({ key, attempt: null });
      setLoading(false);
      return undefined;
    }
    void getMockTestAttempt(userId, attemptId).then((attempt) => {
      if (active) setLoaded({ key, attempt });
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Could not load this local review.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attemptId, key, userId]);

  const attempt = loaded?.key === key ? loaded.attempt : null;
  const refreshedReview = useGetMockTestReviewQuery({
    userId: userId ?? '',
    exam: attempt?.exam ?? 'JEE_MAINS',
    cadence: attempt?.cadence ?? 'DAILY',
    date: attempt?.date ?? '01-01-2000',
  }, { skip: !userId || !attempt?.synced, refetchOnMountOrArgChange: true });
  useEffect(() => {
    if (!userId || !attempt || !refreshedReview.currentData) return;
    void saveMockTestAttempt(userId, { ...attempt, quiz: refreshedReview.currentData }).catch((failure: unknown) => {
      setRefreshWarning(failure instanceof Error ? failure.message : 'Could not refresh saved image links.');
    });
  }, [attempt, refreshedReview.currentData, userId]);

  if (loading) {
    return <ScreenWrapper><View style={styles.reviewState}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Opening your saved review…</Text></View></ScreenWrapper>;
  }
  if (error || !attempt) {
    return (
      <ScreenWrapper>
        <View style={styles.reviewState}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>‹ Mock test history</Text></Pressable>
          <Ionicons name="cloud-offline-outline" size={29} color={colors.primary} />
          <Text accessibilityRole="alert" style={styles.error}>{error ?? 'This test is not saved on this device.'}</Text>
          <Text style={styles.muted}>Detailed answers and solutions are stored locally on the device where you submitted this test.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>Back to history</Text></Pressable>
        </View>
      </ScreenWrapper>
    );
  }

  const reviewQuiz = refreshedReview.currentData ?? attempt.quiz;
  const hasAnswerKey = reviewQuiz.questions.every((question) => question.correctAnswer !== undefined);
  const questions: QuizPlayerQuestion[] = reviewQuiz.questions.map((question) => ({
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
      isCorrect: option === question.correctAnswer,
    })),
    answer: question.correctAnswer,
    explanation: question.explanation,
    explanationImages: question.explanationImages,
  }));
  const selected = Object.fromEntries(reviewQuiz.questions.flatMap((question, questionIndex) =>
    attempt.selected[question.id] === undefined ? [] : [[questionIndex, attempt.selected[question.id]]],
  ));
  const result = {
    quizId: attempt.quiz.id,
    title: attempt.title,
    quizDate: attempt.quiz.quizDate,
    score: attempt.result.score,
    maxScore: attempt.result.maxScore,
    correctCount: attempt.result.correctCount,
    wrongCount: attempt.result.wrongCount,
    unansweredCount: attempt.result.unansweredCount,
    submittedAt: attempt.result.submittedAt,
  };

  return (
    <QuizPlayer
      key={attempt.attemptId}
      title={attempt.title}
      modeLabel="Saved mock test review"
      questions={questions}
      selected={selected}
      visited={new Set(questions.map((_question, questionIndex) => questionIndex))}
      marked={new Set()}
      currentIndex={Math.min(index, Math.max(0, questions.length - 1))}
      details={(
        <View style={styles.reviewState}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>‹ Mock test history</Text></Pressable>
          <Text style={styles.small}>
            {`${MOCK_TEST_EXAM_LABELS[attempt.exam]} · ${MOCK_TEST_CADENCE_COPY[attempt.cadence].title} · ${attempt.date}`}
          </Text>
          <QuizResultSummary result={result} sourceLabel="Your score, answers and solutions are saved on this device." />
          <Text style={styles.small}>Correct answers are green. Your choices and solutions are shown below.</Text>
          {!hasAnswerKey && refreshedReview.isFetching ? (
            <Text style={styles.muted}>Loading the answer key and solutions…</Text>
          ) : null}
          {!hasAnswerKey && refreshedReview.error ? (
            <>
              <Text accessibilityRole="alert" style={styles.error}>
                {getContentErrorMessage(refreshedReview.error, 'Could not load the answer key.')}
              </Text>
              <CustomButton title="Retry loading solutions" variant="secondary"
                onPress={() => { void refreshedReview.refetch(); }} />
            </>
          ) : null}
          {!hasAnswerKey && !refreshedReview.isFetching && !refreshedReview.error ? (
            <Text style={styles.small}>Connect to load the answer key and solutions.</Text>
          ) : null}
          {refreshWarning ? <Text accessibilityRole="alert" style={styles.error}>{refreshWarning}</Text> : null}
          {refreshedReview.error ? <Text style={styles.small}>Showing the saved review; images may need an internet connection to refresh.</Text> : null}
        </View>
      )}
      readOnly
      showMark={false}
      onAnswer={() => undefined}
      onNavigate={setIndex}
      onSubmit={() => undefined}
      onExit={() => router.back()}
    />
  );
}
