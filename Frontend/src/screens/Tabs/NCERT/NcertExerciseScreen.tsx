import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useLocalSearchParams } from 'expo-router';
import RenderHTML from 'react-native-render-html';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { ScreenHeader } from '../../../components/ScreenHeader';
import { ChallengeQuestionAction } from '../../../features/social/ChallengeQuestionAction';
import type { QuestionChallengeSource } from '../../../features/social/types';
import { getContentErrorMessage, useGetNcertExerciseQuestionQuery } from '../../../redux/api/contentApi';
import type { NcertExerciseQuestionPage, NcertExerciseSubjectId } from '../../../types/exam.types';
import { colors, spacing, theme } from '../../../theme';

const subjects: NcertExerciseSubjectId[] = ['CHEMISTRY', 'PHYSICS', 'MATHEMATICS', 'BIOLOGY'];

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? '';
}

export function NcertExerciseScreen() {
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{
    subject?: string;
    classLevel?: string;
    file?: string;
    title?: string;
  }>();
  const subjectValue = param(params.subject);
  const subject = subjects.find((item) => item === subjectValue);
  const classLevelValue = param(params.classLevel);
  const classLevel = classLevelValue === '11' || classLevelValue === '12' ? classLevelValue : null;
  const file = param(params.file);
  const title = param(params.title);
  const [page, setPage] = useState(1);
  const [explanationVisible, setExplanationVisible] = useState(false);
  const query = useGetNcertExerciseQuestionQuery(
    subject && classLevel && file ? { subject, classLevel, file, page } : skipToken,
  );
  const sourceKey = `${subject ?? ''}:${classLevel ?? ''}:${file}`;
  const [retainedQuestion, setRetainedQuestion] = useState<{
    sourceKey: string;
    data: NcertExerciseQuestionPage;
  } | null>(null);
  useEffect(() => {
    if (query.currentData) setRetainedQuestion({ sourceKey, data: query.currentData });
  }, [query.currentData, sourceKey]);
  const current = query.currentData ??
    (retainedQuestion?.sourceKey === sourceKey ? retainedQuestion.data : undefined);
  const error = query.error
    ? getContentErrorMessage(query.error, 'Could not load this exercise.')
    : null;
  const challengeSource: QuestionChallengeSource | null = subject && classLevel && file && current
    ? {
      kind: 'ncert-exercise',
      subject,
      classLevel,
      file,
      questionIndex: current.page - 1,
    }
    : null;

  useEffect(() => {
    setExplanationVisible(false);
  }, [current?.page]);

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader
          eyebrow={`CLASS ${classLevel ?? ''} · EXERCISES`}
          title={title || 'NCERT Exercise'}
        />

        {!current && (query.isLoading || query.isFetching) ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading question {page}…</Text>
          </View>
        ) : current ? (
          <>
            <View style={styles.progress}>
              <Text style={styles.progressLabel}>EXERCISES</Text>
              <Text style={styles.progressCount}>{current.page} / {current.total}</Text>
            </View>
            {!query.currentData && query.isFetching ? (
              <View accessibilityLiveRegion="polite" style={styles.loadingNotice}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.stateText}>Loading question {page}…</Text>
              </View>
            ) : null}
            {!query.currentData && query.error ? (
              <View style={styles.errorNotice}>
                <Text accessibilityRole="alert" style={styles.error}>
                  Could not load the next question. The current question is still available.
                </Text>
                <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
                  <Text style={styles.inlineRetry}>Retry</Text>
                </Pressable>
              </View>
            ) : null}
            <ScrollView
              style={styles.questionScroll}
              contentContainerStyle={styles.questionContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.questionCard}>
                <Text style={styles.questionHeading}>Question {current.question.number}</Text>
                <RenderHTML
                  contentWidth={Math.max(260, width - spacing.lg * 4)}
                  source={{ html: current.question.question_html }}
                  baseStyle={styles.htmlText}
                  tagsStyles={{
                    p: { marginTop: 0, marginBottom: 12, lineHeight: 25 },
                    table: { width: '100%' },
                    td: { padding: 6 },
                    th: { padding: 6 },
                  }}
                />
              </View>
              {challengeSource ? <ChallengeQuestionAction source={challengeSource} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: explanationVisible }}
                onPress={() => setExplanationVisible((visible) => !visible)}
                style={({ pressed }) => [styles.explanationButton, pressed && styles.pressed]}
              >
                <Ionicons
                  name={explanationVisible ? 'eye-off-outline' : 'bulb-outline'}
                  size={19}
                  color={colors.primary}
                />
                <Text style={styles.explanationLabel}>Explanation</Text>
                <Ionicons
                  name={explanationVisible ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.primary}
                />
              </Pressable>
              {explanationVisible ? (
                <View style={styles.explanationCard}>
                  <Text style={styles.explanationHeading}>Solution</Text>
                  <RenderHTML
                    contentWidth={Math.max(260, width - spacing.lg * 4)}
                    source={{ html: current.question.solution_html }}
                    baseStyle={styles.htmlText}
                    tagsStyles={{
                      p: { marginTop: 0, marginBottom: 12, lineHeight: 25 },
                      table: { width: '100%' },
                      td: { padding: 6 },
                      th: { padding: 6 },
                    }}
                  />
                </View>
              ) : null}
            </ScrollView>
            <View style={styles.footer}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: current.page <= 1 || query.isFetching }}
                disabled={current.page <= 1 || query.isFetching}
                onPress={() => setPage(Math.max(1, current.page - 1))}
                style={({ pressed }) => [styles.pageButton, (current.page <= 1 || query.isFetching) && styles.disabled, pressed && styles.pressed]}
              >
                <Ionicons name="arrow-back" size={17} color={colors.primary} />
                <Text style={styles.pageButtonLabel}>Previous</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !current.hasMore || query.isFetching }}
                disabled={!current.hasMore || query.isFetching}
                onPress={() => setPage(current.page + 1)}
                style={({ pressed }) => [styles.pageButton, styles.nextButton, (!current.hasMore || query.isFetching) && styles.disabled, pressed && styles.pressed]}
              >
                <Text style={styles.nextLabel}>Next</Text>
                <Ionicons name="arrow-forward" size={17} color={colors.white} />
              </Pressable>
            </View>
          </>
        ) : (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.error}>
              {error ?? 'This exercise link is incomplete or no questions are available.'}
            </Text>
            {subject && classLevel && file ? (
              <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.retry}>
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.md },
  progress: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.sm, borderRadius: 12, backgroundColor: colors.primaryTint },
  progressLabel: { color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  progressCount: { color: colors.text, fontSize: 12, fontWeight: '700' },
  loadingNotice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  errorNotice: { alignItems: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: 10, backgroundColor: colors.errorSoft },
  inlineRetry: { color: colors.primary, fontWeight: '700' },
  questionScroll: { flex: 1 },
  questionContent: { gap: spacing.md, paddingBottom: spacing.sm },
  questionCard: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: theme.radius.lg, backgroundColor: colors.surface },
  questionHeading: { color: colors.text, fontSize: 17, fontWeight: '800' },
  htmlText: { color: colors.text, fontSize: 16, lineHeight: 25 },
  explanationButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.primary, borderRadius: 14, backgroundColor: colors.primaryTint },
  explanationLabel: { flex: 1, color: colors.primary, fontSize: 14, fontWeight: '800' },
  explanationCard: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: theme.radius.lg, backgroundColor: colors.surface },
  explanationHeading: { color: colors.text, fontSize: 16, fontWeight: '800' },
  footer: { flexDirection: 'row', gap: spacing.sm },
  pageButton: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.surface },
  pageButtonLabel: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  nextButton: { borderColor: colors.primary, backgroundColor: colors.primary },
  nextLabel: { color: colors.white, fontSize: 13, fontWeight: '700' },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  stateText: { color: colors.textSecondary, fontSize: 13 },
  error: { color: colors.error, textAlign: 'center', lineHeight: 21 },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 14, backgroundColor: colors.primary },
  retryLabel: { color: colors.white, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.76 },
});
