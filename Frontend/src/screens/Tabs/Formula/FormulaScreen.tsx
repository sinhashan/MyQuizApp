import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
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
import { colors, spacing, typography } from '../../../theme';

const subjectIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  physics: 'flash-outline',
  chemistry: 'flask-outline',
  mathematics: 'calculator-outline',
};

export function FormulaScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ subject?: string; chapter?: string }>();
  const initialSubject = Array.isArray(params.subject) ? params.subject[0] : params.subject;
  const chapterTitle = Array.isArray(params.chapter) ? params.chapter[0] : params.chapter;
  const [selectedSubject, setSelectedSubject] = useState(initialSubject ?? '');
  useEffect(() => {
    if (initialSubject) setSelectedSubject(initialSubject);
  }, [initialSubject]);
  const {
    currentData: catalog,
    isLoading: loading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetFormulaCatalogQuery();
  const error = !catalog && queryError
    ? getContentErrorMessage(queryError, 'Could not load formulas.')
    : null;

  const subjects = catalog?.subjects ?? [];
  const activeSubject = subjects.find((subject) =>
    subject.subject.toUpperCase() === selectedSubject.toUpperCase())?.subject ??
    subjects[0]?.subject ?? '';
  const chapters =
    subjects.find((subject) => subject.subject === activeSubject)?.chapters ??
    [];
  const normalizedChapterTitle = chapterTitle?.toLowerCase().replace(/[^a-z0-9]/g, '');
  const matchingChapter = normalizedChapterTitle
    ? chapters.find((chapter) =>
      [chapter.chapter, chapter.chapter_title]
        .some((value) => {
          const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '');
          return normalized === normalizedChapterTitle ||
            normalized.includes(normalizedChapterTitle) ||
            normalizedChapterTitle.includes(normalized);
        }))
    : undefined;
  const visibleChapters = matchingChapter ? [matchingChapter] : chapters;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.heading}>
          <Text style={styles.title}>Formula Cards</Text>
          <Text style={styles.subtitle}>Quick revision by subject</Text>
        </View>

        {loading ? (
          <ShimmerCardList count={5} style={styles.skeletonList} accessibilityLabel="Loading formula chapters" />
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
            <ScrollView
              horizontal
              style={styles.filterBar}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
            >
              {subjects.map((subject) => (
                <Pressable
                  key={subject.subject}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: activeSubject === subject.subject,
                  }}
                  onPress={() => setSelectedSubject(subject.subject)}
                  style={[
                    styles.filter,
                    activeSubject === subject.subject &&
                      styles.selectedFilter,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterLabel,
                      activeSubject === subject.subject &&
                        styles.selectedFilterLabel,
                    ]}
                  >
                    {subject.subject_name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <FlatList
              key={activeSubject}
              data={visibleChapters}
              keyExtractor={(chapter) => chapter.chapter}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              refreshing={isFetching && !loading}
              onRefresh={() => void refetch()}
              renderItem={({ item: chapter }) => (
                <Card
                  title={chapter.chapter_title}
                  subtitle={`${chapter.topics.length} topics · Explore formulas`}
                  layout="horizontal"
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/formulas/2',
                      params: {
                        subject: activeSubject,
                        chapter: chapter.chapter,
                      },
                    })
                  }
                  icon={
                    <Ionicons
                      name={subjectIcons[activeSubject.toLowerCase()] ?? 'book-outline'}
                      size={30}
                      color={colors.primary}
                    />
                  }
                />
              )}
              ListEmptyComponent={
                <Text style={styles.empty}>No chapters are available for this subject.</Text>
              }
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
  filters: {
    gap: spacing.sm,
  },
  filterBar: {
    flexGrow: 0,
    maxHeight: 48,
  },
  filter: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selectedFilter: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primary,
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  selectedFilterLabel: {
    color: colors.primary,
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
