import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../components/ScreenWrapper';
import { colors, spacing } from '../../theme';
import { listSocialChallengeHistory } from './api';
import { SocialAvatar } from './SocialAvatar';
import type { SocialChallenge } from './types';

function formatChallengeDate(value: string | null): string {
  if (!value) return 'Completed recently';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value));
}

export function SocialChallengeHistoryScreen() {
  const router = useRouter();
  const [challenges, setChallenges] = useState<SocialChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(refresh = false) {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setChallenges(await listSocialChallengeHistory());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load challenge history.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const completed = useMemo(
    () => challenges
      .filter((challenge) => challenge.status === 'completed')
      .sort((left, right) => Date.parse(right.completedAt ?? right.createdAt) -
        Date.parse(left.completedAt ?? left.createdAt)),
    [challenges],
  );

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to Social"
            onPress={() => router.replace('/(tabs)/social')}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>YOUR PAST ROUNDS</Text>
            <Text style={styles.title}>Challenge history</Text>
          </View>
          <View style={styles.historyIcon}><Ionicons name="time-outline" size={19} color={colors.primary} /></View>
        </View>
        <Text style={styles.subtitle}>Completed challenges are available for 7 days.</Text>
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <View style={styles.state}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.muted}>Loading your history…</Text></View>
          ) : error ? (
            <View style={styles.state}>
              <Text style={styles.error}>{error}</Text>
              <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.retryButton}>
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            </View>
          ) : completed.length ? (
            completed.map((challenge) => (
              <HistoryCard
                challenge={challenge}
                key={challenge.id}
                onPress={() => router.push(`/(tabs)/social/challenge/${encodeURIComponent(challenge.id)}`)}
              />
            ))
          ) : (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}><Ionicons name="sparkles-outline" size={25} color={colors.primary} /></View>
              <Text style={styles.emptyTitle}>No completed challenges yet</Text>
              <Text style={styles.muted}>Finished rounds will appear here with their answers and results.</Text>
            </View>
          )}
        </ScrollView>
      </View>
    </ScreenWrapper>
  );
}

function HistoryCard({ challenge, onPress }: { challenge: SocialChallenge; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.statusIcon}><Ionicons name="checkmark-done" size={16} color={colors.successDark} /></View>
        <Text style={styles.completedLabel}>Completed</Text>
        <Text style={styles.date}>{formatChallengeDate(challenge.completedAt)}</Text>
      </View>
      <Text style={styles.source}>{challenge.sourceLabel}</Text>
      <View style={styles.players}>
        <View style={styles.player}>
          <SocialAvatar uri={challenge.sender.avatarUrl} name={challenge.sender.username} size={36} />
          <Text numberOfLines={1} style={styles.username}>@{challenge.sender.username}</Text>
        </View>
        <View style={styles.vs}><Text style={styles.vsText}>VS</Text></View>
        <View style={styles.player}>
          <SocialAvatar uri={challenge.recipient.avatarUrl} name={challenge.recipient.username} size={36} />
          <Text numberOfLines={1} style={styles.username}>@{challenge.recipient.username}</Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
      </View>
      <View style={styles.cardFooter}>
        <Text style={styles.questionLabel}>{challenge.title || 'Practice question'} · 1 question</Text>
        <Text style={styles.openLabel}>View answers</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xs },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  title: { color: colors.text, fontSize: 20, fontWeight: '900' },
  historyIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primaryTint },
  subtitle: { color: colors.textSecondary, fontSize: 11 },
  list: { flexGrow: 1, gap: spacing.sm, paddingTop: spacing.xs, paddingBottom: spacing.xl },
  card: { gap: spacing.xs, padding: spacing.md, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusIcon: { width: 27, height: 27, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.successTint },
  completedLabel: { color: colors.successDark, fontSize: 10, fontWeight: '800' },
  date: { flex: 1, color: colors.textSecondary, fontSize: 10, textAlign: 'right' },
  source: { color: colors.textSecondary, fontSize: 10, fontWeight: '600' },
  players: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs },
  player: { flex: 1, alignItems: 'center', gap: 5 },
  username: { maxWidth: '100%', color: colors.text, fontSize: 10, fontWeight: '700' },
  vs: { width: 27, height: 27, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primaryTint },
  vsText: { color: colors.primary, fontSize: 8, fontWeight: '900' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
  questionLabel: { flex: 1, color: colors.textSecondary, fontSize: 10 },
  openLabel: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  state: { flex: 1, minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  muted: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  error: { color: colors.error, fontSize: 12, textAlign: 'center' },
  retryButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 10, backgroundColor: colors.primary },
  retryLabel: { color: colors.white, fontSize: 12, fontWeight: '800' },
  empty: { flex: 1, minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  emptyIcon: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.primaryTint },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: '800', textAlign: 'center' },
});
