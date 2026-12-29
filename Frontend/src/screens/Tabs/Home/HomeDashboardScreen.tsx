import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { CustomButton } from '../../../components/Button';
import { FilterChip } from '../../../components/FilterChip';
import { ScreenHeader } from '../../../components/ScreenHeader';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import {
  getContentErrorMessage,
  useGetAttemptsQuery,
  useSaveAttemptMutation,
} from '../../../redux/api/contentApi';
import { useAppSelector } from '../../../redux/hooks';
import {
  createExamAttemptRecord,
  toAttemptSummary,
} from '../../../features/backup/backupModel';
import type {
  ExamAttemptBackup,
  LocalQuizRecord,
  SeriesResultBackup,
} from '../../../features/backup/backupModel';
import { CADENCE_LABELS } from '../../../features/mock-series/model';
import { seriesExamAllowed } from '../../../features/mock-series/preferences';
import {
  deleteLocalQuizRecord,
  listDeletedLocalQuizRecords,
  listLocalQuizRecords,
  putLocalQuizRecord,
} from '../../../services/localQuizData';
import { colors, spacing } from '../../../theme';
import type { AttemptCategory, AttemptSummary } from '../../../types/exam.types';

const filters: { label: string; value?: AttemptCategory }[] = [
  { label: 'All' },
  { label: 'JEE', value: 'jee' },
  { label: 'NEET', value: 'neet' },
  { label: 'BITSAT', value: 'bitsat' },
  { label: 'COMEDK', value: 'comedk' },
  { label: 'CBSE', value: 'cbse' },
];

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function AttemptCard({
  attempt,
  onPress,
  onDelete,
}: {
  attempt: AttemptSummary;
  onPress: () => void;
  onDelete: () => void;
}) {
  const date = new Date(attempt.createdAt);
  const dateLabel = Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString();
  return (
    <View style={[styles.attemptCard, !attempt.reviewAvailable && styles.expiredCard]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !attempt.reviewAvailable }}
        disabled={!attempt.reviewAvailable}
        onPress={onPress}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <View style={styles.attemptHeader}>
          <View style={[styles.typeBadge, attempt.attemptType === 'test' ? styles.testBadge : styles.practiceBadge]}>
            <Text style={[styles.typeBadgeLabel, attempt.attemptType === 'test' ? styles.testLabel : styles.practiceLabel]}>
              {attempt.attemptType === 'test' ? 'TEST' : 'PRACTICE'}
            </Text>
          </View>
          <Text style={styles.categoryLabel}>{attempt.category.toUpperCase()}</Text>
        </View>
        <Text numberOfLines={2} style={styles.attemptTitle}>{attempt.title}</Text>
        <Text style={styles.attemptDate}>{dateLabel}</Text>
        <View style={styles.attemptMetrics}>
          <Metric label="Score" value={`${attempt.correctCount}/${attempt.questionCount}`} color={colors.primary} />
          <Metric label="Wrong" value={String(attempt.wrongCount)} color={colors.error} />
          <Metric label="Review" value={String(attempt.markedCount)} color={colors.marked} />
          <Metric label="Time" value={formatDuration(attempt.durationSeconds)} color={colors.textSecondary} />
        </View>
        <View style={styles.openAttempt}>
          <Text style={[styles.openAttemptLabel, !attempt.reviewAvailable && styles.expiredLabel]}>
            {attempt.reviewAvailable ? 'View answers' : 'Detailed review expired'}
          </Text>
          {attempt.reviewAvailable ? <Ionicons name="chevron-forward" size={18} color={colors.primary} /> : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${attempt.title} from this device`}
        onPress={onDelete}
        style={styles.deleteButton}
      >
        <Ionicons name="trash-outline" size={17} color={colors.error} />
        <Text style={styles.deleteButtonLabel}>Delete from this device</Text>
      </Pressable>
    </View>
  );
}

function SeriesAttemptCard({ record, onPress, onDelete }: {
  record: LocalQuizRecord<SeriesResultBackup>;
  onPress: () => void;
  onDelete: () => void;
}) {
  const { result, series } = record.payload;
  const date = new Date(result.submittedAt);
  const dateLabel = Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
  return (
    <View style={styles.attemptCard}>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [pressed && styles.pressed]}>
        <View style={styles.attemptHeader}>
          <View style={[styles.typeBadge, styles.testBadge]}>
            <Text style={[styles.typeBadgeLabel, styles.testLabel]}>MOCK</Text>
          </View>
          <Text style={styles.categoryLabel}>
            {`${series.exam} · ${CADENCE_LABELS[series.cadence]} · TEST ${series.seq}`}
          </Text>
        </View>
        <Text numberOfLines={2} style={styles.attemptTitle}>{result.title}</Text>
        <Text style={styles.attemptDate}>{dateLabel}</Text>
        <View style={styles.attemptMetrics}>
          <Metric label="Score" value={`${result.score}/${result.maxScore}`} color={colors.primary} />
          <Metric label="Correct" value={String(result.correctCount)} color={colors.success} />
          <Metric label="Wrong" value={String(result.wrongCount)} color={colors.error} />
          <Metric label="Skipped" value={String(result.unansweredCount)} color={colors.textSecondary} />
        </View>
        <View style={styles.openAttempt}>
          <Text style={styles.openAttemptLabel}>View answers</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.primary} />
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${result.title} from this device`}
        onPress={onDelete}
        style={styles.deleteButton}
      >
        <Ionicons name="trash-outline" size={17} color={colors.error} />
        <Text style={styles.deleteButtonLabel}>Delete from this device</Text>
      </Pressable>
    </View>
  );
}

