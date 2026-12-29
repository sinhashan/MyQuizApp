import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppSelector } from '../../redux/hooks';
import { colors, spacing } from '../../theme';
import { listSocialChallenges } from './api';
import type { SocialChallenge } from './types';

const pollIntervalMs = 30_000;
const maximumPollIntervalMs = 5 * 60_000;

export function AcceptedChallengeNotifier() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAppSelector((state) => state.auth.user);
  const [acceptedChallenge, setAcceptedChallenge] = useState<SocialChallenge | null>(null);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const initializedForUser = useRef<string | null>(null);

  useEffect(() => {
    if (!user || user.isAnonymous) {
      initializedForUser.current = null;
      setAcceptedChallenge(null);
      setDismissedIds(new Set());
      return undefined;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let requestInProgress = false;
    let failedPolls = 0;
    let nextPollIntervalMs = pollIntervalMs;
    const ownerId = user.id;
    const storageKey = `social-accepted-challenges:${ownerId}`;

    async function refresh() {
      if (!active || requestInProgress || AppState.currentState !== 'active') return;
      requestInProgress = true;
      let succeeded = false;
      try {
        const [challenges, stored] = await Promise.all([
          listSocialChallenges(),
          AsyncStorage.getItem(storageKey),
        ]);
        if (!active) return;
        let savedIds: unknown = [];
        if (stored) {
          try { savedIds = JSON.parse(stored); } catch { savedIds = []; }
        }
        const seen = new Set<string>(
          Array.isArray(savedIds) ? savedIds.filter((id): id is string => typeof id === 'string') : [],
        );
        const accepted = challenges.filter((challenge) =>
          challenge.role === 'sender' && challenge.status === 'accepted');
        if (initializedForUser.current !== ownerId) {
          accepted.forEach((challenge) => seen.add(challenge.id));
          initializedForUser.current = ownerId;
        } else {
          const unseen = accepted.find((challenge) => !seen.has(challenge.id));
          if (unseen) {
            seen.add(unseen.id);
            setAcceptedChallenge(unseen);
          }
        }
        await AsyncStorage.setItem(storageKey, JSON.stringify([...seen].slice(-100)));
        succeeded = true;
      } catch (failure) {
        failedPolls += 1;
        if (failedPolls === 1) {
          console.warn(
            '[social] Challenge status refresh failed; retrying with backoff.',
            failure instanceof Error ? failure.message : 'Unknown error.',
          );
        }
      } finally {
        requestInProgress = false;
        if (succeeded) {
          failedPolls = 0;
          nextPollIntervalMs = pollIntervalMs;
        } else {
          nextPollIntervalMs = Math.min(nextPollIntervalMs * 2, maximumPollIntervalMs);
        }
        if (active && AppState.currentState === 'active') {
          timer = setTimeout(() => { void refresh(); }, nextPollIntervalMs);
        }
      }
    }

    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (timer) clearTimeout(timer);
        void refresh();
      }
    });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [user]);

  const visible = acceptedChallenge && !dismissedIds.has(acceptedChallenge.id);
  if (!visible || !acceptedChallenge) return null;

  return (
    <View pointerEvents="box-none" style={[styles.position, { top: insets.top + spacing.sm }]}>
      <View accessibilityLiveRegion="polite" style={styles.banner}>
        <View style={styles.icon}><Ionicons name="checkmark" size={18} color={colors.successDark} /></View>
        <View style={styles.copy}>
          <Text style={styles.title}>Challenge accepted</Text>
          <Text numberOfLines={1} style={styles.subtitle}>You can continue now · @{acceptedChallenge.opponent.username}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/(tabs)/social/challenge/${encodeURIComponent(acceptedChallenge.id)}`)}
          style={styles.openButton}
        >
          <Text style={styles.openLabel}>Open</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss challenge notification" onPress={() => setDismissedIds((ids) => new Set(ids).add(acceptedChallenge.id))} style={styles.closeButton}>
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  position: { position: 'absolute', left: 12, right: 12, zIndex: 1000, elevation: 20 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 16, borderWidth: 1, borderColor: colors.successTint, backgroundColor: colors.successSoft, shadowColor: colors.text, shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 5 } },
  icon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.successTint },
  copy: { flex: 1, gap: 2 },
  title: { color: colors.successDeep, fontSize: 13, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 11 },
  openButton: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: 9, backgroundColor: colors.success },
  openLabel: { color: colors.white, fontSize: 11, fontWeight: '800' },
  closeButton: { width: 28, height: 32, alignItems: 'center', justifyContent: 'center' },
});
