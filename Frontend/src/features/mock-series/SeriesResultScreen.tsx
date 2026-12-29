import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CustomButton } from '../../components/Button';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { QuizResultSummary } from '../quiz-core/QuizResultSummary';
import { colors } from '../../theme';
import { useAppSelector } from '../../redux/hooks';
import { useGetSeriesHistoryQuery } from '../../redux/api/mockSeriesApi';
import { quizStyles as styles } from '../quiz-core/styles';
import { parseResult } from '../quiz-core/model';
import type { LocalQuizRecord, SeriesResultBackup } from '../backup/backupModel';
import {
  deleteLocalQuizRecord,
  listDeletedLocalQuizRecords,
  listLocalQuizRecords,
} from '../../services/localQuizData';
import {
  CADENCE_LABELS,
  seriesCoordsFromId,
  type SeriesHistoryEntry,
} from './model';

interface Row extends SeriesHistoryEntry {
  localRecordId?: string;
}

export default function SeriesResultScreen() {
  const params = useLocalSearchParams<{ justSubmitted?: string | string[]; completion?: string | string[] }>();
  const justSubmittedId = Array.isArray(params.justSubmitted) ? params.justSubmitted[0] : params.justSubmitted;
  const completionParam = Array.isArray(params.completion) ? params.completion[0] : params.completion;
  let completionResult = null;
  if (completionParam) {
    try {
      completionResult = parseResult(JSON.parse(completionParam));
    } catch {
      completionResult = null;
    }
  }
  const userId = useAppSelector((state) => state.auth.user?.id);
  const history = useGetSeriesHistoryQuery(
    { userId: userId ?? '', page: 1 },
    { skip: !userId, refetchOnMountOrArgChange: true },
  );
  const [localRecordState, setLocalRecordState] = useState<{
    userId: string | null;
    records: LocalQuizRecord<SeriesResultBackup>[];
    deletedRecords: Awaited<ReturnType<typeof listDeletedLocalQuizRecords>>;
  }>({ userId: null, records: [], deletedRecords: [] });
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const loadGeneration = useRef(0);
  const localRecords = localRecordState.userId === userId ? localRecordState.records : [];
  const deletedRecords = localRecordState.userId === userId ? localRecordState.deletedRecords : [];
  const reloadLocalResults = useCallback(async () => {
    const generation = ++loadGeneration.current;
    if (!userId) {
      setLocalRecordState({ userId: null, records: [], deletedRecords: [] });
      return;
    }
    setLocalLoading(true);
    setLocalError(null);
    try {
      const [records, deleted] = await Promise.all([
        listLocalQuizRecords(userId, 'series-result'),
        listDeletedLocalQuizRecords(userId, 'series-result'),
      ]);
      if (generation !== loadGeneration.current) return;
      setLocalRecordState({
        userId,
        records: records.filter(
          (record): record is LocalQuizRecord<SeriesResultBackup> => record.recordType === 'series-result',
        ),
        deletedRecords: deleted,
      });
    } catch (failure) {
      if (generation === loadGeneration.current) {
        setLocalError(failure instanceof Error ? failure.message : 'Local mock test history is unavailable.');
      }
    } finally {
      if (generation === loadGeneration.current) setLocalLoading(false);
    }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    void reloadLocalResults();
  }, [reloadLocalResults]));

  const deletedIds = new Set(deletedRecords.map((record) => record.recordId));
  const byId = new Map<string, Row>();
  for (const entry of history.currentData?.tests ?? []) {
    if (!deletedIds.has(entry.id)) byId.set(entry.id, entry);
  }
  for (const record of localRecords) {
    if (deletedIds.has(record.recordId)) continue;
    byId.set(record.recordId, {
      id: record.payload.quiz.id,
      localRecordId: record.recordId,
      exam: record.payload.series.exam,
      cadence: record.payload.series.cadence,
      seq: record.payload.series.seq,
      title: record.payload.result.title,
      quizDate: record.payload.result.quizDate,
      attempt: record.payload.result,
    });
  }
  const rows = [...byId.values()].sort((left, right) =>
    Date.parse(right.attempt?.submittedAt ?? right.quizDate) -
    Date.parse(left.attempt?.submittedAt ?? left.quizDate));
  const submittedRecord = localRecords.find((record) =>
    record.recordId === justSubmittedId || record.payload.quiz.id === justSubmittedId);

  if (justSubmittedId) {
    if (!userId) {
      return (
        <ScreenWrapper>
          <View style={styles.reviewState}>
            <Text style={styles.muted}>Sign in to open your saved test result.</Text>
            <CustomButton title="Back to mock tests" variant="ghost"
              onPress={() => router.replace('/(tabs)/home/mock-test')} />
          </View>
        </ScreenWrapper>
      );
    }
    const submittedSeries = seriesCoordsFromId(justSubmittedId);
    if (completionResult?.quizId === justSubmittedId && submittedSeries) {
      return (
        <ScreenWrapper>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.heading}>Mock test completed</Text>
            <Text style={styles.small}>
              {`${submittedSeries.exam} · ${CADENCE_LABELS[submittedSeries.cadence]} · Test ${submittedSeries.seq}`}
            </Text>
            <QuizResultSummary result={completionResult} sourceLabel="Your score is synced. Your answers and review are available on this device." />
            <CustomButton title="Review Answer" onPress={() => router.replace({
              pathname: '/(tabs)/home/6',
              params: { openSeriesQuizId: justSubmittedId, openSeriesRecordId: justSubmittedId },
            })} />
            <CustomButton title="Go to Home" variant="ghost"
              onPress={() => router.replace('/(tabs)/home')} />
          </ScrollView>
        </ScreenWrapper>
      );
    }
    if (localRecordState.userId !== userId || localLoading) {
      return (
        <ScreenWrapper>
          <View style={styles.reviewState}><ActivityIndicator /><Text style={styles.muted}>Preparing your result…</Text></View>
        </ScreenWrapper>
      );
    }
    if (!submittedRecord) {
      return (
        <ScreenWrapper>
          <View style={styles.reviewState}>
            <Text accessibilityRole="alert" style={styles.error}>
              {localError ?? 'Your test finished, but its result could not be loaded on this device.'}
            </Text>
            <CustomButton title="Open mock test history" onPress={() => router.replace('/(tabs)/home/series-result')} />
            <CustomButton title="Back to mock tests" variant="ghost" onPress={() => router.replace('/(tabs)/home/mock-test')} />
          </View>
        </ScreenWrapper>
      );
    }
    const { result, series } = submittedRecord.payload;
    return (
      <ScreenWrapper>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>Mock test completed</Text>
          <Text style={styles.small}>{`${series.exam} · ${CADENCE_LABELS[series.cadence]} · Test ${series.seq}`}</Text>
          <QuizResultSummary result={result} sourceLabel="Your answers and solutions are saved on this device." />
          <CustomButton title="Review Answer" onPress={() => router.replace({
            pathname: '/(tabs)/home/6',
            params: {
              openSeriesQuizId: submittedRecord.payload.quiz.id,
              openSeriesRecordId: submittedRecord.recordId,
            },
          })} />
          <CustomButton title="Go to Home" variant="ghost"
            onPress={() => router.replace('/(tabs)/home')} />
        </ScrollView>
      </ScreenWrapper>
    );
  }

  function confirmDelete(row: Row) {
    if (!userId) return;
    Alert.alert(
      'Delete local history?',
      'This removes the result and review from this device only. Any Google Drive backup remains available to restore.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteLocalQuizRecord(userId, 'series-result', row.localRecordId ?? row.id).then(() =>
              reloadLocalResults()).catch((failure: unknown) => {
              setLocalError(failure instanceof Error ? failure.message : 'Could not delete this local history.');
            });
          },
        },
      ],
    );
  }

  return (
    <ScreenWrapper>
      <FlatList
        data={rows}
        keyExtractor={(entry) => entry.localRecordId ?? entry.id}
        contentContainerStyle={styles.content}
        initialNumToRender={6}
        windowSize={5}
        ListHeaderComponent={(
          <View style={styles.content}>
            <View style={styles.screenHeader}>
              <Pressable accessibilityRole="button" accessibilityLabel="Go back"
                onPress={() => router.canGoBack() ? router.back() : router.navigate('/(tabs)/home')}
                style={styles.backButton}>
                <Ionicons name="arrow-back" size={20} color={colors.text} />
              </Pressable>
              <View style={styles.flex}>
                <Text style={styles.heading}>Mock test history</Text>
                <Text style={styles.small}>Every series test you have completed</Text>
              </View>
            </View>
            {!userId && <Text style={styles.muted}>Sign in to view your mock test history.</Text>}
            {localError ? <Text style={styles.error}>{localError}</Text> : null}
            {history.error && <Text style={styles.muted}>Cloud history is temporarily unavailable; showing device history.</Text>}
            {history.isFetching && <ActivityIndicator />}
            {localLoading && <ActivityIndicator />}
          </View>
        )}
        renderItem={({ item }) => (
          <View style={[styles.panel, styles.historyCard]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({
                pathname: '/(tabs)/home/series-review',
                params: { quizId: item.id, localRecordId: item.localRecordId ?? item.id },
              })}
              style={({ pressed }) => [styles.historyCopy, pressed && styles.historyPressed]}
            >
              <View style={styles.historyIcon}>
                <Text style={styles.historyIconText}>✓</Text>
              </View>
              <View style={styles.historyCopy}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.small}>
                  {`${item.exam} · ${CADENCE_LABELS[item.cadence]} · Test ${item.seq} · ${item.quizDate}`}
                </Text>
                <Text style={styles.muted}>
                  {item.attempt ? `${item.attempt.score} / ${item.attempt.maxScore}` : 'Result not saved on this device'}
                </Text>
              </View>
              <Text style={styles.historyArrow}>›</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${item.title} from this device`}
              onPress={() => confirmDelete(item)}
              style={{ minWidth: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="trash-outline" size={18} color={colors.error} />
            </Pressable>
          </View>
        )}
        ListEmptyComponent={!localLoading && !history.isFetching && !rows.length && userId
          ? <Text style={styles.muted}>You haven’t completed any series mock tests yet. Take your first test from the Mock tests screen.</Text>
          : undefined}
        ListFooterComponent={(
          <View style={styles.content}>
            {rows.length > 0 && <Text style={styles.small}>History is saved on this device. Use Drive backup to move it to another device.</Text>}
            <CustomButton title="Take a mock test" onPress={() => router.navigate('/(tabs)/home/mock-test')} />
            <CustomButton title="Back to Home" variant="ghost" onPress={() => router.navigate('/(tabs)/home')} />
          </View>
        )}
      />
    </ScreenWrapper>
  );
}
