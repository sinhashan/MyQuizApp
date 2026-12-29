import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { PdfDocument } from '../../components/PdfDocument';
import { CustomButton } from '../../components/Button';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import {
  getContentErrorMessage, useGetStudyChapterPdfQuery, useGetStudyChapterQuery,
  useGetStudyProgressQuery,
} from '../../redux/api/contentApi';
import { useAppSelector } from '../../redux/hooks';
import { colors, spacing } from '../../theme';
import type { StudySubjectId } from './types';
import { collectStudyQuestions, questionProgress } from './model';
import { useStudyProgress } from './useStudyProgress';

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? '';
}

const subjectNames: Record<StudySubjectId, string> = {
  PHYSICS: 'PHYSICS',
  CHEMISTRY: 'CHEMISTRY',
  MATHEMATICS: 'MATHEMATICS',
  BIOLOGY: 'BIOLOGY',
};

export function StudyChapterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    exam?: string; book?: string; bookTitle?: string; chapter?: string;
    chapterTitle?: string; subject?: string;
  }>();
  const exam = param(params.exam);
  const bookId = param(params.book);
  const bookTitle = param(params.bookTitle);
  const chapterId = param(params.chapter);
  const chapterTitle = param(params.chapterTitle);
  const subject = param(params.subject) as StudySubjectId;
  const validSubject = subjectNames[subject] ? subject : null;
  const request = exam && bookId && chapterId ? { exam, book: bookId, chapter: chapterId } : skipToken;
  const contentQuery = useGetStudyChapterQuery(request);
  const pdfQuery = useGetStudyChapterPdfQuery(request);
  const userId = useAppSelector((state) => state.auth.user?.id);
  const cloudProgressQuery = useGetStudyProgressQuery({ userId: userId ?? '' }, { skip: !userId });
  const questions = contentQuery.currentData
    ? collectStudyQuestions(contentQuery.currentData.sections)
    : [];
  const progress = useStudyProgress(userId, {
    examId: exam,
    bookId,
    bookTitle,
    subject: validSubject ?? 'PHYSICS',
    chapterId,
    chapterTitle,
  }, questions.length);
  const summary = questionProgress(questions, progress.states);
  const cloudProgress = cloudProgressQuery.currentData?.find((entry) =>
    entry.examId === exam && entry.bookId === bookId && entry.chapterId === chapterId);
  const totalQuestions = questions.length || cloudProgress?.totalQuestions || 0;
  const solvedQuestions = Math.max(summary.solved,
    Math.min(totalQuestions, cloudProgress?.completedQuestions ?? 0));
  const chapterComplete = totalQuestions > 0 && solvedQuestions >= totalQuestions;
  const error = contentQuery.error
    ? getContentErrorMessage(contentQuery.error, 'Could not load chapter content.')
    : pdfQuery.error
      ? getContentErrorMessage(pdfQuery.error, 'Could not prepare the chapter PDF.')
      : null;
  const testParams = {
    exam, book: bookId, bookTitle, chapter: chapterId, chapterTitle, subject: validSubject ?? 'PHYSICS',
  };

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader
          eyebrow={`${validSubject ?? 'STUDY'} · NOTES`}
          title={chapterTitle || 'Chapter'}
          subtitle={pdfQuery.currentData?.filename ?? 'Loading chapter PDF…'}
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/study');
          }}
        />

        <View style={styles.pdfPanel}>
          {pdfQuery.isLoading ? (
            <View style={styles.pdfState}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.stateText}>Loading notes…</Text></View>
          ) : pdfQuery.currentData ? (
            <PdfDocument
              uri={pdfQuery.currentData.url}
              title={pdfQuery.currentData.title}
              horizontal
              showPageControls
              onRetry={() => void pdfQuery.refetch()}
            />
          ) : (
            <View style={styles.pdfState}>
              <Text accessibilityRole="alert" style={styles.error}>{error ?? 'Chapter PDF is unavailable.'}</Text>
              <CustomButton title="Try again" onPress={() => void pdfQuery.refetch()} />
            </View>
          )}
        </View>

        {contentQuery.isLoading ? (
          <View style={styles.inlineState}><ActivityIndicator color={colors.primary} /><Text style={styles.stateText}>Loading exercises…</Text></View>
        ) : contentQuery.error ? (
          <Text accessibilityRole="alert" style={styles.error}>{getContentErrorMessage(contentQuery.error, 'Could not load exercises.')}</Text>
        ) : contentQuery.currentData ? (
          <View style={styles.footer}>
            <Text style={styles.progressLabel}>
              {totalQuestions ? `${solvedQuestions} of ${totalQuestions} questions solved` : 'No exercise questions in this chapter yet'}
            </Text>
            {progress.storageError ? <Text accessibilityRole="alert" style={styles.error}>{progress.storageError}</Text> : null}
            {cloudProgressQuery.error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {getContentErrorMessage(cloudProgressQuery.error, 'Could not load cloud study progress.')}
              </Text>
            ) : null}
            <View style={styles.links}>
              <Pressable
                accessibilityRole="button"
                disabled={!validSubject}
                onPress={() => validSubject && router.push({
                  pathname: '/(tabs)/formulas/5',
                  params: { subject: validSubject, chapter: chapterTitle },
                })}
                style={styles.linkButton}
              >
                <Ionicons name="document-text-outline" size={18} color={colors.primary} />
                <Text style={styles.linkLabel}>Notes</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({
                  pathname: '/(tabs)/formulas/1',
                  params: { subject: validSubject ?? '', chapter: chapterTitle },
                })}
                style={styles.linkButton}
              >
                <Ionicons name="flash-outline" size={18} color={colors.primary} />
                <Text style={styles.linkLabel}>Formulas</Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/(tabs)/study/test', params: testParams })}
              style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
            >
              <Text style={styles.startLabel}>{chapterComplete ? 'Review practice' : 'Start practice'}</Text>
              <Ionicons name="arrow-forward" size={19} color={colors.white} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.inlineState}><Text style={styles.error}>{error ?? 'Select a chapter from the study path to continue.'}</Text></View>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.sm },
  pdfPanel: { flex: 1, minHeight: 230, overflow: 'hidden', borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  pdfState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
  inlineState: { minHeight: 44, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm },
  stateText: { color: colors.textSecondary, fontSize: 13 },
  error: { color: colors.error, textAlign: 'center', fontSize: 12, lineHeight: 18 },
  footer: { gap: spacing.xs, paddingTop: spacing.xs },
  progressLabel: { color: colors.primary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  links: { flexDirection: 'row', gap: spacing.sm },
  linkButton: { flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  linkLabel: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  startButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 15, backgroundColor: colors.primary },
  startLabel: { color: colors.white, fontWeight: '800' },
  pressed: { opacity: 0.76 },
});
