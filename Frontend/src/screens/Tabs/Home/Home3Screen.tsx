import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { CustomButton } from '../../../components/Button';
import { ShimmerCard, SkeletonBlock } from '../../../components/Skeleton';
import { ScreenHeader } from '../../../components/ScreenHeader';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import {
  getContentErrorMessage,
  useGetExamIndexQuery,
  useGetExamCatalogQuery,
} from '../../../redux/api/contentApi';
import { colors, spacing } from '../../../theme';
import {
  isExamId,
  isExamIndexMode,
  type ChapterIndex,
  type ExamIndexMode,
  type ExamIndexResponse,
  type ExamSubject,
  type YearIndex,
} from '../../../types/exam.types';

function isChapterIndex(index: ExamIndexResponse['index']): index is ChapterIndex {
  return 'subjects' in index;
}

function isYearIndex(index: ExamIndexResponse['index']): index is YearIndex {
  return 'exams' in index;
}

const subjectOrder = ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS', 'BIOLOGY'];

const chapterIconFallbacks: (keyof typeof Ionicons.glyphMap)[] = [
  'speedometer-outline',
  'compass-outline',
  'car-sport-outline',
  'bicycle-outline',
  'magnet-outline',
  'radio-outline',
  'aperture-outline',
  'pulse-outline',
  'navigate-outline',
  'infinite-outline',
  'planet-outline',
  'telescope-outline',
  'water-outline',
  'sunny-outline',
  'moon-outline',
  'layers-outline',
  'hourglass-outline',
  'bar-chart-outline',
  'trending-up-outline',
  'git-branch-outline',
  'analytics-outline',
  'color-wand-outline',
  'thermometer-outline',
  'rainy-outline',
  'snow-outline',
  'cloud-outline',
  'bug-outline',
  'body-outline',
  'heart-outline',
  'eye-outline',
  'finger-print-outline',
  'flower-outline',
  'nutrition-outline',
  'globe-outline',
  'sparkles-outline',
  'triangle-outline',
  'cube-outline',
  'shapes-outline',
  'dice-outline',
  'hardware-chip-outline',
  'battery-full-outline',
];

const chapterPalettes = [
  { color: colors.infoDark, tint: colors.infoTint },
  { color: colors.marked, tint: colors.markedTint },
  { color: colors.warningDark, tint: colors.warningSoft },
  { color: colors.successDark, tint: colors.successSoft },
  { color: colors.error, tint: colors.errorSoft },
  { color: colors.primary, tint: colors.primaryTint },
];

function normalizeSubject(subject: string) {
  const normalized = subject.trim().replace(/[\s-]+/g, '_').toUpperCase();
  return normalized === 'MATHS' ? 'MATHEMATICS' : normalized;
}

