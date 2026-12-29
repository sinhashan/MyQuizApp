import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '../../../components/Card';
import { ShimmerCardList } from '../../../components/Skeleton';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { getContentErrorMessage, useGetNotesSubjectQuery } from '../../../redux/api/contentApi';
import { colors, spacing } from '../../../theme';
import type { NotesSubjectId } from '../../../types/exam.types';

const subjectIds: NotesSubjectId[] = ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS', 'BIOLOGY'];

function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function NotesSubjectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ subject?: string; chapter?: string }>();
  const value = Array.isArray(params.subject) ? params.subject[0] : params.subject;
  const chapterTitle = Array.isArray(params.chapter) ? params.chapter[0] : params.chapter;
  const subject = subjectIds.find((item) => item === value);
  const query = useGetNotesSubjectQuery(subject ?? skipToken);
  const files = query.currentData?.files ?? [];
  const normalizedChapterTitle = chapterTitle?.toLowerCase().replace(/[^a-z0-9]/g, '');
  const matchingFiles = normalizedChapterTitle
    ? files.filter((file) => [
      file.title,
      file.key.split('/').pop()?.replace(/\.pdf$/i, '') ?? '',
    ].some((name) => {
      const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return normalized === normalizedChapterTitle ||
        normalized.includes(normalizedChapterTitle) ||
        normalizedChapterTitle.includes(normalized);
    }))
    : [];
  const visibleFiles = matchingFiles.length ? matchingFiles : files;
  const error = !subject
    ? 'This notes subject is invalid. Return to the notes library and choose a subject.'
    : query.error
      ? getContentErrorMessage(query.error, 'Could not load notes from Cloudflare R2.')
      : null;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.heading}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back to notes"
            onPress={() => router.back()}
            hitSlop={10}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.headingCopy}>
            <Text accessibilityRole="header" style={styles.title}>
              {query.currentData?.title ?? subject ?? 'Subject'} Notes
            </Text>
            <Text style={styles.subtitle}>Choose a chapter PDF to read.</Text>
          </View>
        </View>

        {query.isLoading ? (
          <ShimmerCardList count={6} style={styles.skeletonList} accessibilityLabel="Loading notes" />
        ) : error && !query.currentData ? (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.retry}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={visibleFiles}
            keyExtractor={(item) => item.key}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshing={query.isFetching && !query.isLoading}
            onRefresh={() => void query.refetch()}
            renderItem={({ item }) => (
              <Card
                title={item.title}
                subtitle={`PDF · ${formatFileSize(item.size)}`}
                layout="horizontal"
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/formulas/6',
                    params: { subject, path: item.key, title: item.title },
                  })
                }
                icon={<Ionicons name="document-text-outline" size={27} color={colors.primary} />}
              />
            )}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Ionicons name="document-outline" size={32} color={colors.textSecondary} />
                <Text style={styles.stateText}>
                  {error ?? 'No chapter PDFs are available for this subject yet.'}
                </Text>
              </View>
            }
          />
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.lg },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.sm },
  headingCopy: { flex: 1, gap: spacing.xs },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  title: { fontSize: 21, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textSecondary },
  list: { gap: spacing.md, paddingBottom: spacing.xl },
  skeletonList: { flex: 1 },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  stateText: { color: colors.textSecondary, textAlign: 'center', lineHeight: 21 },
  error: { color: colors.error, textAlign: 'center' },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 20, backgroundColor: colors.primary },
  retryText: { color: colors.white, fontWeight: '600' },
  empty: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xl },
});
