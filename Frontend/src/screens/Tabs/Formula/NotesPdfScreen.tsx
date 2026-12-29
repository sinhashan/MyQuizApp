import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { PdfDocument } from '../../../components/PdfDocument';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { getContentErrorMessage, useGetNotesPdfUrlQuery } from '../../../redux/api/contentApi';
import { colors, spacing } from '../../../theme';
import type { NotesSubjectId } from '../../../types/exam.types';

const subjectIds: NotesSubjectId[] = ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS', 'BIOLOGY'];

export function NotesPdfScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ subject?: string; path?: string; title?: string }>();
  const subjectValue = Array.isArray(params.subject) ? params.subject[0] : params.subject;
  const path = Array.isArray(params.path) ? params.path[0] : params.path;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const subject = subjectIds.find((item) => item === subjectValue);
  const query = useGetNotesPdfUrlQuery(
    subject && path ? { subject, path } : skipToken,
  );
  const error = query.error
    ? getContentErrorMessage(query.error, 'Could not prepare this PDF.')
    : null;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back to chapter list"
            onPress={() => router.back()}
            hitSlop={10}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.heading}>
            <Text numberOfLines={2} style={styles.title}>{query.currentData?.title ?? title ?? 'Chapter PDF'}</Text>
            <Text style={styles.subtitle}>Securely loaded from Cloudflare R2</Text>
          </View>
        </View>
        {query.isLoading ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Preparing PDF...</Text>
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
            {subject && path ? (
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
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  subtitle: { color: colors.textSecondary, fontSize: 12 },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  stateText: { color: colors.textSecondary },
  error: { color: colors.error, textAlign: 'center', lineHeight: 21 },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 20, backgroundColor: colors.primary },
  retryLabel: { color: colors.white, fontWeight: '600' },
});
