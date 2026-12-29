import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppSelector } from '../redux/hooks';
import { getAnonymousTrialExpiry, subscribeToAnonymousTrialExpiry } from '../services/auth/anonymousSession';
import { colors } from '../theme';

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// Shown at the top of the app while signed in as a guest, with a live countdown
// to the automatic sign-out (the guest session lasts 30 minutes).
export function GuestSessionBanner() {
  const user = useAppSelector((state) => state.auth.user);
  const insets = useSafeAreaInsets();
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);

  const isGuest = user?.isAnonymous === true;

  useEffect(() => {
    if (!isGuest || !user) {
      setExpiresAt(null);
      return;
    }
    const userId = user.id;
    let cancelled = false;

    const applyExpiry = (expiry: { userId: string; expiresAt: number } | null) => {
      if (cancelled) return;
      setExpiresAt(expiry && expiry.userId === userId ? expiry.expiresAt : null);
    };

    void getAnonymousTrialExpiry(userId).then((saved) => {
      if (!cancelled && saved !== null) setExpiresAt(saved);
    });
    const unsubscribe = subscribeToAnonymousTrialExpiry(applyExpiry);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isGuest, user]);

  useEffect(() => {
    if (expiresAt === null) return;
    const tick = () => setRemainingMs(expiresAt - Date.now());
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  if (!isGuest || expiresAt === null || remainingMs <= 0) return null;

  const urgent = remainingMs <= 60 * 1000;
  return (
    <View
      style={[
        styles.banner,
        urgent && styles.bannerUrgent,
        { paddingTop: insets.top + 4 },
      ]}
    >
      <Ionicons
        name="time-outline"
        size={15}
        color={urgent ? colors.error : colors.warning}
      />
      <Text style={styles.text} numberOfLines={1}>
        Guest session — you will be signed out in{' '}
        <Text style={[styles.timer, urgent && styles.timerUrgent]}>
          {formatRemaining(remainingMs)}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 4,
    backgroundColor: colors.warningSoft,
    borderBottomWidth: 1,
    borderBottomColor: colors.warningBorder,
  },
  bannerUrgent: {
    backgroundColor: colors.errorSoft,
    borderBottomColor: colors.errorBorder,
  },
  text: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  timer: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.warning,
  },
  timerUrgent: {
    color: colors.error,
  },
});