function Metric({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

export function HomeDashboardScreen() {
  const router = useRouter();
  const userId = useAppSelector((state) => state.auth.user?.id);
  const params = useLocalSearchParams<{
    category?: string;
    openExamAttemptId?: string | string[];
    openSeriesQuizId?: string | string[];
    openSeriesRecordId?: string | string[];
    openMockTestAttemptId?: string | string[];
  }>();
  const initialCategory = Array.isArray(params.category) ? params.category[0] : params.category;
  const [category, setCategory] = useState<AttemptCategory | undefined>(
    filters.find((filter) => filter.value === initialCategory)?.value,
  );
  const [page, setPage] = useState(1);
  const { currentData, isLoading, isFetching, error, refetch } = useGetAttemptsQuery({
    category,
    page,
  });
  const [saveAttempt] = useSaveAttemptMutation();
  const [localRecordState, setLocalRecordState] = useState<{
    userId: string | undefined;
    records: LocalQuizRecord<ExamAttemptBackup>[];
    seriesRecords: LocalQuizRecord<SeriesResultBackup>[];
    deletedRecords: Awaited<ReturnType<typeof listDeletedLocalQuizRecords>>;
  }>({ userId: undefined, records: [], seriesRecords: [], deletedRecords: [] });
  const [localLoading, setLocalLoading] = useState(false);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const loadGeneration = useRef(0);
  const openedTarget = useRef('');
  const localRecords = localRecordState.userId === userId ? localRecordState.records : [];
  const seriesRecords = localRecordState.userId === userId ? localRecordState.seriesRecords : [];
  const deletedRecords = localRecordState.userId === userId ? localRecordState.deletedRecords : [];
  const reloadLocalAttempts = useCallback(async () => {
    const generation = ++loadGeneration.current;
    if (!userId) {
      setLocalRecordState({ userId: undefined, records: [], seriesRecords: [], deletedRecords: [] });
      setLocalLoaded(true);
      return;
    }
    setLocalLoading(true);
    setLocalError(null);
    try {
      const [allRecords, deleted] = await Promise.all([
        listLocalQuizRecords(userId),
        listDeletedLocalQuizRecords(userId),
      ]);
      if (generation !== loadGeneration.current) return;
      setLocalRecordState({
        userId,
        records: allRecords.filter(
          (record): record is LocalQuizRecord<ExamAttemptBackup> => record.recordType === 'exam-attempt',
        ),
        seriesRecords: allRecords.filter(
          (record): record is LocalQuizRecord<SeriesResultBackup> => record.recordType === 'series-result',
        ),
        deletedRecords: deleted,
      });
    } catch (failure) {
      if (generation === loadGeneration.current) {
        setLocalError(failure instanceof Error ? failure.message : 'Local history is unavailable.');
      }
    } finally {
      if (generation === loadGeneration.current) {
        setLocalLoading(false);
        setLocalLoaded(true);
      }
    }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    void reloadLocalAttempts();
  }, [reloadLocalAttempts]));

  const openExamAttemptId = Array.isArray(params.openExamAttemptId)
    ? params.openExamAttemptId[0] : params.openExamAttemptId;
  const openSeriesQuizId = Array.isArray(params.openSeriesQuizId)
    ? params.openSeriesQuizId[0] : params.openSeriesQuizId;
  const openSeriesRecordId = Array.isArray(params.openSeriesRecordId)
    ? params.openSeriesRecordId[0] : params.openSeriesRecordId;
  const openMockTestAttemptId = Array.isArray(params.openMockTestAttemptId)
    ? params.openMockTestAttemptId[0] : params.openMockTestAttemptId;

  useEffect(() => {
    const target = openExamAttemptId
      ? `exam:${openExamAttemptId}`
      : openMockTestAttemptId
        ? `mock:${openMockTestAttemptId}`
        : openSeriesQuizId
          ? `series:${openSeriesQuizId}:${openSeriesRecordId ?? openSeriesQuizId}`
          : '';
    if (!target || openedTarget.current === target) return;
    openedTarget.current = target;
    router.setParams({
      openExamAttemptId: undefined,
      openSeriesQuizId: undefined,
      openSeriesRecordId: undefined,
      openMockTestAttemptId: undefined,
    });
    if (openExamAttemptId) {
      router.push({
        pathname: '/(tabs)/home/5',
        params: { attemptId: openExamAttemptId, quizMode: 'review' },
      });
    } else if (openMockTestAttemptId) {
      router.push({
        pathname: '/(tabs)/home/mock-test-review',
        params: { attemptId: openMockTestAttemptId },
      });
    } else if (openSeriesQuizId) {
      router.push({
        pathname: '/(tabs)/home/series-review',
        params: {
          quizId: openSeriesQuizId,
          localRecordId: openSeriesRecordId ?? openSeriesQuizId,
        },
      });
    }
  }, [
    openExamAttemptId, openMockTestAttemptId, openSeriesQuizId, openSeriesRecordId, router,
  ]);

  const errorMessage = error
    ? getContentErrorMessage(error, 'Could not load your quiz history.')
    : null;
  const matchingLocalRecords = localRecords.filter((record) =>
    category === undefined || record.payload.category === category);
  const pendingRecords = matchingLocalRecords.filter((record) => !record.payload.serverAttempt);
  const deletedRemoteIds = new Set(deletedRecords.flatMap((record) =>
    [record.recordId, record.remoteId].filter((value): value is string => !!value)));
  const serverAttempts = (currentData?.attempts ?? [])
    .filter((attempt) => !deletedRemoteIds.has(attempt.id)).map((attempt) => {
    const localRecord = localRecords.find((record) => record.payload.serverAttempt?.id === attempt.id);
    return localRecord ? { ...attempt, reviewAvailable: true } : attempt;
  });
  const attemptsById = new Map(serverAttempts.map((attempt) => [attempt.id, attempt]));
  for (const record of matchingLocalRecords) {
    const attempt = toAttemptSummary(record);
    attemptsById.set(attempt.id, attempt);
  }
  const visibleAttempts = [...attemptsById.values()]
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  const localPendingTests = localRecords.filter(
    (record) => !record.payload.serverAttempt && record.payload.payload.attemptType === 'test',
  ).length;
  const localPendingPractices = localRecords.filter(
    (record) => !record.payload.serverAttempt && record.payload.payload.attemptType === 'practice',
  ).length;
  const localTests = localRecords.filter((record) => record.payload.payload.attemptType === 'test').length;
  const localPractices = localRecords.filter((record) => record.payload.payload.attemptType === 'practice').length;
  const deletedSeriesIds = new Set(deletedRecords.map((record) => record.recordId));
  const visibleSeriesRecords = seriesRecords.filter((record) =>
    !deletedSeriesIds.has(record.recordId) &&
    (category === undefined || seriesExamAllowed(record.payload.series.exam, category)));
  // Local records are the source of truth for totals: the server only keeps attempts for
  // 24 hours, and locally deleted attempts must reduce the counts immediately. Server rows
  // that have no local counterpart (e.g. saved from another device) are added on top.
  const syncedServerIds = new Set(
    localRecords.map((record) => record.payload.serverAttempt?.id).filter((id): id is string => Boolean(id)),
  );
  const serverOnlyAttempts = serverAttempts.filter((attempt) => !syncedServerIds.has(attempt.id));
  const totalTests = localLoaded
    ? localTests + visibleSeriesRecords.length +
      serverOnlyAttempts.filter((attempt) => attempt.attemptType === 'test').length
    : (currentData?.summary.totalTests ?? 0) + localPendingTests + visibleSeriesRecords.length;
  const totalPractices = localLoaded
    ? localPractices + serverOnlyAttempts.filter((attempt) => attempt.attemptType === 'practice').length
    : (currentData?.summary.totalPractices ?? 0) + localPendingPractices;
  const totalAttempts = localLoaded
    ? localRecords.length + visibleSeriesRecords.length + serverOnlyAttempts.length
    : (currentData?.total ?? visibleAttempts.length) + pendingRecords.length + visibleSeriesRecords.length;
  type HistoryRow =
    | { kind: 'attempt'; id: string; createdAt: string; attempt: AttemptSummary }
    | { kind: 'series'; id: string; createdAt: string; record: LocalQuizRecord<SeriesResultBackup> };
  const historyRows: HistoryRow[] = [
    ...visibleAttempts.map((attempt) => ({
      kind: 'attempt' as const, id: attempt.id, createdAt: attempt.createdAt, attempt,
    })),
    ...visibleSeriesRecords.map((record) => ({
      kind: 'series' as const, id: `series:${record.recordId}`,
      createdAt: record.payload.result.submittedAt, record,
    })),
  ].sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));

  async function syncPendingAttempts() {
    if (!userId || syncing || pendingRecords.length === 0) return;
    setSyncing(true);
    setSyncMessage(null);
    setSyncError(null);
    let synced = 0;
    try {
      for (const record of pendingRecords) {
        const { attempt } = await saveAttempt(record.payload.payload).unwrap();
        await putLocalQuizRecord(
          userId,
          createExamAttemptRecord(
            record.payload.payload,
            record.payload.category,
            attempt,
            record.payload.createdAt,
            record.payload.questionSnapshot,
          ),
        );
        synced += 1;
      }
      setSyncMessage(`Synced ${synced} saved ${synced === 1 ? 'result' : 'results'} to your account.`);
      await Promise.all([reloadLocalAttempts(), refetch()]);
    } catch (failure) {
      setSyncError(`${synced ? `Synced ${synced} result${synced === 1 ? '' : 's'} before the error. ` : ''}${
        getContentErrorMessage(failure, 'Could not sync saved results. Retry when connected.')
      }`);
      await reloadLocalAttempts();
    } finally {
      setSyncing(false);
    }
  }

  function confirmDeleteAttempt(attempt: AttemptSummary) {
    if (!userId) return;
    const localRecord = localRecords.find((record) =>
      record.payload.serverAttempt?.id === attempt.id ||
      record.recordId === attempt.id ||
      `local-${record.recordId}` === attempt.id);
    Alert.alert(
      'Delete local history?',
      'This removes the exam details from this device only. Any Google Drive backup remains available to restore.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteLocalQuizRecord(
              userId,
              'exam-attempt',
              localRecord?.recordId ?? attempt.id,
              localRecord?.payload.serverAttempt?.id ?? (localRecord ? null : attempt.id),
            ).then(() => reloadLocalAttempts()).catch((failure: unknown) => {
              setLocalError(failure instanceof Error ? failure.message : 'Could not delete this local history.');
            });
          },
        },
      ],
    );
  }

  function confirmDeleteSeriesRecord(record: LocalQuizRecord<SeriesResultBackup>) {
    if (!userId) return;
    Alert.alert(
      'Delete local history?',
      'This removes the mock test result from this device only. Any Google Drive backup remains available to restore.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteLocalQuizRecord(userId, 'series-result', record.recordId)
              .then(() => reloadLocalAttempts())
              .catch((failure: unknown) => {
                setLocalError(failure instanceof Error ? failure.message : 'Could not delete this local history.');
              });
          },
        },
      ],
    );
  }

  function selectFilter(value?: AttemptCategory) {
    setCategory(value);
    setPage(1);
  }

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader
                  title="Dashboard"
                  subtitle="Your test and practice history"
                  titleSize={24}
                  right={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Open local history backup and restore"
                      onPress={() => router.push('/(tabs)/home/backup')}
                      style={styles.backupButton}
                    >
                      <Ionicons name="cloud-upload-outline" size={17} color={colors.primary} />
                      <Text style={styles.backupButtonLabel}>Backup</Text>
                    </Pressable>
                  }
                />

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryValue}>{totalTests}</Text>
            <Text style={styles.summaryLabel}>Total exam taken</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryValue}>{totalPractices}</Text>
            <Text style={styles.summaryLabel}>Total practice tests</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open daily, weekly and monthly mock test history"
          onPress={() => router.push('/(tabs)/home/mock-test-history')}
          style={({ pressed }) => ({
            minHeight: 64,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 16,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.white,
            opacity: pressed ? 0.78 : 1,
          })}
        >
          <Ionicons name="time-outline" size={21} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.historyTitle}>Mock test history</Text>
            <Text style={styles.stateText}>Review saved questions, answers and solutions</Text>
          </View>
          <Ionicons name="chevron-forward" size={19} color={colors.textSecondary} />
        </Pressable>

        <View style={styles.filterRow}>
          {filters.map((filter) => (
                      <FilterChip
                        key={filter.label}
                        label={filter.label}
                        selected={category === filter.value}
                        onPress={() => selectFilter(filter.value)}
                      />
                    ))}
        </View>

        <View style={styles.historyHeading}>
          <Text style={styles.historyTitle}>
            {`${category ? `${category.toUpperCase()} ` : ''}History`}
          </Text>
          <Text style={styles.historyCount}>
            {totalAttempts} total
          </Text>
        </View>

        {pendingRecords.length > 0 && page === 1 ? (
          <Pressable
            accessibilityRole="button"
            disabled={syncing}
            onPress={() => void syncPendingAttempts()}
            style={[styles.syncButton, syncing && styles.disabled]}
          >
            {syncing ? <ActivityIndicator size="small" color={colors.white} /> : <Ionicons name="cloud-upload-outline" size={18} color={colors.white} />}
            <Text style={styles.syncButtonLabel}>
              {syncing ? 'Syncing saved results…' : `Sync ${pendingRecords.length} device-saved result${pendingRecords.length === 1 ? '' : 's'}`}
            </Text>
          </Pressable>
        ) : null}
        {errorMessage ? <Text accessibilityRole="alert" style={styles.error}>{errorMessage} Device history is shown where available.</Text> : null}
        {localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}
        {syncError ? <Text accessibilityRole="alert" style={styles.error}>{syncError}</Text> : null}
        {syncMessage ? <Text style={styles.success}>{syncMessage}</Text> : null}

        {(isLoading && !currentData && !localLoaded) || (localLoading && !localLoaded) ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading history...</Text>
          </View>
        ) : errorMessage && historyRows.length === 0 && !localError ? (
          <View style={styles.state}>
            <Text style={styles.error}>{errorMessage}</Text>
                      <CustomButton title="Try again" onPress={() => void refetch()} />
          </View>
        ) : (
          <>
            <FlatList
              key={`history:${category ?? 'all'}`}
              data={historyRows}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              refreshing={isFetching}
              onRefresh={() => { void refetch(); }}
              renderItem={({ item }) => item.kind === 'attempt' ? (
                <AttemptCard
                  attempt={item.attempt}
                  onDelete={() => confirmDeleteAttempt(item.attempt)}
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/home/5',
                      params: { attemptId: item.attempt.id, quizMode: 'review' },
                    })
                  }
                />
              ) : (
                <SeriesAttemptCard
                  record={item.record}
                  onDelete={() => confirmDeleteSeriesRecord(item.record)}
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/home/series-review',
                      params: { quizId: item.record.payload.quiz.id, localRecordId: item.record.recordId },
                    })
                  }
                />
              )}
              ListEmptyComponent={
                <Text style={styles.empty}>
                  No saved attempts{category ? ` for ${category.toUpperCase()}` : ''} yet.
                </Text>
              }
            />
            {currentData && page < Math.ceil(currentData.total / currentData.pageSize) ? (
              <View style={styles.pagination}>
                <Pressable
                  accessibilityRole="button"
                  disabled={page === 1}
                  onPress={() => setPage((value) => Math.max(1, value - 1))}
                  style={[styles.pageButton, page === 1 && styles.disabled]}
                >
                  <Text style={styles.pageButtonLabel}>Previous</Text>
                </Pressable>
                <Text style={styles.pageLabel}>Page {page}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPage((value) => value + 1)}
                  style={styles.pageButton}
                >
                  <Text style={styles.pageButtonLabel}>Next</Text>
                </Pressable>
              </View>
            ) : page > 1 ? (
              <View style={styles.pagination}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPage((value) => Math.max(1, value - 1))}
                  style={styles.pageButton}
                >
                  <Text style={styles.pageButtonLabel}>Previous</Text>
                </Pressable>
                <Text style={styles.pageLabel}>Page {page}</Text>
              </View>
            ) : null}
          </>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.md, paddingTop: spacing.sm },
  backupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  backupButtonLabel: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  summaryRow: { flexDirection: 'row', gap: spacing.sm },
  summaryCard: {
    flex: 1,
    minHeight: 76,
    justifyContent: 'center',
    gap: 2,
    padding: spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  summaryValue: { fontSize: 22, fontWeight: '800', color: colors.primary },
  summaryLabel: { fontSize: 11, color: colors.textSecondary },
  filterRow: { flexDirection: 'row', gap: spacing.sm },
  historyHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  historyTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  historyCount: { fontSize: 12, color: colors.textSecondary },
  list: { gap: spacing.md, paddingBottom: spacing.md },
  attemptCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  deleteButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  deleteButtonLabel: { fontSize: 12, fontWeight: '700', color: colors.error },
  pressed: { opacity: 0.75 },
  expiredCard: { opacity: 0.78 },
  attemptHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  typeBadge: { paddingHorizontal: spacing.sm, paddingVertical: 5, borderRadius: 20 },
  testBadge: { backgroundColor: colors.primaryTint },
    practiceBadge: { backgroundColor: colors.successSoft },
  typeBadgeLabel: { fontSize: 10, fontWeight: '800' },
  testLabel: { color: colors.primary },
  practiceLabel: { color: colors.success },
  categoryLabel: { fontSize: 10, fontWeight: '700', color: colors.textSecondary },
  attemptTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  attemptDate: { fontSize: 11, color: colors.textSecondary },
  attemptMetrics: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  metric: { alignItems: 'center', gap: 2 },
  metricValue: { fontSize: 13, fontWeight: '700' },
  metricLabel: { fontSize: 10, color: colors.textSecondary },
  openAttempt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  openAttemptLabel: { fontSize: 12, fontWeight: '700', color: colors.primary },
  expiredLabel: { color: colors.textSecondary },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  stateText: { color: colors.textSecondary },
  error: { textAlign: 'center', color: colors.error },
  success: { textAlign: 'center', color: colors.success },
  syncButton: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: 12, backgroundColor: colors.primary,
  },
  syncButtonLabel: { color: colors.white, fontWeight: '700', fontSize: 13 },
  empty: { padding: spacing.lg, textAlign: 'center', color: colors.textSecondary },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pageButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 10, backgroundColor: colors.white },
  pageButtonLabel: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  pageLabel: { color: colors.textSecondary, fontSize: 12 },
  disabled: { opacity: 0.4 },
});
