import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  contentQueryOptions,
  getContentErrorMessage,
  useGetCbseQuestionsQuery,
  useGetExamFileQuery,
} from '../redux/api/contentApi';
import { colors, spacing } from '../theme';
import type { QuestionPage, QuestionSource } from '../types/exam.types';
import { QuestionList } from './QuestionList';
import { ScreenWrapper } from './ScreenWrapper';

interface QuestionBrowserProps {
  title: string;
  source?: QuestionSource;
}

export function QuestionBrowser({ title, source }: QuestionBrowserProps) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const [page, setPage] = useState(1);
  const options = { ...contentQueryOptions, skip: !isFocused };
  const examQuery = useGetExamFileQuery(
    source?.kind === 'exam'
      ? { examId: source.examId, mode: source.mode, path: source.path, page }
      : skipToken,
    options,
  );
  const cbseQuery = useGetCbseQuestionsQuery(
    source?.kind === 'cbse' ? { path: source.path, page } : skipToken,
    options,
  );
  const query = source?.kind === 'exam' ? examQuery : cbseQuery;
  const sourceKey = source?.kind === 'exam'
    ? `${source.kind}:${source.examId}:${source.mode}:${source.path}`
    : source ? `${source.kind}:${source.path}` : '';
  const [retainedPage, setRetainedPage] = useState<{ sourceKey: string; data: QuestionPage } | null>(null);
  useEffect(() => {
    if (query.currentData) setRetainedPage({ sourceKey, data: query.currentData });
  }, [query.currentData, sourceKey]);
  const data = query.currentData ??
    (retainedPage?.sourceKey === sourceKey ? retainedPage.data : undefined);
  const loading = !data && (query.isLoading || query.isFetching);
  const error = !source
    ? 'Question selection is missing. Go back and choose a chapter or exam.'
    : !data && query.error
      ? getContentErrorMessage(query.error, 'Could not load questions.')
      : null;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </Pressable>
          <Text numberOfLines={2} style={styles.title}>{title}</Text>
        </View>
        {loading ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading questions...</Text>
          </View>
        ) : error ? (
          <View style={styles.state}>
            <Text style={styles.error}>{error}</Text>
            {source && (
              <Pressable accessibilityRole="button" style={styles.retry} onPress={() => void query.refetch()}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <>
            {!query.currentData && query.isFetching ? (
              <View accessibilityLiveRegion="polite" style={styles.loadingNotice}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.stateText}>Loading page {page}…</Text>
              </View>
            ) : null}
            {data && query.error ? (
              <View style={styles.errorNotice}>
                <Text style={styles.error}>Could not load this page. Your current questions are still available.</Text>
                <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
                  <Text style={styles.retryText}>Retry</Text>
                </Pressable>
              </View>
            ) : null}
            <QuestionList
              key={`${sourceKey}:${data?.page ?? page}`}
              questions={data?.questions ?? []}
              startIndex={((data?.page ?? page) - 1) * (data?.pageSize ?? 20)}
              refreshing={query.isFetching}
              onRefresh={() => void query.refetch()}
            />
          </>
        )}
        {data && (
          <View style={styles.pager}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous page"
              disabled={data.page === 1 || query.isFetching}
              style={[styles.iconButton, (data.page === 1 || query.isFetching) && styles.disabled]}
              onPress={() => setPage(Math.max(1, data.page - 1))}
            >
              <Ionicons name="chevron-back" size={22} color={colors.text} />
            </Pressable>
            <Text style={styles.pageNumber}>Page {data.page} of {totalPages}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next page"
              disabled={!data.hasMore || query.isFetching}
              style={[styles.iconButton, (!data.hasMore || query.isFetching) && styles.disabled]}
              onPress={() => setPage(data.page + 1)}
            >
              <Ionicons name="chevron-forward" size={22} color={colors.text} />
            </Pressable>
          </View>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.md, paddingTop: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { flex: 1, fontSize: 19, fontWeight: '700', color: colors.text },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  loadingNotice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  errorNotice: { alignItems: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: 10, backgroundColor: colors.errorSoft },
  stateText: { color: colors.textSecondary },
  error: { color: colors.error, textAlign: 'center' },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 20, backgroundColor: colors.primary },
  retryText: { fontWeight: '600', color: colors.white },
  pager: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: spacing.sm },
  pageNumber: { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  disabled: { opacity: 0.35 },
});