import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useAppSelector } from '../../redux/hooks';
import { colors, spacing } from '../../theme';
import {
  createFriendRequest,
  getSocialProfile,
  listSocialRequests,
  searchSocialUsers,
  updateFriendRequest,
} from './api';
import { SocialAvatar } from './SocialAvatar';
import { consumeSocialSearch } from './searchCache';
import type { SocialProfile, SocialRequest, SocialUser } from './types';

export function SocialMatchesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ username?: string }>();
  const rawUsername = Array.isArray(params.username) ? params.username[0] : params.username ?? '';
  const [query, setQuery] = useState(rawUsername.trim().replace(/^@/, ''));
  const [searchInput, setSearchInput] = useState(rawUsername.trim().replace(/^@/, ''));
  const [matches, setMatches] = useState<SocialUser[]>([]);
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [requests, setRequests] = useState<SocialRequest[]>([]);
  const [quotaRemaining, setQuotaRemaining] = useState(5);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const user = useAppSelector((state) => state.auth.user);
  const loadingRef = useRef(false);

  const load = useCallback(async (refresh = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const cachedResults = consumeSocialSearch(query);
      const [results, currentProfile, requestList] = await Promise.all([
        cachedResults
          ? Promise.resolve(cachedResults)
          : searchSocialUsers({ username: query, interests: [] }),
        getSocialProfile(),
        listSocialRequests(),
      ]);
      setMatches(results);
      setProfile(currentProfile);
      setRequests(requestList.requests);
      setQuotaRemaining(requestList.quotaRemaining);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load matching classmates.');
    } finally {
      loadingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [query]);

  useEffect(() => {
    const nextQuery = rawUsername.trim().replace(/^@/, '');
    setQuery(nextQuery);
    setSearchInput(nextQuery);
  }, [rawUsername]);

  useEffect(() => {
    if (query.length < 3) {
      setLoading(false);
      setError('Enter at least 3 username characters to search.');
      return;
    }
    void load();
  }, [load, query]);

  function submitSearch() {
    const normalized = searchInput.trim().replace(/^@/, '');
    if (normalized.length < 3) {
      setError('Enter at least 3 username characters to search.');
      return;
    }
    setError(null);
    if (normalized === query) {
      void load();
    } else {
      setQuery(normalized);
      setLoading(true);
    }
  }

  async function sendRequest(match: SocialUser) {
    setBusyId(match.userId);
    setError(null);
    try {
      await createFriendRequest(match.username);
      setMatches((current) => current.map((item) =>
        item.userId === match.userId ? { ...item, relationship: 'outgoing' } : item));
      setQuotaRemaining((remaining) => Math.max(0, remaining - 1));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send friend request.');
    } finally {
      setBusyId(null);
    }
  }

  async function acceptRequest(match: SocialUser) {
    const requestId = match.requestId;
    if (!requestId) return;
    setBusyId(match.userId);
    setError(null);
    try {
      await updateFriendRequest(requestId, 'accept');
      setMatches((current) => current.map((item) =>
        item.userId === match.userId ? { ...item, relationship: 'friend' } : item));
      setRequests((current) => current.filter((request) => request.id !== requestId));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not accept friend request.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to Find My People" onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>STUDY TOGETHER</Text>
            <Text style={styles.title}>Your Matches</Text>
          </View>
          <View style={styles.headerIcon}><Ionicons name="people" size={19} color={colors.primary} /></View>
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.matchBanner}>
            <View style={styles.bannerIllustration}>
              <View style={styles.peopleIcon}><Ionicons name="people" size={25} color={colors.white} /></View>
              <View style={styles.searchIcon}><Ionicons name="search" size={18} color={colors.primary} /></View>
            </View>
            <View style={styles.bannerCopy}>
              <Text style={styles.bannerTitle}>{loading ? 'Finding your people…' : matches.length ? "You've been matched!" : 'Find My People'}</Text>
              <Text style={styles.bannerSubtitle}>Username starts with @{query}</Text>
            </View>
          </View>

          <View style={styles.matchSearchRow}>
            <View style={styles.matchSearchInput}>
              <Ionicons name="search-outline" size={18} color={colors.textMuted} />
              <TextInput
                accessibilityLabel="Search usernames"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
                onChangeText={setSearchInput}
                onSubmitEditing={submitSearch}
                placeholder="@username"
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                style={styles.matchSearchText}
                value={searchInput}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={submitSearch}
              style={[styles.matchSearchButton, loading && styles.disabled]}
            >
              {loading
                ? <ActivityIndicator size="small" color={colors.white} />
                : <><Ionicons name="search" size={16} color={colors.white} /><Text style={styles.actionLabel}>Search</Text></>}
            </Pressable>
          </View>

          <View style={styles.resultHeader}>
            <View>
              <Text style={styles.sectionTitle}>People found</Text>
              <Text style={styles.helper}>Up to 10 classmates · {quotaRemaining}/5 requests left today</Text>
            </View>
            <View style={styles.count}><Text style={styles.countText}>{matches.length}</Text></View>
          </View>

          {loading ? (
            <View style={styles.state}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.helper}>Searching usernames…</Text></View>
          ) : error && matches.length === 0 ? (
            <View style={styles.state}>
              <Text style={styles.error}>{error}</Text>
              <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.retryButton}><Text style={styles.retryLabel}>Try again</Text></Pressable>
            </View>
          ) : matches.length ? (
            <View style={styles.peopleList}>
              {matches.map((match) => {
                const busy = busyId === match.userId;
                const canRequest = Boolean(profile?.username) && match.relationship === 'none' && quotaRemaining > 0;
                return (
                  <View key={match.userId} style={styles.personCard}>
                    <SocialAvatar uri={match.avatarUrl} name={match.username} size={48} style={styles.personAvatar} />
                    <View style={styles.personInfo}>
                      <Text numberOfLines={1} style={styles.personName}>@{match.username}</Text>
                      <Text numberOfLines={2} style={styles.interests}>{match.interests.join(' · ') || 'Study partner'}</Text>
                      <Text style={styles.location}>Ready to learn together</Text>
                    </View>
                    {match.relationship === 'incoming' && match.requestId ? (
                      <ActionButton label="Accept" busy={busy} onPress={() => void acceptRequest(match)} />
                    ) : match.relationship === 'none' ? (
                      <ActionButton
                        label={canRequest ? 'Connect' : quotaRemaining === 0 ? 'Limit' : 'Set profile'}
                        busy={busy}
                        disabled={!canRequest}
                        onPress={() => void sendRequest(match)}
                      />
                    ) : (
                      <Text style={styles.relationship}>
                        {match.relationship === 'friend' ? 'Classmates' : 'Request sent'}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}><Ionicons name="search-outline" size={23} color={colors.primary} /></View>
              <Text style={styles.emptyTitle}>No classmates found</Text>
              <Text style={styles.helper}>Try another username prefix. For example, “saga” finds usernames beginning with “saga”.</Text>
            </View>
          )}
          {error && matches.length ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {requests.length ? <Text style={styles.helper}>Your incoming requests are also available on the Social screen.</Text> : null}
          {!user || user.isAnonymous ? <Text style={styles.error}>Sign in to connect with classmates.</Text> : null}
        </ScrollView>
      </View>
    </ScreenWrapper>
  );
}

function ActionButton({
  label,
  busy,
  disabled = false,
  onPress,
}: {
  label: string;
  busy: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={onPress} style={[styles.actionButton, (busy || disabled) && styles.disabled]}>
      {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.actionLabel}>{label}</Text>}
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
  headerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primaryTint },
  content: { flexGrow: 1, gap: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.xl },
  matchBanner: { minHeight: 116, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: 20, backgroundColor: colors.primaryLight },
  matchSearchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  matchSearchInput: { minHeight: 48, flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  matchSearchText: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14 },
  matchSearchButton: { minHeight: 48, minWidth: 96, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: spacing.md, borderRadius: 14, backgroundColor: colors.primary },
  bannerIllustration: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 38, backgroundColor: colors.primaryLight },
  peopleIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: colors.primary },
  searchIcon: { position: 'absolute', right: 2, bottom: 1, width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.white, borderWidth: 3, borderColor: colors.primaryLight },
  bannerCopy: { flex: 1, gap: 6 },
  bannerTitle: { color: colors.white, fontSize: 18, fontWeight: '900' },
  bannerSubtitle: { color: colors.primaryTint, fontSize: 11 },
  resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  helper: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  count: { minWidth: 29, height: 29, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.primaryTint },
  countText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
  peopleList: { gap: spacing.sm },
  personCard: { minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  personAvatar: { borderWidth: 2, borderColor: colors.border },
  personInfo: { flex: 1, minWidth: 0, gap: 3 },
  personName: { color: colors.text, fontSize: 13, fontWeight: '800' },
  interests: { color: colors.primary, fontSize: 10, fontWeight: '700' },
  location: { color: colors.textMuted, fontSize: 9 },
  actionButton: { minWidth: 68, minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: 11, backgroundColor: colors.primary },
  actionLabel: { color: colors.white, fontSize: 10, fontWeight: '800' },
  disabled: { opacity: 0.55 },
  relationship: { color: colors.textSecondary, fontSize: 9, fontWeight: '800' },
  empty: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  emptyIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.primaryTint },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  state: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  retryButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 10, backgroundColor: colors.primary },
  retryLabel: { color: colors.white, fontSize: 11, fontWeight: '800' },
  error: { color: colors.error, fontSize: 11, textAlign: 'center' },
});
