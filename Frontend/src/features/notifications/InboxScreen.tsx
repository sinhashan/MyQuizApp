import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useAppSelector } from '../../redux/hooks';
import { getContentErrorMessage } from '../../redux/api/contentApi';
import { colors, spacing, typography } from '../../theme';
import {
  useClearNotificationInboxMutation,
  useGetNotificationInboxQuery,
  useLazyGetNotificationInboxQuery,
  useMarkNotificationsSeenMutation,
} from './api';
import type { NotificationCursor, NotificationInboxItem } from './model';

function formattedDate(value: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function notificationIcon(type: NotificationInboxItem['type']) {
  if (type === 'mock_test') return 'school-outline';
  if (type === 'social_challenge') return 'people-outline';
  return 'megaphone-outline';
}

function notificationAction(item: NotificationInboxItem): string | null {
  if (item.type === 'mock_test') return 'Open mock test';
  if (item.type === 'social_challenge') return 'Open challenge';
  return null;
}

export default function InboxScreen() {
  const router = useRouter();
  const userId = useAppSelector((state) => state.auth.user?.id);
  const inbox = useGetNotificationInboxQuery(
    { userId: userId ?? '', limit: 30 },
    { skip: !userId, refetchOnMountOrArgChange: true },
  );
  const [loadInboxPage, olderPage] = useLazyGetNotificationInboxQuery();
  const [markSeen] = useMarkNotificationsSeenMutation();
  const [clearInbox, clearRequest] = useClearNotificationInboxMutation();
  const [olderNotifications, setOlderNotifications] = useState<NotificationInboxItem[]>([]);
  const [nextCursor, setNextCursor] = useState<NotificationCursor | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadingMore = useRef(false);

  useEffect(() => {
    setOlderNotifications([]);
    setNextCursor(null);
  }, [userId]);

  useFocusEffect(useCallback(() => {
    if (!userId) return undefined;
    setActionError(null);
    void inbox.refetch();
    void markSeen({ userId }).unwrap().catch((error: unknown) => {
      setActionError(getContentErrorMessage(error, 'Could not mark notifications as seen.'));
    });
    return undefined;
  }, [inbox.refetch, markSeen, userId]));

  const page = inbox.currentData;
  const notifications = [...(page?.notifications ?? []), ...olderNotifications]
    .filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index);
  const cursor = nextCursor ?? page?.nextCursor ?? null;
  const unreadCount = page?.unreadCount ?? 0;
  const loading = !page && inbox.isFetching;
  const error = actionError ?? (inbox.error
    ? getContentErrorMessage(inbox.error, 'Could not load notifications.')
    : null);

  async function refresh() {
    setActionError(null);
    setOlderNotifications([]);
    setNextCursor(null);
    await inbox.refetch();
  }

  async function loadMore() {
    if (!userId || !cursor || loadingMore.current) return;
    loadingMore.current = true;
    setActionError(null);
    try {
      const nextPage = await loadInboxPage({ userId, limit: 30, before: cursor }, true).unwrap();
      setOlderNotifications((current) => [...current, ...nextPage.notifications]);
      setNextCursor(nextPage.nextCursor);
    } catch (loadError) {
      setActionError(getContentErrorMessage(loadError, 'Could not load older notifications.'));
    } finally {
      loadingMore.current = false;
    }
  }

  function confirmClearAll() {
    if (!userId || notifications.length === 0 || clearRequest.isLoading) return;
    Alert.alert(
      'Clear all notifications?',
      'This removes your notification inbox history from this account.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear all',
          style: 'destructive',
          onPress: () => {
            void clearInbox({ userId }).unwrap().then(() => {
              setOlderNotifications([]);
              setNextCursor(null);
              setActionError(null);
            }).catch((clearError: unknown) => {
              setActionError(getContentErrorMessage(clearError, 'Could not clear notifications.'));
            });
          },
        },
      ],
    );
  }

  function openNotification(item: NotificationInboxItem) {
    if (item.type === 'mock_test') {
      router.push({
        pathname: '/(tabs)/home/mock-test',
        params: {
          exam: item.data.exam,
          cadence: item.data.cadence,
          date: item.data.date,
        },
      });
    } else if (item.type === 'social_challenge') {
      router.push(`/(tabs)/social/challenge/${encodeURIComponent(item.data.challengeId)}`);
    }
  }

  function renderNotification(item: NotificationInboxItem) {
    const action = notificationAction(item);
    const content = (
      <View style={styles.notificationBody}>
        <View style={styles.notificationIcon}>
          <Ionicons name={notificationIcon(item.type)} size={21} color={colors.primary} />
        </View>
        <View style={styles.notificationCopy}>
          <View style={styles.titleRow}>
            <Text style={styles.notificationTitle}>{item.title}</Text>
            {item.seenAt === null ? <View accessibilityLabel="Unread" style={styles.unreadDot} /> : null}
          </View>
          <Text style={styles.notificationMessage}>{item.body}</Text>
          {action ? (
            <View style={styles.actionRow}>
              <Text style={styles.actionText}>{action}</Text>
              <Ionicons name="arrow-forward" size={15} color={colors.primary} />
            </View>
          ) : null}
          <Text style={styles.timestamp}>{formattedDate(item.createdAt)}</Text>
        </View>
      </View>
    );
    return action ? (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityLabel={`${item.title}. ${action}`}
        onPress={() => openNotification(item)}
        style={({ pressed }) => [styles.notificationCard, pressed && styles.pressed]}
      >
        {content}
      </Pressable>
    ) : (
      <View key={item.id} style={styles.notificationCard}>{content}</View>
    );
  }

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.navigate('/(tabs)/home');
          }}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.heading}>Notifications</Text>
          <Text style={styles.subtitle}>
            {error
              ? 'Could not load notifications'
              : loading
                ? 'Loading notifications…'
                : notifications.length === 0
                  ? 'No notification available'
                  : unreadCount
                    ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}`
                    : 'You’re all caught up'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear all notifications"
          accessibilityState={{ disabled: notifications.length === 0 || clearRequest.isLoading }}
          disabled={notifications.length === 0 || clearRequest.isLoading}
          onPress={confirmClearAll}
          style={({ pressed }) => [
            styles.clearButton,
            (notifications.length === 0 || clearRequest.isLoading) && styles.clearButtonDisabled,
            pressed && styles.pressed,
          ]}
        >
          {clearRequest.isLoading
            ? <ActivityIndicator size="small" color={colors.error} />
            : <Text style={styles.clearText}>Clear all</Text>}
        </Pressable>
      </View>

      {error ? (
        <View style={styles.errorCard}>
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => { void refresh(); }}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={inbox.isFetching && !loading} onRefresh={() => { void refresh(); }} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.state}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.stateText}>Loading your notifications…</Text>
          </View>
        ) : notifications.length ? (
          <>
            {notifications.map(renderNotification)}
            {cursor ? (
              <Pressable
                accessibilityRole="button"
                disabled={olderPage.isFetching}
                onPress={() => { void loadMore(); }}
                style={({ pressed }) => [styles.loadMore, pressed && styles.pressed]}
              >
                {olderPage.isFetching
                  ? <ActivityIndicator color={colors.primary} />
                  : <Text style={styles.loadMoreText}>Load older notifications</Text>}
              </Pressable>
            ) : null}
          </>
        ) : !error ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="notifications-outline" size={27} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>No notification available</Text>
            <Text style={styles.stateText}>
              New mock tests, challenges, and important updates will appear here.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.md },
  backButton: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center',
    borderRadius: 21, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  headerCopy: { flex: 1, gap: 2 },
  heading: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  clearButton: { minWidth: 66, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  clearButtonDisabled: { opacity: 0.42 },
  clearText: { color: colors.error, fontSize: 13, fontWeight: '800' },
  list: { flexGrow: 1, gap: spacing.sm, paddingBottom: spacing.xl },
  notificationCard: {
    flexDirection: 'row', padding: spacing.md, borderRadius: 18,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  notificationBody: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, flex: 1 },
  notificationIcon: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, backgroundColor: colors.primaryTint,
  },
  notificationCopy: { flex: 1, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notificationTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: colors.text },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.error },
  notificationMessage: { fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  actionText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  timestamp: { color: colors.textSecondary, fontSize: 10, marginTop: 2 },
  state: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  stateText: { ...typography.caption, color: colors.textSecondary, textAlign: 'center', lineHeight: 19 },
  emptyCard: {
    alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl, borderRadius: 20, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.white, marginTop: spacing.md,
  },
  emptyIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.primaryTint },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  loadMore: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  loadMoreText: { color: colors.primary, fontWeight: '800', fontSize: 13 },
  errorCard: {
    alignItems: 'center', gap: spacing.xs, padding: spacing.md, marginBottom: spacing.sm,
    borderRadius: 14, backgroundColor: colors.errorTint,
  },
  errorText: { color: colors.error, textAlign: 'center', fontSize: 13, lineHeight: 18 },
  retryText: { color: colors.primary, fontWeight: '800', padding: spacing.xs },
  pressed: { opacity: 0.75 },
});
