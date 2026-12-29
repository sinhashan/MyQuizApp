import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { PdfDocument } from '../../../components/PdfDocument';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { getContentErrorMessage, useGetNcertExercisePdfQuery } from '../../../redux/api/contentApi';
import type { NcertExerciseSubjectId } from '../../../types/exam.types';
import { colors, spacing } from '../../../theme';

const subjects: NcertExerciseSubjectId[] = ['CHEMISTRY', 'PHYSICS', 'MATHEMATICS', 'BIOLOGY'];

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? '';
}

export function NcertExercisePdfScreen() {
  const router = useRouter();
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
  const query = useGetNcertExercisePdfQuery(
    subject && classLevel && file ? { subject, classLevel, file } : skipToken,
  );
  const error = query.error
    ? getContentErrorMessage(query.error, 'Could not prepare this NCERT PDF.')
    : null;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to NCERT chapters"
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.heading}>
            <Text style={styles.eyebrow}>NCERT BOOK · CLASS {classLevel ?? ''}</Text>
            <Text numberOfLines={2} style={styles.title}>
              {query.currentData?.title ?? title ?? 'Chapter PDF'}
            </Text>
          </View>
        </View>
        {query.isLoading ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Preparing chapter PDF…</Text>
          </View>
        ) : query.currentData ? (
          <PdfDocument
            uri={query.currentData.url}
            title={query.currentData.title}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.error}>
              {error ?? 'This PDF link is incomplete. Return to the chapter list and try again.'}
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
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  heading: { flex: 1, gap: spacing.xs },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  stateText: { color: colors.textSecondary, fontSize: 13 },
  error: { color: colors.error, textAlign: 'center', lineHeight: 21 },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 14, backgroundColor: colors.primary },
  retryLabel: { color: colors.white, fontWeight: '700' },
});
