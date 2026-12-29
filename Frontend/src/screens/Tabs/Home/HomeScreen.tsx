import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ShimmerCard, SkeletonBlock } from '../../../components/Skeleton';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { MockTestCard } from '../../../features/mock-series/MockTestCard';
import { SocialAvatar } from '../../../features/social/SocialAvatar';
import { useGetNotificationUnreadCountQuery } from '../../../features/notifications/api';
import { useAppSelector } from '../../../redux/hooks';
import {
  getContentErrorMessage,
  useGetAttemptsQuery,
  useGetExamCatalogQuery,
  useGetCbseIndexQuery,
} from '../../../redux/api/contentApi';
import { colors, getExamTheme, spacing, typography } from '../../../theme';
import type { ExamDefinition } from '../../../types/exam.types';

export function HomeScreen() {
  const router = useRouter();
  const { user } = useAppSelector((state) => state.auth);
  const notificationCount = useGetNotificationUnreadCountQuery(
    { userId: user?.id ?? '' },
    {
      skip: !user,
      pollingInterval: 300_000,
      skipPollingIfUnfocused: true,
      refetchOnMountOrArgChange: 60,
    },
  );
  const attemptsQuery = useGetAttemptsQuery({ page: 1 }, { skip: !user });
  const catalogQuery = useGetExamCatalogQuery(undefined, { skip: !user });
  const cbseQuery = useGetCbseIndexQuery(undefined, { skip: !user });
  const [refreshing, setRefreshing] = useState(false);
  const attempts = attemptsQuery.currentData;
  const catalog = catalogQuery.currentData;
  const cbseQuestionCount = cbseQuery.currentData?.totals?.questions;
  const historySummary = attemptsQuery.error
    ? 'History unavailable. Pull to retry.'
    : !attempts
      ? 'Loading your totals...'
      : null;

  useFocusEffect(useCallback(() => {
    if (user) void notificationCount.refetch();
    return undefined;
  }, [notificationCount.refetch, user]));

  async function refresh() {
    if (!user || refreshing) return;
    setRefreshing(true);
    try {
      await Promise.allSettled([
        attemptsQuery.refetch(),
        catalogQuery.refetch(),
        notificationCount.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <ScreenWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.primary} />}
      >
        <View style={styles.welcome}>
          <View style={styles.welcomeCopy}>
            <Text style={styles.welcomeTitle}>
              Hello, {user?.isAnonymous ? 'Champion' : user?.name?.trim() || 'there'}!
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={notificationCount.currentData?.unreadCount
                ? `Open notifications, ${notificationCount.currentData.unreadCount} unread`
                : 'Open notifications'}
              onPress={() => router.push('/(tabs)/home/notification-inbox')}
              style={({ pressed }) => [styles.notificationButton, pressed && styles.pressed]}
            >
              <Ionicons name="notifications-outline" size={22} color={colors.primary} />
              {(notificationCount.currentData?.unreadCount ?? 0) > 0 ? (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>
                    {notificationCount.currentData!.unreadCount > 99
                      ? '99+'
                      : notificationCount.currentData!.unreadCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open your profile"
              onPress={() => router.push('/(tabs)/home/profile')}
              style={({ pressed }) => [styles.profileButton, pressed && styles.pressed]}
            >
              <SocialAvatar
                uri={user?.avatarUrl ?? null}
                name={user?.name?.trim() || 'You'}
                size={42}
                style={styles.profileAvatar}
              />
            </Pressable>
          </View>
        </View>
        {notificationCount.isError ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => { void notificationCount.refetch(); }}
          >
            <Text accessibilityRole="alert" style={styles.notificationError}>
              Could not update notifications. Tap to retry.
            </Text>
          </Pressable>
        ) : null}

        <MockTestCard />

        <View style={styles.heading}>
          <Text style={styles.title}>Choose your exam</Text>
          <Text style={styles.subtitle}>Practice previous year questions</Text>
        </View>

        {!catalog && catalogQuery.isFetching ? (
          <View accessibilityLabel="Loading exams" style={styles.grid}>
            {Array.from({ length: 6 }, (_, index) => (
              <ShimmerCard key={`exam-skeleton-${index}`} style={[styles.examCard, styles.skeletonExamCard]}>
                <SkeletonBlock style={styles.skeletonExamIcon} />
                <SkeletonBlock style={styles.skeletonExamTitle} />
                <View style={styles.skeletonSubtitle}>
                  <SkeletonBlock style={styles.skeletonSubtitleLine} />
                  <SkeletonBlock style={styles.skeletonSubtitleShortLine} />
                </View>
                <SkeletonBlock style={styles.skeletonCount} />
              </ShimmerCard>
            ))}
          </View>
        ) : !catalog && catalogQuery.error ? (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.error}>
              {getContentErrorMessage(catalogQuery.error, 'Could not load exams.')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void catalogQuery.refetch()}>
              <Text style={styles.retry}>Retry exams</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.grid}>
            {catalog?.map((exam) => (
              <Pressable
                key={exam.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${exam.title}`}
                onPress={() => router.push({
                  pathname: '/(tabs)/home/3',
                  params: { exam: exam.id, mode: 'year-wise' },
                })}
                style={({ pressed }) => [styles.examCard, pressed && styles.pressed]}
              >
                                <View style={[styles.examIcon, { borderColor: `${getExamTheme(exam.id).color}40` }]}>
                                  <Ionicons name={getExamTheme(exam.id).icon} size={26} color={getExamTheme(exam.id).color} />
                </View>
                <Text style={styles.examTitle}>{exam.title}</Text>
                <Text numberOfLines={2} style={styles.examSubtitle}>{exam.subtitle}</Text>
                {exam.questionCount ? (
                  <View style={styles.questionCountBadge}>
                    <Text style={styles.questionCountText}>{exam.questionCount.toLocaleString()} PYQs</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open CBSE Previous Year Questions"
              onPress={() => router.push('/(tabs)/home/9')}
              style={({ pressed }) => [styles.examCard, pressed && styles.pressed]}
            >
              <View style={[styles.examIcon, { borderColor: `${getExamTheme('cbse').color}40` }]}>
                              <Ionicons name={getExamTheme('cbse').icon} size={26} color={getExamTheme('cbse').color} />
              </View>
              <Text style={styles.examTitle}>CBSE PYQ</Text>
              <Text numberOfLines={2} style={styles.examSubtitle}>
                Practice previous year questions
              </Text>
              {cbseQuestionCount ? (
                <View style={styles.questionCountBadge}>
                  <Text style={styles.questionCountText}>{cbseQuestionCount.toLocaleString()} PYQs</Text>
                </View>
              ) : null}
            </Pressable>
            {catalog?.length === 0 ? <Text style={styles.subtitle}>No exams have been configured yet.</Text> : null}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open your quiz dashboard"
          onPress={() => router.push('/(tabs)/home/6')}
          style={({ pressed }) => [styles.dashboard, pressed && styles.pressed]}
        >
          <View style={styles.dashboardIcon}>
            <Ionicons name="stats-chart-outline" size={23} color={colors.white} />
          </View>
          <View style={styles.dashboardContent}>
            <Text style={styles.dashboardTitle}>Dashboard</Text>
            <View style={styles.dashboardStats}>
              {historySummary ? (
                <Text style={styles.dashboardStat}>{historySummary}</Text>
              ) : attempts ? (
                <>
                  <Text style={styles.dashboardStat}>Total exam taken: {attempts.summary.totalTests}</Text>
                  <Text style={styles.dashboardStat}>Total practice tests: {attempts.summary.totalPractices}</Text>
                </>
              ) : null}
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
        </Pressable>
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, paddingTop: 4, paddingBottom: spacing.lg },
  welcome: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingTop: 0, paddingBottom: 0 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  welcomeCopy: { flex: 1 },
  welcomeTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text },
  notificationButton: { position: 'relative', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  notificationBadge: {
    position: 'absolute', top: -3, right: -4, minWidth: 18, height: 18,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
    borderRadius: 9, borderWidth: 1.5, borderColor: colors.white, backgroundColor: colors.error,
  },
  notificationBadgeText: { color: colors.white, fontSize: 9, lineHeight: 12, fontWeight: '900' },
  notificationError: { color: colors.error, fontSize: 11, fontWeight: '600', textAlign: 'right' },
  profileButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, overflow: 'hidden' },
  profileAvatar: { width: 42, height: 42, borderRadius: 21 },
  heading: { gap: 2, paddingTop: 0 },
  title: { ...typography.title, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
  dashboard: {
    width: '100%', minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    padding: spacing.md, borderRadius: 16, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.white,
  },
  dashboardIcon: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center',
    borderRadius: 13, backgroundColor: colors.primary,
  },
  dashboardContent: { flex: 1, gap: spacing.xs },
  dashboardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  dashboardStats: { gap: 3 },
  dashboardStat: { fontSize: 12, color: colors.textSecondary },
  examCard: {
    width: '48%', minHeight: 120, alignItems: 'center', justifyContent: 'center',
    gap: spacing.xs, padding: spacing.sm, borderRadius: 14,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  skeletonExamCard: { height: 146, borderRadius: 14 },
  skeletonExamIcon: { width: 44, height: 44, borderRadius: 14 },
  skeletonExamTitle: { width: '62%', height: 12, marginTop: 2 },
  skeletonSubtitle: { width: '82%', alignItems: 'center', gap: 5 },
  skeletonSubtitleLine: { width: '100%', height: 8 },
  skeletonSubtitleShortLine: { width: '68%', height: 8 },
  skeletonCount: { width: 54, height: 16, borderRadius: 999, marginTop: 2 },
  examIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, backgroundColor: colors.background },
  questionCountBadge: {
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.primaryTint,
  },
  questionCountText: { fontSize: 10, lineHeight: 12, fontWeight: '800', color: colors.primary },
  pressed: { opacity: 0.75 },
  examTitle: { fontSize: 13, fontWeight: '700', textAlign: 'center', color: colors.text },
  examSubtitle: { fontSize: 11, textAlign: 'center', color: colors.textSecondary },
  state: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  error: { color: colors.error, textAlign: 'center' },
  retry: { color: colors.primary, fontWeight: '700', padding: spacing.sm },
});
