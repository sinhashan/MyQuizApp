import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';

import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { listSocialFriends, getSocialProfile, removeSocialFriend, saveSocialProfile } from '../../../features/social/api';
import { SocialAvatar } from '../../../features/social/SocialAvatar';
import type { SocialFriend, SocialInterest, SocialProfile } from '../../../features/social/types';
import { useAuth } from '../../../hooks/useAuth';
import type { SocialPlatform } from '../../../types/auth.types';
import { colors, spacing, typography } from '../../../theme';

const socialPlatforms: SocialPlatform[] = ['Instagram', 'Telegram', 'WhatsApp', 'Snapchat'];

interface EditableProfile {
  username: string;
  interests: SocialInterest[];
  socialPlatform: SocialPlatform;
  socialHandle: string;
}

const emptyProfile: EditableProfile = {
  username: '',
  interests: [],
  socialPlatform: 'Instagram',
  socialHandle: '',
};

function profileFromApi(profile: SocialProfile | null): EditableProfile {
  return {
    username: profile?.username ?? '',
    interests: profile?.interests ?? [],
    socialPlatform: profile?.socialPlatform ?? 'Instagram',
    socialHandle: profile?.socialHandle ?? '',
  };
}

function sameProfile(left: EditableProfile, right: EditableProfile): boolean {
  return left.username === right.username &&
    left.interests.length === right.interests.length &&
    left.interests.every((interest) => right.interests.includes(interest)) &&
    left.socialPlatform === right.socialPlatform &&
    left.socialHandle === right.socialHandle;
}

