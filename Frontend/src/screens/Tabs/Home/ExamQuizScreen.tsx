import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { ExamQuiz } from '../../../components/ExamQuiz';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import {
  getContentErrorMessage,
  useGetAttemptQuery,
} from '../../../redux/api/contentApi';
import { useAppSelector } from '../../../redux/hooks';
import { toQuizAttempt } from '../../../features/backup/backupModel';
import {
  listDeletedLocalQuizRecords,
  listLocalQuizRecords,
} from '../../../services/localQuizData';
import { colors } from '../../../theme';
import { isExamId, isExamIndexMode } from '../../../types/exam.types';
import type { QuizAttempt } from '../../../types/exam.types';

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function ExamQuizScreen() {
  const params = useLocalSearchParams<{
    exam?: string;
    mode?: string;
    path?: string;
    title?: string;
    quizMode?: string;
    source?: string;
    attemptId?: string;
  }>();
  const exam = firstParam(params.exam);
  const indexMode = firstParam(params.mode);
  const path = firstParam(params.path);
  const title = firstParam(params.title);
  const quizMode = firstParam(params.quizMode);
  const sourceType = firstParam(params.source);
  const attemptId = firstParam(params.attemptId);
  const isReview = quizMode === 'review';
  const userId = useAppSelector((state) => state.auth.user?.id);
  const [deletionState, setDeletionState] = useState<{ key: string; deleted: boolean } | null>(null);
  const deletionKey = `${userId ?? ''}:${attemptId ?? ''}`;
  const deletionKnown = deletionState?.key === deletionKey;
  const isLocallyDeleted = deletionKnown && deletionState.deleted;
  const {
    currentData: attempt,
    isLoading: loadingAttempt,
    error: attemptError,
  } = useGetAttemptQuery(attemptId ?? '', {
    skip: !isReview || !attemptId || !userId || !deletionKnown || isLocallyDeleted || attemptId.startsWith('local-'),
  });
  const [localAttemptState, setLocalAttemptState] = useState<{
    key: string;
    attempt: QuizAttempt | null;
  } | null>(null);
  const [loadingLocalAttempt, setLoadingLocalAttempt] = useState(false);
  const [localAttemptError, setLocalAttemptError] = useState<string | null>(null);
  const localAttemptKey = `${userId ?? ''}:${attemptId ?? ''}`;
  const localAttempt = localAttemptState?.key === localAttemptKey ? localAttemptState.attempt : null;

  useEffect(() => {
    if (!isReview || !attemptId || !userId) {
      setDeletionState({ key: deletionKey, deleted: false });
      return undefined;
    }
    let active = true;
    setDeletionState(null);
    void listDeletedLocalQuizRecords(userId, 'exam-attempt').then((records) => {
      if (active) setDeletionState({
        key: deletionKey,
        deleted: records.some((record) =>
          record.recordId === attemptId || record.remoteId === attemptId ||
          `local-${record.recordId}` === attemptId),
      });
    }).catch((failure: unknown) => {
      if (active) setLocalAttemptError(failure instanceof Error ? failure.message : 'Local history is unavailable.');
    });
    return () => { active = false; };
  }, [attemptId, deletionKey, isReview, userId]);

  useEffect(() => {
    if (!isReview || !attemptId || !userId) {
      setLocalAttemptState(null);
      setLocalAttemptError(null);
      setLoadingLocalAttempt(false);
      return undefined;
    }
    let active = true;
    setLoadingLocalAttempt(true);
    setLocalAttemptError(null);
    void listLocalQuizRecords(userId, 'exam-attempt').then((records) => {
      if (!active) return;
      const localRecord = records.find((record) =>
        record.recordType === 'exam-attempt' &&
        (record.recordId === attemptId || `local-${record.recordId}` === attemptId ||
          record.payload.serverAttempt?.id === attemptId));
      setLocalAttemptState({
        key: localAttemptKey,
        attempt: localRecord?.recordType === 'exam-attempt' ? toQuizAttempt(localRecord) : null,
      });
    }).catch((error: unknown) => {
      if (active) setLocalAttemptError(error instanceof Error ? error.message : 'Local history is unavailable.');
    }).finally(() => {
      if (active) setLoadingLocalAttempt(false);
    });
    return () => { active = false; };
  }, [attemptId, isReview, localAttemptKey, userId]);

  const savedAttempt = localAttempt ?? attempt;

  const source = useMemo(() => {
    if (isReview && savedAttempt) {
      return savedAttempt.sourceType === 'cbse'
        ? { kind: 'cbse' as const, path: savedAttempt.contentPath }
        : savedAttempt.examId && savedAttempt.contentMode
          ? {
              kind: 'exam' as const,
              examId: savedAttempt.examId,
              mode: savedAttempt.contentMode,
              path: savedAttempt.contentPath,
            }
          : undefined;
    }

    if (!path) return undefined;
    if (sourceType === 'cbse') return { kind: 'cbse' as const, path };
    if (isExamId(exam) && isExamIndexMode(indexMode)) {
      return { kind: 'exam' as const, examId: exam, mode: indexMode, path };
    }
    return undefined;
  }, [savedAttempt, exam, indexMode, isReview, path, sourceType]);

  if (isReview && !attemptId) {
    return <QuizRouteError message="This quiz history item is missing." />;
  }
  if (isReview && !userId) {
    return <QuizRouteError message="Sign in to review your saved quiz history." />;
  }
  if (isReview && !deletionKnown && localAttemptError) {
    return <QuizRouteError message={localAttemptError} />;
  }
  if (isReview && !deletionKnown) {
    return (
      <ScreenWrapper>
        <View style={styles.state}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.message}>Checking local history...</Text>
        </View>
      </ScreenWrapper>
    );
  }
  if (isReview && isLocallyDeleted) {
    return <QuizRouteError message="This result was deleted from this device. Restore your Google Drive backup to bring it back." />;
  }

  if (isReview && (loadingAttempt || loadingLocalAttempt) && !savedAttempt) {
    return (
      <ScreenWrapper>
        <View style={styles.state}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.message}>Loading saved attempt...</Text>
        </View>
      </ScreenWrapper>
    );
  }

  if (isReview && !savedAttempt && (attemptError || localAttemptError)) {
    return (
      <QuizRouteError
        message={localAttemptError ?? getContentErrorMessage(attemptError, 'Could not load this attempt.')}
      />
    );
  }

  if (isReview && savedAttempt?.reviewAvailable === false && !loadingLocalAttempt) {
    return (
      <ScreenWrapper>
        <View style={styles.state}>
          <Text style={styles.message}>
            Detailed question review is available for 24 hours after submission. Your score remains in history.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonLabel}>Back to history</Text>
          </Pressable>
        </View>
      </ScreenWrapper>
    );
  }

  if (!source || (!isReview && quizMode !== 'practice' && quizMode !== 'test')) {
    return (
      <QuizRouteError message="The selected paper or quiz mode is missing. Go back and choose a paper again." />
    );
  }

  return (
    <ExamQuiz
      key={`${source.kind}:${source.path}:${quizMode}:${savedAttempt?.id ?? ''}`}
      source={source}
      title={savedAttempt?.title ?? title ?? 'Question paper'}
      quizMode={isReview ? 'review' : quizMode as 'practice' | 'test'}
      savedAttempt={savedAttempt}
    />
  );
}

function QuizRouteError({ message }: { message: string }) {
  return (
    <ScreenWrapper>
      <View style={styles.state}>
        <Text style={styles.error}>{message}</Text>
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  message: { color: colors.textSecondary },
  error: { color: colors.error, textAlign: 'center' },
  backButton: { backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12 },
  backButtonLabel: { color: colors.white, fontWeight: '700' },
});
