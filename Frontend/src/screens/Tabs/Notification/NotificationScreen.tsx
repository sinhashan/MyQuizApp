import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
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
  useGetCbseIndexQuery,
} from '../../../redux/api/contentApi';
import { colors, spacing, typography } from '../../../theme';

const subjectIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  Physics: 'flash-outline',
  Chemistry: 'flask-outline',
  Mathematics: 'calculator-outline',
  Biology: 'leaf-outline',
};

export function NotificationScreen() {
  const router = useRouter();
  const {
    currentData: index,
    isLoading: loading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetCbseIndexQuery();
  const error = !index && queryError
    ? getContentErrorMessage(queryError, 'Could not load CBSE subjects.')
    : null;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.heading}>
          <Text style={styles.title}>CBSE Previous Year Questions</Text>
          <Text style={styles.subtitle}>Board questions from multiple years, organized by subject and chapter.</Text>
        </View>

        {loading ? (
          <ShimmerCardList count={4} style={styles.skeletonList} accessibilityLabel="Loading CBSE subjects" />
        ) : error ? (
          <View style={styles.state}>
            <Text style={styles.error}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void refetch()}
              style={styles.retry}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {index ? (
              <View style={styles.catalogSummary}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue}>{index.totals?.subjects ?? index.subjects.length}</Text>
                  <Text style={styles.summaryLabel}>subjects</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue}>{index.totals?.chapters?.toLocaleString() ?? '—'}</Text>
                  <Text style={styles.summaryLabel}>chapters</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue}>{index.totals?.questions?.toLocaleString() ?? '—'}</Text>
                  <Text style={styles.summaryLabel}>questions</Text>
                </View>
              </View>
            ) : null}
            <FlatList
              data={index?.subjects ?? []}
              keyExtractor={(subject) => subject.id}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              refreshing={isFetching && !loading}
              onRefresh={() => void refetch()}
              renderItem={({ item: subject }) => {
                const questionCount = subject.summary.questionsCount ??
                  subject.chapters.reduce((total, chapter) => total + chapter.questionsCount, 0);
                return (
                  <Card
                    title={subject.title}
                    subtitle={`${subject.summary.years ?? 'Previous papers'} · ${subject.chapters.length} chapters · ${questionCount.toLocaleString()} questions`}
                    layout="horizontal"
                    onPress={() =>
                      router.push({
                        pathname: '/(tabs)/home/10',
                        params: {
                          folder: subject.localFolder,
                          title: subject.title,
                        },
                      })
                    }
                    icon={
                      <Ionicons
                        name={subjectIcons[subject.title] ?? 'book-outline'}
                        size={30}
                        color={colors.primary}
                      />
                    }
                  />
                );
              }}
              ListEmptyComponent={<Text style={styles.stateText}>No subjects are available.</Text>}
            />
          </>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: spacing.lg,
  },
  heading: {
    gap: spacing.xs,
  },
  title: {
    ...typography.h3,
    color: colors.text,
  },
  subtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
  catalogSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  summaryItem: { alignItems: 'center', gap: 2 },
  summaryValue: { fontSize: 17, fontWeight: '700', color: colors.primary },
  summaryLabel: { fontSize: 11, color: colors.textSecondary },
  summaryDivider: { width: 1, height: 30, backgroundColor: colors.border },
  list: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  skeletonList: { flex: 1 },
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
