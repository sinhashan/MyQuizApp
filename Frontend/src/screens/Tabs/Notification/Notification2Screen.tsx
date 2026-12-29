import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { ShimmerCard, SkeletonBlock } from '../../../components/Skeleton';
import {
  getContentErrorMessage,
  useGetCbseIndexQuery,
} from '../../../redux/api/contentApi';
import { colors, spacing } from '../../../theme';

export function Notification2Screen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ folder?: string; title?: string }>();
  const folder = Array.isArray(params.folder)
    ? params.folder[0]
    : params.folder;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const {
    currentData: index,
    isLoading: loading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetCbseIndexQuery(undefined, { skip: !folder });
  const subject = index?.subjects.find((item) => item.localFolder === folder);
  const chapters = subject?.chapters ?? [];
  const error = !folder
    ? 'Subject is missing. Go back and choose a subject.'
    : !index && queryError
      ? getContentErrorMessage(queryError, 'Could not load CBSE chapters.')
      : index && !subject
        ? 'This subject is not listed in the CBSE catalog.'
        : null;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.back()}
            hitSlop={10}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </Pressable>
          <View style={styles.heading}>
            <Text style={styles.title}>{subject?.title ?? title ?? 'CBSE PYQ'}</Text>
            <Text style={styles.subtitle}>Choose a chapter</Text>
          </View>
        </View>

        {loading ? (
          <View accessibilityLabel="Loading chapters" style={styles.skeletonList}>
            {Array.from({ length: 5 }, (_, index) => (
              <ShimmerCard key={`chapter-skeleton-${index}`} style={styles.chapterCard}>
                <View style={styles.chapterHeader}>
                  <SkeletonBlock style={styles.skeletonChapterIcon} />
                  <View style={styles.chapterInfo}>
                    <SkeletonBlock style={styles.skeletonChapterTitle} />
                    <SkeletonBlock style={styles.skeletonChapterCount} />
                  </View>
                </View>
                <View style={styles.chapterActions}>
                  <SkeletonBlock style={styles.skeletonChapterButton} />
                  <SkeletonBlock style={styles.skeletonChapterButton} />
                </View>
              </ShimmerCard>
            ))}
          </View>
        ) : error ? (
          <View style={styles.state}>
            <Text style={styles.error}>{error}</Text>
            {folder && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void refetch()}
                style={styles.retry}
              >
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <FlatList
            data={chapters}
            keyExtractor={(chapter) => chapter.id}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshing={isFetching && !loading}
            onRefresh={() => void refetch()}
            renderItem={({ item: chapter }) => (
              <View style={styles.chapterCard}>
                <View style={styles.chapterHeader}>
                  <View style={styles.chapterIcon}>
                    <Ionicons name="book-outline" size={26} color={colors.primary} />
                  </View>
                  <View style={styles.chapterInfo}>
                    <Text style={styles.chapterTitle}>{chapter.title}</Text>
                    <Text style={styles.chapterCount}>
                      {chapter.questionsCount.toLocaleString()} questions
                    </Text>
                  </View>
                </View>
                <View style={styles.chapterActions}>
                  {(['practice', 'test'] as const).map((quizMode) => (
                    <Pressable
                      key={quizMode}
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: '/(tabs)/home/5',
                          params: {
                            source: 'cbse',
                            path: `${chapter.localFolder}/${chapter.localFolder.split('/').at(-1)}.json`,
                            title: chapter.title,
                            quizMode,
                          },
                        })
                      }
                      style={[
                        styles.chapterButton,
                        quizMode === 'practice' ? styles.practiceButton : styles.testButton,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chapterButtonText,
                          quizMode === 'practice' ? styles.practiceButtonText : styles.testButtonText,
                        ]}
                      >
                        {quizMode === 'practice' ? 'Practice' : 'Take test'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            ListEmptyComponent={
              <Text style={styles.empty}>No chapters are available.</Text>
            }
          />
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: spacing.lg,
    paddingTop: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  heading: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  skeletonList: { flex: 1, gap: spacing.md, paddingBottom: spacing.xl },
  chapterCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chapterHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  chapterIcon: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.primaryTint,
  },
  chapterInfo: { flex: 1, gap: spacing.xs },
  chapterTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  chapterCount: { fontSize: 12, color: colors.textSecondary },
  chapterActions: { flexDirection: 'row', gap: spacing.sm },
  skeletonChapterIcon: { width: 46, height: 46, borderRadius: 14 },
  skeletonChapterTitle: { width: '76%', height: 15 },
  skeletonChapterCount: { width: '42%', height: 12 },
  skeletonChapterButton: { flex: 1, height: 42, borderRadius: 11 },
  chapterButton: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  practiceButton: { backgroundColor: colors.primaryTint, borderWidth: 1, borderColor: colors.primary },
  testButton: { backgroundColor: colors.primary },
  chapterButtonText: { fontSize: 13, fontWeight: '700' },
  practiceButtonText: { color: colors.primary },
  testButtonText: { color: colors.white },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  stateText: {
    color: colors.textSecondary,
  },
  error: {
    color: colors.error,
    textAlign: 'center',
  },
  empty: {
    color: colors.textSecondary,
    textAlign: 'center',
  },
  retry: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  retryText: {
    fontWeight: '600',
    color: colors.white,
  },
});