export function ProfileScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [profile, setProfile] = useState<EditableProfile>(emptyProfile);
  const [initialProfile, setInitialProfile] = useState<EditableProfile>(emptyProfile);
  const [friends, setFriends] = useState<SocialFriend[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removingFriendId, setRemovingFriendId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [platformPickerOpen, setPlatformPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const dirty = useMemo(() => !sameProfile(profile, initialProfile), [profile, initialProfile]);
  const saveDisabled = loading || saving || !dirty || user?.isAnonymous !== false;
  const updateProfile = useCallback((update: (current: EditableProfile) => EditableProfile) => {
    setProfile(update);
    setSaved(false);
    setError(null);
  }, []);

  useEffect(() => {
    let active = true;
    if (!user || user.isAnonymous) {
      setLoading(false);
      setFriends([]);
      setProfile(emptyProfile);
      setInitialProfile(emptyProfile);
      return () => { active = false; };
    }

    setLoading(true);
    setError(null);
    void Promise.all([getSocialProfile(), listSocialFriends()])
      .then(([loadedProfile, loadedFriends]) => {
        if (!active) return;
        const values = profileFromApi(loadedProfile);
        setProfile(values);
        setInitialProfile(values);
        setFriends(loadedFriends);
      })
      .catch((failure: unknown) => {
        if (active) {
          setError(failure instanceof Error ? failure.message : 'Could not load your profile.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [user?.id, user?.isAnonymous]);

  async function saveChanges() {
    if (user?.isAnonymous || !dirty) return;
    const username = profile.username.trim().replace(/^@/, '').toLowerCase();
    const socialHandle = profile.socialHandle.trim();
    if (!/^[a-z0-9](?:[a-z0-9_]{1,22}[a-z0-9])$/.test(username)) {
      setError('Username must be 3–24 letters or numbers. You can use underscores inside.');
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const savedProfile = await saveSocialProfile({
        username,
        displayName: username,
        interests: profile.interests,
        socialPlatform: socialHandle ? profile.socialPlatform : null,
        socialHandle: socialHandle || null,
        shareSocialProfile: Boolean(socialHandle),
      });
      const values = profileFromApi(savedProfile);
      setProfile(values);
      setInitialProfile(values);
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  function confirmRemoveFriend(friend: SocialFriend) {
    Alert.alert(
      'Remove classmate?',
      `Remove @${friend.username} from your classmates? You can send a new friend request later.`,
      [
        { text: 'Keep classmate', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => void removeFriend(friend),
        },
      ],
    );
  }

  async function removeFriend(friend: SocialFriend) {
    setRemovingFriendId(friend.userId);
    setError(null);
    try {
      await removeSocialFriend(friend.userId);
      setFriends((current) => current.filter((item) => item.userId !== friend.userId));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not remove this classmate.');
    } finally {
      setRemovingFriendId(null);
    }
  }

  async function signOut() {
    setLoggingOut(true);
    try {
      await logout();
      router.replace('/(auth)/login');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign out. Please try again.');
      setLoggingOut(false);
    }
  }

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/social')}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Profile</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            disabled={loggingOut}
            onPress={() => void signOut()}
            style={({ pressed }) => [styles.signOutButton, pressed && styles.pressed, loggingOut && styles.disabled]}
          >
            {loggingOut
              ? <ActivityIndicator size="small" color={colors.error} />
              : <Ionicons name="log-out-outline" size={19} color={colors.error} />}
            <Text style={styles.signOutLabel}>{loggingOut ? 'Signing out' : 'Sign out'}</Text>
          </Pressable>
        </View>

        {user?.isAnonymous ? (
          <View style={styles.guestNotice}>
            <Ionicons name="time-outline" size={20} color={colors.primary} />
            <Text style={styles.bodyText}>Guest sessions are temporary. Sign in with Google to set up your social profile.</Text>
          </View>
        ) : (
          <>
            <View style={styles.studentHero}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {(profile.username || user?.name || 'Student').trim().charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.heroContent}>
                <View style={styles.heroNameRow}>
                  <Text numberOfLines={1} style={styles.heroName}>
                    {user?.name?.trim() || 'Student'}
                  </Text>
                  {profile.username ? (
                    <View style={styles.aspiringBadge}>
                      <Text style={styles.aspiringBadgeText}>JEE Aspirant</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.heroHandle}>@{profile.username || 'student'}</Text>
                <Text style={styles.heroTarget}>Class 12 · Target 2027</Text>
              </View>
            </View>
            <View style={styles.heroStats}>
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>—</Text>
                <Text style={styles.heroStatLabel}>Tests Taken</Text>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>{friends.length}</Text>
                <Text style={styles.heroStatLabel}>Classmates</Text>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>{profile.interests.length}</Text>
                <Text style={styles.heroStatLabel}>Interests</Text>
              </View>
            </View>
            <View style={styles.card}>
              <View style={styles.sectionHeading}>
                <View style={styles.iconBox}><Ionicons name="at-outline" size={19} color={colors.primary} /></View>
                <View style={styles.headingCopy}>
                  <Text style={styles.cardTitle}>Account &amp; Preferences</Text>
                  <Text style={styles.helper}>Username and social profile</Text>
                </View>
              </View>
              <View style={styles.usernameInput}>
                <Text style={styles.usernamePrefix}>@</Text>
                <TextInput
                  accessibilityLabel="Username"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(value) => updateProfile((current) => ({
                    ...current,
                    username: value.replace(/^@/, '').toLowerCase(),
                  }))}
                  placeholder="your_username"
                  placeholderTextColor={colors.textMuted}
                  style={styles.inputText}
                  value={profile.username}
                />
              </View>

              <View style={styles.interestSection}>
                <Text style={styles.fieldLabel}>Social media profile</Text>
                <View style={styles.socialRow}>
                  <View style={styles.socialInputWrap}>
                    <Ionicons name="link-outline" size={18} color={colors.textMuted} />
                    <TextInput
                      accessibilityLabel={`${profile.socialPlatform} profile`}
                      autoCapitalize="none"
                      autoCorrect={false}
                      onChangeText={(socialHandle) => updateProfile((current) => ({ ...current, socialHandle }))}
                      placeholder="Your profile username"
                      placeholderTextColor={colors.textMuted}
                      style={styles.socialTextInput}
                      value={profile.socialHandle}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Choose social platform, currently ${profile.socialPlatform}`}
                    accessibilityState={{ expanded: platformPickerOpen }}
                    onPress={() => setPlatformPickerOpen((open) => !open)}
                    style={styles.platformButton}
                  >
                    <Text style={styles.platformLabel}>{profile.socialPlatform}</Text>
                    <Ionicons name={platformPickerOpen ? 'chevron-up' : 'chevron-down'} size={15} color={colors.textSecondary} />
                  </Pressable>
                </View>
                {platformPickerOpen ? (
                  <View style={styles.platformOptions}>
                    {socialPlatforms.map((platform) => (
                      <Pressable
                        accessibilityRole="button"
                        key={platform}
                        onPress={() => {
                          updateProfile((current) => ({ ...current, socialPlatform: platform }));
                          setPlatformPickerOpen(false);
                        }}
                        style={styles.platformOption}
                      >
                        <Text style={[styles.platformOptionLabel, profile.socialPlatform === platform && styles.selectedPlatformLabel]}>
                          {platform}
                        </Text>
                        {profile.socialPlatform === platform
                          ? <Ionicons name="checkmark" size={17} color={colors.primary} />
                          : null}
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>

              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              {saved ? <Text accessibilityLiveRegion="polite" style={styles.success}>Profile changes saved.</Text> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saveDisabled, busy: saving }}
                disabled={saveDisabled}
                onPress={() => void saveChanges()}
                style={({ pressed }) => [
                  styles.saveButton,
                  saveDisabled && styles.saveButtonDisabled,
                  pressed && !saveDisabled && styles.pressed,
                ]}
              >
                {saving
                  ? <ActivityIndicator color={colors.white} />
                  : <><Ionicons name="checkmark" size={18} color={saveDisabled ? colors.textMuted : colors.white} /><Text style={[styles.saveLabel, saveDisabled && styles.saveLabelDisabled]}>Save changes</Text></>}
              </Pressable>
            </View>

            <View style={styles.classmatesSection}>
              <View style={styles.classmatesHeading}>
                <View>
                  <Text style={styles.classmatesTitle}>My Classmates</Text>
                  <Text style={styles.helper}>{friends.length} study {friends.length === 1 ? 'partner' : 'partners'}</Text>
                </View>
                <View style={styles.countBadge}><Text style={styles.countLabel}>{friends.length}</Text></View>
              </View>
              {loading ? (
                <View style={styles.loadingRow}><ActivityIndicator color={colors.primary} /><Text style={styles.helper}>Loading classmates…</Text></View>
              ) : friends.length ? (
                <View style={styles.friendList}>
                  {friends.map((friend) => (
                    <View key={friend.userId} style={styles.friendCard}>
                      <SocialAvatar uri={friend.avatarUrl} name={friend.username} size={48} style={styles.friendAvatar} />
                      <View style={styles.friendInfo}>
                        <Text style={styles.friendUsername} numberOfLines={1}>@{friend.username}</Text>
                        <Text style={styles.friendInterests} numberOfLines={1}>
                          {friend.interests.join(' · ') || 'No interests added'}
                        </Text>
                        {friend.socialProfile?.handle ? (
                          <View style={styles.friendSocial}>
                            <Ionicons name="at" size={14} color={colors.primary} />
                            <Text style={styles.friendSocialText} numberOfLines={1}>
                              {friend.socialProfile.platform} · {friend.socialProfile.handle}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove @${friend.username} from your classmates`}
                        accessibilityState={{ busy: removingFriendId === friend.userId }}
                        disabled={removingFriendId !== null}
                        onPress={() => confirmRemoveFriend(friend)}
                        hitSlop={8}
                        style={({ pressed }) => [
                          styles.removeFriendButton,
                          removingFriendId !== null && styles.disabled,
                          pressed && removingFriendId === null && styles.pressed,
                        ]}
                      >
                        {removingFriendId === friend.userId
                          ? <ActivityIndicator size="small" color={colors.error} />
                          : <Ionicons name="person-remove-outline" size={18} color={colors.error} />}
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyFriends}>
                  <View style={styles.emptyIcon}><Ionicons name="people-outline" size={22} color={colors.primary} /></View>
                  <Text style={styles.emptyTitle}>Your study circle starts here</Text>
                  <Text style={styles.helper}>Find people by username in Social and add classmates.</Text>
                  <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/social')} style={styles.findButton}>
                    <Text style={styles.findButtonLabel}>Find people</Text>
                    <Ionicons name="arrow-forward" size={15} color={colors.primary} />
                  </Pressable>
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  headerCopy: { gap: 2 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  title: { ...typography.h3, color: colors.text },
  studentHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.primaryTint,
  },
  avatarText: { color: colors.primary, fontSize: 21, fontWeight: '900' },
  heroContent: { flex: 1, minWidth: 0, gap: 3 },
  heroNameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  heroName: { color: colors.text, fontSize: 17, fontWeight: '800', maxWidth: 150 },
  aspiringBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.primaryTint },
  aspiringBadgeText: { color: colors.primary, fontSize: 9, fontWeight: '800' },
  heroHandle: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  heroTarget: { color: colors.textSecondary, fontSize: 11 },
  heroStats: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroStat: { flex: 1, alignItems: 'center', gap: 3 },
  heroStatValue: { color: colors.text, fontSize: 16, fontWeight: '900' },
  heroStatLabel: { color: colors.textSecondary, fontSize: 10 },
  heroStatDivider: { width: 1, height: 32, backgroundColor: colors.border },
  signOutButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto', paddingHorizontal: spacing.sm, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorSoft },
  signOutLabel: { color: colors.error, fontSize: 12, fontWeight: '700' },
  card: { gap: spacing.md, padding: spacing.md, borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: colors.text, shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconBox: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primaryTint },
  headingCopy: { flex: 1, gap: 3 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  helper: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  usernameInput: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  usernamePrefix: { color: colors.primary, fontSize: 16, fontWeight: '800' },
  inputText: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15 },
  interestSection: { gap: spacing.sm },
  fieldLabel: { color: colors.text, fontSize: 13, fontWeight: '700' },
  socialRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  socialInputWrap: { minHeight: 48, flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  socialTextInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 13 },
  platformButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  platformLabel: { color: colors.text, fontSize: 12, fontWeight: '600' },
  platformOptions: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  platformOption: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, backgroundColor: colors.white },
  platformOptionLabel: { color: colors.text, fontSize: 13 },
  selectedPlatformLabel: { color: colors.primary, fontWeight: '700' },
  saveButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderRadius: 13, backgroundColor: colors.primary },
  saveButtonDisabled: { backgroundColor: colors.neutralSoft },
  saveLabel: { color: colors.white, fontSize: 14, fontWeight: '800' },
  saveLabelDisabled: { color: colors.textMuted },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.6 },
  error: { color: colors.error, fontSize: 12, lineHeight: 17 },
  success: { color: colors.success, fontSize: 12, fontWeight: '700' },
  classmatesSection: { gap: spacing.sm, padding: spacing.md, borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: colors.text, shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  classmatesHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  classmatesTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  countBadge: { minWidth: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.primaryTint },
  countLabel: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  friendList: { gap: spacing.xs },
  friendCard: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 16, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  friendAvatar: { borderWidth: 2, borderColor: colors.primaryTint },
  friendInfo: { flex: 1, minWidth: 0, gap: 3 },
  friendUsername: { color: colors.text, fontSize: 14, fontWeight: '800' },
  friendInterests: { color: colors.textSecondary, fontSize: 11 },
  friendSocial: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  friendSocialText: { flex: 1, color: colors.primary, fontSize: 11, fontWeight: '600' },
  removeFriendButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.errorSoft },
  loadingRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  emptyFriends: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.md },
  emptyIcon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: colors.primaryTint },
  emptyTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  bodyText: { flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  guestNotice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: 16, backgroundColor: colors.primaryTint },
  findButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: spacing.xs },
  findButtonLabel: { color: colors.primary, fontSize: 12, fontWeight: '800' },
});