function formatSubject(subject: string) {
  return subject
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function chapterIconFor(chapter: string, subject: string): keyof typeof Ionicons.glyphMap | undefined {
  const name = chapter.toLowerCase();
  const isPhysics = normalizeSubject(subject) === 'PHYSICS';
  const isChemistry = normalizeSubject(subject) === 'CHEMISTRY';
  const isMathematics = normalizeSubject(subject) === 'MATHEMATICS';
  const isBiology = normalizeSubject(subject) === 'BIOLOGY';

  if (isPhysics) {
    if (/unit|measurement|dimension/.test(name)) return 'speedometer-outline';
    if (/vector/.test(name)) return 'compass-outline';
    if (/motion|kinematic/.test(name)) return 'car-sport-outline';
    if (/force|law of motion/.test(name)) return 'bicycle-outline';
    if (/circular/.test(name)) return 'aperture-outline';
    if (/work|energy|power/.test(name)) return 'flash-outline';
    if (/gravitation|planet/.test(name)) return 'planet-outline';
    if (/fluid|matter|wave/.test(name)) return 'water-outline';
    if (/heat|thermal|thermodynamic/.test(name)) return 'thermometer-outline';
    if (/sound|oscillat/.test(name)) return 'radio-outline';
    if (/electric|current/.test(name)) return 'pulse-outline';
    if (/magnet/.test(name)) return 'magnet-outline';
    if (/optic|light/.test(name)) return 'eye-outline';
    if (/modern|atom|nuclear/.test(name)) return 'aperture-outline';
  }

  if (isChemistry) {
    if (/basic concept|mole|stoichiometr/.test(name)) return 'calculator-outline';
    if (/atomic|atom/.test(name)) return 'aperture-outline';
    if (/periodic|classification/.test(name)) return 'grid-outline';
    if (/bond|molecular/.test(name)) return 'git-branch-outline';
    if (/state of matter|gas|solid|liquid/.test(name)) return 'cube-outline';
    if (/thermodynamic|thermal/.test(name)) return 'thermometer-outline';
    if (/equilibrium/.test(name)) return 'git-branch-outline';
    if (/solution|solubility/.test(name)) return 'water-outline';
    if (/redox|electrochem/.test(name)) return 'flash-outline';
    if (/organic|hydrocarbon/.test(name)) return 'leaf-outline';
    if (/biomolecule|polymer/.test(name)) return 'nutrition-outline';
    if (/kinetic|rate/.test(name)) return 'speedometer-outline';
  }

  if (isMathematics) {
    if (/set|relation/.test(name)) return 'shapes-outline';
    if (/logarithm/.test(name)) return 'trending-up-outline';
    if (/complex number/.test(name)) return 'aperture-outline';
    if (/quadratic|equation/.test(name)) return 'analytics-outline';
    if (/sequence|series/.test(name)) return 'bar-chart-outline';
    if (/permutation|combination/.test(name)) return 'grid-outline';
    if (/probability/.test(name)) return 'dice-outline';
    if (/vector|three.?dimension/.test(name)) return 'navigate-outline';
    if (/matrix|determinant/.test(name)) return 'layers-outline';
    if (/calculus|integral|derivative/.test(name)) return 'trending-up-outline';
    if (/geometry|coordinate/.test(name)) return 'triangle-outline';
    if (/function/.test(name)) return 'git-branch-outline';
  }

  if (isBiology) {
    if (/cell|structure/.test(name)) return 'aperture-outline';
    if (/diversity|organism|plant|ecology/.test(name)) return 'leaf-outline';
    if (/human|body|physiology/.test(name)) return 'body-outline';
    if (/genetic|inheritance|evolution/.test(name)) return 'git-branch-outline';
    if (/reproduction|flower/.test(name)) return 'flower-outline';
    if (/health|disease|immunity/.test(name)) return 'heart-outline';
    if (/animal|kingdom/.test(name)) return 'bug-outline';
    if (/environment|ecosystem/.test(name)) return 'globe-outline';
    if (/biomolecule|nutrition/.test(name)) return 'nutrition-outline';
  }

  return undefined;
}

export function Home3Screen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ exam?: string; mode?: string }>();
  const examParam = Array.isArray(params.exam) ? params.exam[0] : params.exam;
  const modeParam = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const examId = isExamId(examParam) ? examParam : undefined;
  const initialMode = isExamIndexMode(modeParam) ? modeParam : 'year-wise';
  const [mode, setMode] = useState<ExamIndexMode>(initialMode);
  const { data: catalog } = useGetExamCatalogQuery();
  const examTitle = catalog?.find((entry) => entry.id === examId)?.title ?? examId ?? 'Exam';
  const [selectedSubject, setSelectedSubject] = useState<ExamSubject>('');
  useEffect(() => {
    setMode(isExamIndexMode(modeParam) ? modeParam : 'year-wise');
    setSelectedSubject('');
  }, [examId, modeParam]);
  const {
    currentData: response,
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetExamIndexQuery(examId && mode ? { examId, mode } : skipToken);
  const loading = !response && (isLoading || isFetching);
  const error = !examId || !mode
    ? 'Exam or question type is missing. Go back and try again.'
    : !response && queryError
      ? getContentErrorMessage(queryError, 'Could not load the exam list.')
      : null;

  const index = response?.index;
  const subjects = useMemo(() =>
    mode === 'chapter-wise' && index && isChapterIndex(index)
      ? Object.keys(index.subjects).sort((left, right) => {
          const leftOrder = subjectOrder.indexOf(normalizeSubject(left));
          const rightOrder = subjectOrder.indexOf(normalizeSubject(right));
          return (leftOrder < 0 ? subjectOrder.length : leftOrder) -
            (rightOrder < 0 ? subjectOrder.length : rightOrder) || left.localeCompare(right);
        })
      : [], [index, mode]);
  const activeSubject = subjects.includes(selectedSubject)
    ? selectedSubject
    : subjects.find((subject) => normalizeSubject(subject) === 'PHYSICS') ?? subjects[0] ?? '';
  const chapters =
    mode === 'chapter-wise' && index && isChapterIndex(index)
      ? index.subjects[activeSubject] ?? []
      : [];
  const exams =
    mode === 'year-wise' && index && isYearIndex(index) ? index.exams : [];
  const items = useMemo(() => {
    const usedIcons = new Set<keyof typeof Ionicons.glyphMap>();
    if (mode === 'year-wise') {
      return exams.map((item) => ({
        path: item.file,
        title: item.exam,
        count: item.count,
        icon: 'calendar-outline' as keyof typeof Ionicons.glyphMap,
        color: colors.primary,
        tint: colors.primaryTint,
      }));
    }

    return chapters.map((item, index) => {
      const requestedIcon = chapterIconFor(item.chapter, activeSubject);
      const icon = requestedIcon && !usedIcons.has(requestedIcon)
        ? requestedIcon
        : chapterIconFallbacks.find((candidate) => !usedIcons.has(candidate)) ?? 'book-outline';
      usedIcons.add(icon);
      const palette = chapterPalettes[index % chapterPalettes.length];
      return {
        path: item.file,
        title: item.chapter,
        count: item.count,
        icon,
        color: palette.color,
        tint: palette.tint,
      };
    });
  }, [activeSubject, chapters, exams, mode]);
  const openQuiz = (item: (typeof items)[number], quizMode: 'practice' | 'test') => {
    router.push({
      pathname: '/(tabs)/home/5',
      params: {
        exam: examId,
        mode,
        path: item.path,
        title: item.title,
        quizMode,
      },
    });
  };

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader title={examTitle} subtitle="Practice previous year questions" />

        <View accessibilityRole="tablist" style={styles.modeTabs}>
          {([
            {
              value: 'year-wise',
              label: 'Year Wise',
              icon: 'calendar-outline',
              color: colors.infoDark,
              tint: '#EFF6FF',
              selectedTint: '#DBEAFE',
            },
            {
              value: 'chapter-wise',
              label: 'Chapter Wise',
              icon: 'albums-outline',
              color: colors.marked,
              tint: '#F5F3FF',
              selectedTint: '#EDE9FE',
            },
          ] as const).map((tab) => {
            const selected = mode === tab.value;
            return (
              <Pressable
                key={tab.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setMode(tab.value)}
                style={({ pressed }) => [{
                  ...styles.modeTab,
                  backgroundColor: selected ? tab.selectedTint : tab.tint,
                }, pressed && styles.pressed]}
              >
                <Ionicons name={tab.icon} size={17} color={tab.color} />
                <Text style={[styles.modeTabLabel, { color: tab.color }]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {mode === 'chapter-wise' && subjects.length > 0 && (
          <View style={styles.subjectSection}>
            <Text style={styles.subjectHeading}>Choose a subject</Text>
            <View style={styles.subjectTabs}>
              {subjects.map((subject) => {
                const selected = activeSubject === subject;
                return (
                  <Pressable
                    key={subject}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setSelectedSubject(subject)}
                    style={({ pressed }) => [
                      styles.subjectTab,
                      selected && styles.subjectTabSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.subjectTabLabel, selected && styles.subjectTabLabelSelected]}>
                      {formatSubject(subject)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {loading ? (
          <View accessibilityLabel="Loading question sets" style={styles.skeletonList}>
            {Array.from({ length: 5 }, (_, index) => (
              <ShimmerCard key={`paper-skeleton-${index}`} style={styles.paperCard}>
                <View style={styles.paperHeader}>
                  <SkeletonBlock style={styles.paperIcon} />
                  <View style={styles.paperInfo}>
                    <SkeletonBlock style={styles.skeletonPaperTitle} />
                    <SkeletonBlock style={styles.skeletonPaperCount} />
                  </View>
                </View>
                <View style={styles.paperActions}>
                  <SkeletonBlock style={styles.skeletonPaperButton} />
                  <SkeletonBlock style={styles.skeletonPaperButton} />
                </View>
              </ShimmerCard>
            ))}
          </View>
        ) : error ? (
          <View style={styles.message}>
            <Text style={styles.error}>{error}</Text>
            {examId && mode && (
                      <CustomButton title="Try again" onPress={() => void refetch()} />
            )}
          </View>
        ) : (
          <FlatList
            key={`${examId}:${mode}:${activeSubject}`}
            data={items}
            keyExtractor={(item) => item.path}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshing={isFetching && !loading}
            onRefresh={() => void refetch()}
            renderItem={({ item }) => (
              <View style={styles.paperCard}>
                <View style={styles.paperHeader}>
                  <View style={[styles.paperIcon, { backgroundColor: item.tint }]}>
                    <Ionicons name={item.icon} size={23} color={item.color} />
                  </View>
                  <View style={styles.paperInfo}>
                    <Text numberOfLines={2} style={styles.paperTitle}>{item.title}</Text>
                    <View style={styles.questionMeta}>
                      {mode === 'chapter-wise' ? (
                        <Text style={styles.chapterBadge}>Chapter practice</Text>
                      ) : null}
                      <Text style={styles.paperCount}>{item.count.toLocaleString()} questions</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.paperActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Practice ${item.title}`}
                    onPress={() => openQuiz(item, 'practice')}
                    style={({ pressed }) => [styles.quizButton, styles.practiceButton, pressed && styles.quizButtonPressed]}
                  >
                    <Ionicons name="book-outline" size={17} color={colors.successDark} />
                    <Text style={styles.practiceButtonLabel}>Practice</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Take test for ${item.title}`}
                    onPress={() => openQuiz(item, 'test')}
                    style={({ pressed }) => [styles.quizButton, styles.testButton, pressed && styles.quizButtonPressed]}
                  >
                    <Ionicons name="play-circle-outline" size={18} color={colors.white} />
                    <Text style={styles.testButtonLabel}>Take test</Text>
                  </Pressable>
                </View>
              </View>
            )}
            ListEmptyComponent={
              <Text style={styles.empty}>
                {mode === 'year-wise' ? 'No exam sessions are available.' : 'No chapters are available for this subject.'}
              </Text>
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
    gap: spacing.md,
    paddingTop: spacing.lg,
  },
  modeTabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
  },
  modeTab: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: 14,
  },
  modeTabLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  subjectSection: {
    gap: spacing.xs,
  },
  subjectHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  subjectTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  subjectTab: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  subjectTabSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  subjectTabLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  subjectTabLabelSelected: {
    color: colors.primary,
  },
  pressed: {
    opacity: 0.75,
  },
  list: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  skeletonList: { flex: 1, gap: spacing.md, paddingBottom: spacing.xl },
  paperCard: {
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  paperHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  paperIcon: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
  },
  paperInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  paperTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    color: colors.text,
  },
  questionMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chapterBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.primaryTint,
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  paperCount: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  paperActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  skeletonPaperTitle: { width: '68%', height: 16 },
  skeletonPaperCount: { width: '36%', height: 12, marginTop: spacing.xs },
  skeletonPaperButton: { flex: 1, height: 46, borderRadius: 14 },
  quizButton: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    gap: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  practiceButton: {
    backgroundColor: colors.successSoft,
  },
  practiceButtonLabel: {
    color: colors.successDark,
    fontSize: 14,
    fontWeight: '700',
  },
  testButton: {
    backgroundColor: '#22C55E',
  },
  testButtonLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  quizButtonPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
  message: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  messageText: {
    color: colors.textSecondary,
  },
  error: {
    color: colors.error,
    textAlign: 'center',
  },
  empty: {
    paddingVertical: spacing.lg,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});