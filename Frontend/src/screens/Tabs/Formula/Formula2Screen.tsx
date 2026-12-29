import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Card } from '../../../components/Card';
import { ShimmerCardList } from '../../../components/Skeleton';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import {
  getContentErrorMessage,
  useGetFormulaCatalogQuery,
} from '../../../redux/api/contentApi';
import { colors, spacing } from '../../../theme';

export function Formula2Screen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    subject?: string;
    chapter?: string;
  }>();
  const subject = Array.isArray(params.subject)
    ? params.subject[0]
    : params.subject;
  const chapter = Array.isArray(params.chapter)
    ? params.chapter[0]
    : params.chapter;
  const {
    currentData: catalog,
    isLoading: loading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetFormulaCatalogQuery(undefined, { skip: !subject || !chapter });
  const chapterData = catalog?.subjects
    .find((item) => item.subject === subject)?.chapters
    .find((item) => item.chapter === chapter);
  const error = !subject || !chapter
    ? 'Chapter is missing. Go back and choose a chapter.'
    : !catalog && queryError
      ? getContentErrorMessage(queryError, 'Could not load formula topics.')
      : catalog && !chapterData
        ? 'This chapter is not listed in the formula catalog.'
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
            <Text style={styles.title}>
              {chapterData?.chapter_title ?? 'Formula Topics'}
            </Text>
            <Text style={styles.subtitle}>Choose a topic</Text>
          </View>
        </View>

        {loading ? (
          <ShimmerCardList count={5} style={styles.skeletonList} accessibilityLabel="Loading formula topics" />
        ) : error ? (
          <View style={styles.state}>
            <Text style={styles.error}>{error}</Text>
            {subject && chapter && (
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
            data={chapterData?.topics ?? []}
            keyExtractor={(topic) => topic.topic}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshing={isFetching && !loading}
            onRefresh={() => void refetch()}
            renderItem={({ item: topic }) => (
              <Card
                title={topic.topic_title}
                subtitle={`${topic.total_images} formula cards · View topic`}
                layout="horizontal"
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/formulas/3',
                    params: {
                      path: topic.data_file,
                      title: topic.topic_title,
                    },
                  })
                }
                icon={
                  <Ionicons
                    name="sparkles-outline"
                    size={30}
                    color={colors.primary}
                  />
                }
              />
            )}
            ListEmptyComponent={
              <Text style={styles.empty}>No formula topics are available.</Text>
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
    fontSize: 20,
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
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  skeletonList: { flex: 1 },
  error: {
    color: colors.error,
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
  empty: {
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
