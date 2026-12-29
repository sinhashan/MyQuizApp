import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '../../../components/Card';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { getContentErrorMessage, useGetSyllabusIndexQuery } from '../../../redux/api/contentApi';
import { colors, spacing } from '../../../theme';

function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function SyllabusScreen() {
  const router = useRouter();
  const query = useGetSyllabusIndexQuery();
  const files = query.currentData?.files ?? [];
  const queryError = query.error
    ? getContentErrorMessage(query.error, 'Could not load syllabus PDFs from Cloudflare R2.')
    : null;
  const error = queryError?.toLowerCase().includes('catalog not found')
    ? 'This backend is an older deployment without syllabus support. Deploy the latest Backend Worker, then reload the app.'
    : queryError;

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.heading}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back to Colleges"
            onPress={() => router.back()}
            hitSlop={10}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.headingCopy}>
            <Text accessibilityRole="header" style={styles.title}>Exam Syllabus</Text>
            <Text style={styles.subtitle}>Choose an exam to view its syllabus PDF.</Text>
          </View>
        </View>

        {query.isLoading ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading syllabus from Cloudflare...</Text>
          </View>
        ) : error && !query.currentData ? (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.retry}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={files}
            keyExtractor={(item) => item.key}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshing={query.isFetching && !query.isLoading}
            onRefresh={() => void query.refetch()}
            ListHeaderComponent={
              <View style={styles.listHeader}>
                <View style={styles.countIcon}>
                  <Ionicons name="school-outline" size={20} color={colors.primary} />
                </View>
                <Text style={styles.countText}>
                  {files.length} {files.length === 1 ? 'exam' : 'exams'} available
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <Card
                title={item.title.replace(/_/g, ' ')}
                subtitle={`PDF syllabus · ${formatFileSize(item.size)}`}
                layout="horizontal"
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/colleges/syllabus-pdf',
                    params: { path: item.key, title: item.title.replace(/_/g, ' ') },
                  })
                }
                icon={<Ionicons name="document-text-outline" size={27} color={colors.primary} />}
              />
            )}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Ionicons name="document-outline" size={32} color={colors.textSecondary} />
                <Text style={styles.stateText}>
                  {error ?? 'No syllabus PDFs are available yet.'}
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
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  countIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.surface },
  countText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  stateText: { color: colors.textSecondary, textAlign: 'center', lineHeight: 21 },
  error: { color: colors.error, textAlign: 'center' },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 20, backgroundColor: colors.primary },
  retryText: { color: colors.white, fontWeight: '600' },
  empty: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xl },
});
