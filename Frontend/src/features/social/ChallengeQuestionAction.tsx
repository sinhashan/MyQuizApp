import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { listSocialFriends, createSocialChallenge } from './api';
import type { QuestionChallengeSource, SocialFriend } from './types';
import { colors, spacing } from '../../theme';

export function ChallengeQuestionAction({ source }: { source: QuestionChallengeSource }) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [friends, setFriends] = useState<SocialFriend[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentChallengeId, setSentChallengeId] = useState<string | null>(null);
  const sendLocked = useRef(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    setSentChallengeId(null);
    sendLocked.current = false;
    void listSocialFriends()
      .then((result) => {
        if (active) setFriends(result);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Could not load your friends.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [visible]);

  async function sendChallenge(friend: SocialFriend) {
    if (sendLocked.current) return;
    sendLocked.current = true;
    setSendingTo(friend.userId);
    setError(null);
    try {
      const challenge = await createSocialChallenge(friend.username, source);
      setSentChallengeId(challenge.id);
    } catch (failure) {
      sendLocked.current = false;
      setError(failure instanceof Error ? failure.message : 'Could not send this challenge.');
    } finally {
      setSendingTo(null);
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setVisible(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <Ionicons name="paper-plane-outline" size={17} color={colors.primary} />
        <Text style={styles.triggerLabel}>Challenge a friend</Text>
      </Pressable>
      <Modal
        animationType="slide"
        onRequestClose={() => setVisible(false)}
        transparent
        visible={visible}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetTitleGroup}>
                <Text style={styles.title}>Make a challenge</Text>
                <Text style={styles.subtitle}>Choose a friend for this question</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setVisible(false)} style={styles.closeButton}>
                <Ionicons name="close" size={21} color={colors.textSecondary} />
              </Pressable>
            </View>
            {sentChallengeId ? (
              <View style={styles.sentPanel}>
                <View style={styles.sentIcon}>
                  <Ionicons name="checkmark" size={24} color={colors.success} />
                </View>
                <Text style={styles.sentTitle}>Challenge sent!</Text>
                <Text style={styles.subtitle}>It will stay in Social while you continue practicing.</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setVisible(false);
                    router.push('/(tabs)/social');
                  }}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonLabel}>View challenge</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setVisible(false)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonLabel}>Continue practice</Text>
                </Pressable>
              </View>
            ) : loading ? (
              <View style={styles.state}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.subtitle}>Loading classmates…</Text>
              </View>
            ) : friends.length === 0 ? (
              <View style={styles.state}>
                <Ionicons name="people-outline" size={34} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No classmates yet</Text>
                <Text style={styles.subtitle}>Find and add a friend in Social to send a challenge.</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setVisible(false);
                    router.push('/(tabs)/social');
                  }}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonLabel}>Find people</Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView contentContainerStyle={styles.friendList}>
                {friends.map((friend) => (
                  <Pressable
                    accessibilityRole="button"
                    disabled={sendingTo !== null}
                    key={friend.userId}
                    onPress={() => void sendChallenge(friend)}
                    style={({ pressed }) => [styles.friendRow, pressed && styles.pressed]}
                  >
                    <View style={styles.avatar}>
                      <Text style={styles.avatarLabel}>{friend.username.slice(0, 1).toUpperCase()}</Text>
                    </View>
                    <View style={styles.friendInfo}>
                      <Text numberOfLines={1} style={styles.friendName}>@{friend.username}</Text>
                    </View>
                    {sendingTo === friend.userId
                      ? <ActivityIndicator color={colors.primary} />
                      : <Ionicons name="paper-plane-outline" size={19} color={colors.primary} />}
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <Text style={styles.footerHint}>This challenge uses the exact question you selected.</Text>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: { maxHeight: '82%', gap: spacing.md, padding: spacing.lg, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.surface },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  sheetTitleGroup: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  closeButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  friendList: { gap: spacing.sm, paddingBottom: spacing.sm },
  friendRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.white },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryTint },
  avatarLabel: { color: colors.primary, fontWeight: '800', fontSize: 17 },
  friendInfo: { flex: 1, gap: 3 },
  friendName: { color: colors.text, fontWeight: '700', fontSize: 14 },
  username: { color: colors.textSecondary, fontSize: 12 },
  state: { minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  sentPanel: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  sentIcon: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successTint },
  sentTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  primaryButton: { width: '100%', minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primary },
  primaryButtonLabel: { color: colors.white, fontWeight: '700' },
  secondaryButton: { padding: spacing.sm },
  secondaryButtonLabel: { color: colors.primary, fontWeight: '700' },
  error: { color: colors.error, fontSize: 12, textAlign: 'center' },
  footerHint: { color: colors.textMuted, fontSize: 11, textAlign: 'center' },
  pressed: { opacity: 0.78 },
  trigger: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: 12, backgroundColor: colors.primaryTint },
  triggerLabel: { color: colors.primary, fontSize: 13, fontWeight: '700' },
});
