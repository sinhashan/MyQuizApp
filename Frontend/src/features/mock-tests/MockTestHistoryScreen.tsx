import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CustomButton } from '../../components/Button';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useGetMockTestHistoryQuery, useCompleteMockTestMutation } from '../../redux/api/mockTestsApi';
import { getContentErrorMessage } from '../../redux/api/contentApi';
import { useAppSelector } from '../../redux/hooks';
import { colors } from '../../theme';
import { quizStyles as styles } from '../quiz-core/styles';
import { QuizResultSummary } from '../quiz-core/QuizResultSummary';
import {
  MOCK_TEST_CADENCE_COPY, MOCK_TEST_EXAM_LABELS,
  parseMockTestCompletionSummary, type MockTestAttempt,
} from './model';
import {
  deleteMockTestAttempt, listMockTestAttempts, saveMockTestAttempt,
} from './localHistory';

function displayDate(value: string) {
  const [day, month, year] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default function MockTestHistoryScreen() {
  const params = useLocalSearchParams<{ justSubmitted?: string | string[]; completion?: string | string[] }>();
  const justSubmittedId = Array.isArray(params.justSubmitted) ? params.justSubmitted[0] : params.justSubmitted;
  const completionParam = Array.isArray(params.completion) ? params.completion[0] : params.completion;
  let submittedCompletion = null;
  if (completionParam) {
    try {
      submittedCompletion = parseMockTestCompletionSummary(JSON.parse(completionParam));
    } catch {
      submittedCompletion = null;
    }
  }
  const userId = useAppSelector((state) => state.auth.user?.id);
  const remote = useGetMockTestHistoryQuery(
    { userId: userId ?? '' },
    { skip: !userId, refetchOnMountOrArgChange: true },
  );
  const [complete] = useCompleteMockTestMutation();
  const [records, setRecords] = useState<MockTestAttempt[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedForUser, setLoadedForUser] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setLoadedForUser(null);
    setLocalError(null);
    try {
      setRecords(await listMockTestAttempts(userId));
      setLoadedForUser(userId);
    } catch (error) {
      setLocalError(getContentErrorMessage(error, 'Could not load this device’s mock test history.'));
      setLoadedForUser(userId);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  async function syncRecord(attempt: MockTestAttempt) {
    if (!userId) return;
    try {
      await complete({
        userId, exam: attempt.exam, cadence: attempt.cadence,
        date: attempt.date, attemptId: attempt.attemptId,
        answers: attempt.quiz.questions.map((question) => ({
          questionId: question.id,
          answer: attempt.selected[question.id] ?? null,
        })),
        durationSeconds: attempt.result.durationSeconds ?? 0,
        expectedSummary: {
          questionCount: attempt.quiz.questions.length,
          answeredCount: attempt.result.correctCount + attempt.result.wrongCount,
          score: attempt.result.score,
          maxScore: attempt.result.maxScore,
          correctCount: attempt.result.correctCount,
          wrongCount: attempt.result.wrongCount,
          unansweredCount: attempt.result.unansweredCount,
        },
      }).unwrap();
      const synced = { ...attempt, synced: true };
      await saveMockTestAttempt(userId, synced);
      setRecords((current) => current.map((entry) =>
        entry.attemptId === attempt.attemptId ? synced : entry));
    } catch (error) {
      setLocalError(getContentErrorMessage(error, 'Could not sync this test. Check your connection and retry.'));
    }
  }

  function confirmDelete(attempt: MockTestAttempt) {
    if (!userId) return;
    Alert.alert(
      'Remove this test from this device?',
      'Its questions, answers and solutions will be deleted from local history. Cloud progress counts are not changed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove', style: 'destructive',
          onPress: () => {
            void deleteMockTestAttempt(userId, attempt.attemptId).then(() => reload()).catch((error: unknown) => {
              setLocalError(getContentErrorMessage(error, 'Could not remove this local test.'));
            });
          },
        },
      ],
    );
  }

  const submittedAttempt = records.find((attempt) => attempt.attemptId === justSubmittedId);
  if (justSubmittedId) {
    if (!userId) {
      return (
        <ScreenWrapper>
          <View style={styles.reviewState}>
            <Text style={styles.muted}>Sign in to open your saved test result.</Text>
            <CustomButton title="Back to mock tests" variant="ghost" onPress={() => router.replace('/(tabs)/home/mock-test')} />
          </View>
        </ScreenWrapper>
      );
    }
    if (submittedCompletion?.attemptId === justSubmittedId) {
      const [day, month, year] = submittedCompletion.date.split('-');
      const result = {
        quizId: submittedCompletion.attemptId,
        title: submittedCompletion.title,
        quizDate: `${year}-${month}-${day}`,
        score: submittedCompletion.score,
        maxScore: submittedCompletion.maxScore,
        correctCount: submittedCompletion.correctCount,
        wrongCount: submittedCompletion.wrongCount,
        unansweredCount: submittedCompletion.unansweredCount,
        submittedAt: submittedCompletion.completedAt,
      };
      return (
        <ScreenWrapper>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.heading}>Mock test completed</Text>
            <Text style={styles.small}>
              {`${MOCK_TEST_EXAM_LABELS[submittedCompletion.exam]} · ${MOCK_TEST_CADENCE_COPY[submittedCompletion.cadence].title} · ${displayDate(submittedCompletion.date)}`}
            </Text>
            <QuizResultSummary result={result} sourceLabel="Your score is synced. Review answers and solutions are available on this device." />
            <CustomButton title="Review Answer" onPress={() => router.replace({
              pathname: '/(tabs)/home/6',
              params: { openMockTestAttemptId: submittedCompletion.attemptId },
            })} />
            <CustomButton title="Go to Home" variant="ghost"
              onPress={() => router.replace('/(tabs)/home')} />
          </ScrollView>
        </ScreenWrapper>
      );
    }
    if (loadedForUser !== userId || loading) {
      return (
        <ScreenWrapper>
          <View style={styles.reviewState}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Preparing your result…</Text></View>
        </ScreenWrapper>
      );
    }
    if (!submittedAttempt) {
      return (
        <ScreenWrapper>
          <View style={styles.reviewState}>
            <Text accessibilityRole="alert" style={styles.error}>
              {localError ?? 'Your test finished, but its result could not be loaded on this device.'}
            </Text>
            <CustomButton title="Open mock test history" onPress={() => router.replace('/(tabs)/home/mock-test-history')} />
            <CustomButton title="Back to mock tests" variant="ghost" onPress={() => router.replace('/(tabs)/home/mock-test')} />
          </View>
        </ScreenWrapper>
      );
    }
    const result = {
      quizId: submittedAttempt.quiz.id,
      title: submittedAttempt.title,
      quizDate: submittedAttempt.quiz.quizDate,
      ...submittedAttempt.result,
    };
    return (
      <ScreenWrapper>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>Mock test completed</Text>
          <Text style={styles.small}>
            {`${MOCK_TEST_EXAM_LABELS[submittedAttempt.exam]} · ${MOCK_TEST_CADENCE_COPY[submittedAttempt.cadence].title} · ${displayDate(submittedAttempt.date)}`}
          </Text>
          <QuizResultSummary result={result} sourceLabel="Your answers and solutions are saved on this device." />
          <CustomButton title="Review Answer" onPress={() => router.replace({
            pathname: '/(tabs)/home/6',
            params: { openMockTestAttemptId: submittedAttempt.attemptId },
          })} />
          <CustomButton title="Go to Home" variant="ghost"
            onPress={() => router.replace('/(tabs)/home')} />
        </ScrollView>
      </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper>
      <FlatList
        data={records}
        keyExtractor={(entry) => entry.attemptId}
        contentContainerStyle={styles.content}
        initialNumToRender={8}
        windowSize={5}
        ListHeaderComponent={(
          <View style={styles.content}>
            <View style={styles.screenHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Go back"
                onPress={() => router.canGoBack() ? router.back() : router.navigate('/(tabs)/home/mock-test')}
                style={styles.backButton}
              >
                <Ionicons name="arrow-back" size={20} color={colors.text} />
              </Pressable>
              <View style={styles.flex}>
                <Text style={styles.heading}>Mock test history</Text>
                <Text style={styles.small}>Your attempts, answers and solutions saved on this device</Text>
              </View>
            </View>
            {!userId ? <Text style={styles.muted}>Sign in to view mock test history.</Text> : null}
            {remote.currentData ? (
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Tests completed</Text>
                <Text style={styles.title}>{remote.currentData.total}</Text>
                <Text style={styles.small}>Scores and time sync to your account; answers and solutions stay on this device.</Text>
              </View>
            ) : null}
            {remote.error ? (
              <Text style={styles.small}>Cloud progress is temporarily unavailable; your local history is still shown.</Text>
            ) : null}
            {localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}
            {remote.isFetching || loading ? <ActivityIndicator color={colors.primary} /> : null}
          </View>
        )}
        renderItem={({ item }) => {
          const cloudRecord = remote.currentData?.completed.find((entry) =>
            entry.attemptId === item.attemptId);
          const cloudHistoryComplete = remote.currentData
            ? remote.currentData.completed.length === remote.currentData.total
            : false;
          const needsSync = !item.synced || (!cloudRecord && cloudHistoryComplete) ||
            cloudRecord?.questionCount === 0;
          return (
            <View style={[styles.panel, styles.historyCard]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({
                  pathname: '/(tabs)/home/mock-test-review',
                  params: { attemptId: item.attemptId },
                })}
                style={({ pressed }) => [styles.historyCopy, pressed && styles.historyPressed]}
              >
                <View style={styles.historyIcon}>
                  <Ionicons name="checkmark" size={21} color={colors.success} />
                </View>
                <View style={styles.historyCopy}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.small}>
                    {`${MOCK_TEST_EXAM_LABELS[item.exam]} · ${MOCK_TEST_CADENCE_COPY[item.cadence].title} · ${displayDate(item.date)}`}
                  </Text>
                  <Text style={styles.muted}>{`${item.result.score} / ${item.result.maxScore} · ${item.result.correctCount} correct`}</Text>
                  <Text style={[styles.small, needsSync && { color: colors.primary }]}>
                    {needsSync ? 'Saved on device · Sync summary' : 'Summary synced'}
                  </Text>
                </View>
                <Text style={styles.historyArrow}>›</Text>
              </Pressable>
              <View style={{ alignItems: 'center', gap: 2 }}>
                {needsSync ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Sync ${item.title}`}
                    onPress={() => { void syncRecord(item); }}
                    style={{ padding: 9 }}
                  >
                    <Ionicons name="cloud-upload-outline" size={18} color={colors.primary} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${item.title} from this device`}
                  onPress={() => confirmDelete(item)}
                  style={{ padding: 9 }}
                >
                  <Ionicons name="trash-outline" size={17} color={colors.error} />
                </Pressable>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={!loading && !records.length && userId ? (
          <View style={[styles.panel, { alignItems: 'center' }]}>
            <Ionicons name="document-text-outline" size={30} color={colors.primary} />
            <Text style={styles.title}>Your first mock test is waiting</Text>
            <Text style={styles.muted}>Take a test to save your score, answers and step-by-step review here.</Text>
          </View>
        ) : undefined}
        ListFooterComponent={(
          <View style={styles.content}>
            <CustomButton title="Take a mock test" onPress={() => router.replace('/(tabs)/home/mock-test')} />
            <CustomButton title="Back to Home" variant="ghost" onPress={() => router.navigate('/(tabs)/home')} />
          </View>
        )}
      />
    </ScreenWrapper>
  );
}
