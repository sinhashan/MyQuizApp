import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ActivityIndicator,
  AppState,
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
  actOnSocialChallenge,
  createFriendRequest,
  getSocialLeaderboard,
  getSocialProfile,
  listSocialChallenges,
  listSocialRequests,
  searchSocialUsers,
  updateFriendRequest,
} from './api';
import { cacheSocialSearch } from './searchCache';
import { SocialAvatar } from './SocialAvatar';
import type {
  LeaderboardEntry,
  LeaderboardPeriod,
  SocialChallenge,
  SocialProfile,
  SocialRequest,
} from './types';

const periods: { value: LeaderboardPeriod; label: string }[] = [
  { value: 'daily', label: 'Today' },
  { value: 'weekly', label: 'Week' },
  { value: 'monthly', label: 'Month' },
  { value: 'challenges', label: 'Challenges' },
];
type ChallengeFilter = 'all' | 'new' | 'active' | 'waiting';
const challengeFilters: { value: ChallengeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'active', label: 'Active' },
  { value: 'waiting', label: 'Waiting' },
];

function isLeaderboardSection(value: string | string[] | undefined): boolean {
  return (Array.isArray(value) ? value[0] : value) === 'leaderboard';
}

export function SocialScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const leaderboardPage = isLeaderboardSection(params.section);
  const user = useAppSelector((state) => state.auth.user);
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [username, setUsername] = useState('');
  const [requests, setRequests] = useState<SocialRequest[]>([]);
  const [requestQuotaRemaining, setRequestQuotaRemaining] = useState(5);
  const [challenges, setChallenges] = useState<SocialChallenge[]>([]);
  const [challengeFilter, setChallengeFilter] = useState<ChallengeFilter>('all');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [myPoints, setMyPoints] = useState(0);
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const activityRefreshInProgress = useRef(false);
  const hasFocusedSocial = useRef(false);
  const searchRequestInProgress = useRef(false);
  const searchIconScale = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    Animated.spring(searchIconScale, {
      toValue: 1,
      damping: 14,
      stiffness: 180,
      useNativeDriver: true,
    }).start();
  }, [searchIconScale]);

  const loadScreen = useCallback(async (refresh = false) => {
    if (!user || user.isAnonymous) {
      setLoading(false);
      return;
    }
    if (leaderboardPage) return;
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [loadedProfile, loadedRequests, loadedChallenges] = await Promise.all([
        getSocialProfile(),
        listSocialRequests(),
        listSocialChallenges(),
      ]);
      setProfile(loadedProfile);
      setRequests(loadedRequests.requests);
      setRequestQuotaRemaining(loadedRequests.quotaRemaining);
      setChallenges(loadedChallenges);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load Social. Please retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [leaderboardPage, user]);

  useEffect(() => {
    void loadScreen();
  }, [loadScreen]);

  const loadLeaderboard = useCallback(async () => {
    if (!leaderboardPage || !user || user.isAnonymous) return;
    if (leaderboardPage) setLoading(true);
    try {
      const board = await getSocialLeaderboard(period);
      setLeaderboard(board.entries);
      setMyRank(board.myRank);
      setMyPoints(board.myPoints);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load the leaderboard.');
    } finally {
      if (leaderboardPage) setLoading(false);
    }
  }, [leaderboardPage, period, user]);

  const loadLeaderboardRef = useRef(loadLeaderboard);

  useEffect(() => {
    loadLeaderboardRef.current = loadLeaderboard;
  }, [loadLeaderboard]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const refreshActivity = useCallback(async () => {
    if (!user || user.isAnonymous || activityRefreshInProgress.current ||
        AppState.currentState !== 'active') return;
    activityRefreshInProgress.current = true;
    try {
      const [loadedRequests, loadedChallenges] = await Promise.all([
        listSocialRequests(),
        listSocialChallenges(),
      ]);
      setRequests(loadedRequests.requests);
      setRequestQuotaRemaining(loadedRequests.quotaRemaining);
      setChallenges(loadedChallenges);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not refresh Social activity.');
    } finally {
      activityRefreshInProgress.current = false;
    }
  }, [user]);

  useFocusEffect(useCallback(() => {
    if (user?.isAnonymous) return undefined;
    const alreadyFocused = hasFocusedSocial.current;
    hasFocusedSocial.current = true;
    if (leaderboardPage) {
      if (alreadyFocused) void loadLeaderboardRef.current();
      return undefined;
    }
    if (alreadyFocused) {
      void refreshActivity();
      void loadLeaderboardRef.current();
    }
    const timer = setInterval(() => { void refreshActivity(); }, 60_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshActivity();
        void loadLeaderboardRef.current();
      }
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [leaderboardPage, refreshActivity, user?.isAnonymous]));

  const incomingRequests = useMemo(
    () => requests.filter((request) => request.direction === 'incoming'),
    [requests],
  );
  const activeChallenges = useMemo(
    () => challenges.filter((challenge) => ['pending', 'accepted'].includes(challenge.status)),
    [challenges],
  );
  const filteredChallenges = useMemo(() => activeChallenges.filter((challenge) => {
    if (challengeFilter === 'new') return challenge.status === 'pending' && challenge.role === 'recipient';
    if (challengeFilter === 'waiting') return challenge.status === 'pending' && challenge.role === 'sender';
    if (challengeFilter === 'active') return challenge.status === 'accepted';
    return true;
  }), [activeChallenges, challengeFilter]);
  const challengeFilterCounts = useMemo(() => ({
    all: activeChallenges.length,
    new: activeChallenges.filter((challenge) =>
      challenge.status === 'pending' && challenge.role === 'recipient').length,
    active: activeChallenges.filter((challenge) => challenge.status === 'accepted').length,
    waiting: activeChallenges.filter((challenge) =>
      challenge.status === 'pending' && challenge.role === 'sender').length,
  }), [activeChallenges]);
  async function runAction(id: string, action: () => Promise<void>, successMessage: string): Promise<boolean> {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(successMessage);
      await Promise.all([loadScreen(true), loadLeaderboard()]);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The action could not be completed.');
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function search() {
    const searchUsername = username.trim().replace(/^@/, '');
    if (searchUsername.length < 3) {
      setError('Enter at least 3 username characters to search.');
      return;
    }
    if (searchRequestInProgress.current) return;
    setError(null);
    setNotice(null);
    searchRequestInProgress.current = true;
    setSearching(true);
    try {
      const results = await searchSocialUsers({ username: searchUsername, interests: [] });
      cacheSocialSearch(searchUsername, results);
      router.push({ pathname: '/(tabs)/social/matches', params: { username: searchUsername } });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not search for classmates.');
    } finally {
      searchRequestInProgress.current = false;
      setSearching(false);
    }
  }

  if (user?.isAnonymous) {
    return (
      <ScreenWrapper>
        <StatePanel
          title="Social is for signed-in accounts"
          message="Sign in with Google to find classmates and take part in challenges."
        />
      </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            {leaderboardPage ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace('/(tabs)/social')}
                style={styles.backLink}
              >
                <Ionicons name="arrow-back" size={18} color={colors.primary} />
                <Text style={styles.backLabel}>Social</Text>
              </Pressable>
            ) : <Text style={styles.eyebrow}>STUDY TOGETHER</Text>}
            <Text style={styles.title}>{leaderboardPage ? 'Leaderboard' : 'Social'}</Text>
          </View>
          {!leaderboardPage ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open profile"
              onPress={() => router.push('/(tabs)/home/profile')}
              style={styles.profileButton}
            >
              <SocialAvatar uri={profile?.avatarUrl ?? null} name={profile?.username ?? 'Profile'} size={38} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
            void Promise.all([loadScreen(true), loadLeaderboard()]);
          }} tintColor={colors.primary} />}
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <LoadingState />
          ) : leaderboardPage ? (
            <View style={styles.pageBody}>
              <PeriodPicker period={period} onChange={setPeriod} />
              <View style={styles.scoreSummary}>
                <View style={styles.scoreIcon}><Ionicons name="sparkles" size={19} color={colors.primary} /></View>
                <View style={styles.scoreCopy}>
                  <Text style={styles.scoreTitle}>{period === 'challenges' ? 'Your total challenge points' : `Your ${period} points`}</Text>
                  <Text style={styles.scoreHint}>{period === 'challenges'
                    ? `${myRank ? `Rank #${myRank}` : 'Complete a challenge to join the board'} · all-time`
                    : myRank ? `Rank #${myRank}` : 'Keep practicing to join the board'}</Text>
                </View>
                <Text style={styles.scoreValue}>{myPoints}</Text>
              </View>
              {leaderboard.length ? (
                <>
                  <View style={styles.podiumSection}>
                    <Text style={styles.sectionTitle}>Top 3 learners</Text>
                    <Podium entries={leaderboard.slice(0, 3)} />
                  </View>
                  <View style={styles.rankList}>
                    <View style={styles.rankListHeading}>
                      <Text style={styles.sectionTitle}>Top 20</Text>
                      <Text style={styles.helper}>Highest points first</Text>
                    </View>
                    {leaderboard.map((entry) => (
                      <LeaderboardRow key={entry.userId} entry={entry} isMe={entry.userId === user?.id} />
                    ))}
                  </View>
                </>
              ) : (
                <StatePanel title="The board is ready for you" message="Points appear here as you complete practice and challenges." />
              )}
            </View>
          ) : (
            <View style={styles.pageBody}>
              <View style={styles.searchPanel}>
                <View style={styles.panelHeading}>
                  <Animated.View style={[styles.findIllustration, { transform: [{ scale: searchIconScale }] }]}>
                    <View style={styles.findPeopleCircle}><Ionicons name="people" size={22} color={colors.white} /></View>
                    <View style={styles.findSearchBadge}><Ionicons name="search" size={14} color={colors.primary} /></View>
                  </Animated.View>
                  <View style={styles.panelHeadingCopy}>
                    <Text style={styles.panelTitle}>Find My People</Text>
                    <Text style={styles.helper}>Find your study circle by username</Text>
                  </View>
                </View>
                {!profile?.username ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/(tabs)/home/profile')}
                    style={styles.setupBanner}
                  >
                    <Ionicons name="at-circle-outline" size={19} color={colors.primary} />
                    <Text style={styles.setupText}>Set your username in Profile to be discoverable.</Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.primary} />
                  </Pressable>
                ) : null}
                <View style={styles.searchRow}>
                  <View style={styles.searchInputWrap}>
                    <Ionicons name="search-outline" size={19} color={colors.textMuted} />
                    <TextInput
                      accessibilityLabel="Search people by username"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable
                      onChangeText={(value) => {
                        setUsername(value);
                        setError(null);
                      }}
                      onSubmitEditing={() => void search()}
                      placeholder="@username"
                      placeholderTextColor={colors.textMuted}
                      returnKeyType="search"
                      style={styles.searchInput}
                      value={username}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Search"
                    disabled={loading || searching}
                    onPress={() => void search()}
                    style={[styles.searchButton, (loading || searching) && styles.disabled]}
                  >
                  {searching
                    ? <ActivityIndicator size="small" color={colors.white} />
                    : <><Ionicons name="search" size={17} color={colors.white} /><Text style={styles.searchButtonLabel}>Search</Text></>}
                  </Pressable>
                </View>
                <Text style={styles.quotaHint}>{requestQuotaRemaining} of 5 friend requests left today</Text>
                {incomingRequests.length ? (
                  <View style={styles.requestList}>
                    <Text style={styles.sectionTitle}>Friend requests · {incomingRequests.length}</Text>
                    {incomingRequests.map((request) => (
                      <View key={request.id} style={styles.requestCard}>
                        <SocialAvatar uri={request.user.avatarUrl} name={request.user.username} size={38} />
                        <View style={styles.panelHeadingCopy}>
                          <Text style={styles.userName}>@{request.user.username}</Text>
                          <Text style={styles.helper}>Wants to join your classmates</Text>
                        </View>
                        <View style={styles.requestButtons}>
                          <SmallAction label="Accept" busy={busyId === request.id} onPress={() => void runAction(
                            request.id,
                            () => updateFriendRequest(request.id, 'accept'),
                            'You are classmates now.',
                          )} />
                          <Pressable
                            accessibilityRole="button"
                            disabled={busyId === request.id}
                            onPress={() => void runAction(
                              request.id,
                              () => updateFriendRequest(request.id, 'decline'),
                              'Request declined.',
                            )}
                            style={styles.declineAction}
                          >
                            <Text style={styles.declineText}>Decline</Text>
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              <View style={styles.challengeSection}>
                <View style={styles.sectionHeadingRow}>
                  <View>
                    <Text style={styles.panelTitle}>Challenges</Text>
                    <Text style={styles.helper}>Practice with classmates, one question at a time</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/(tabs)/social/history')}
                    style={styles.historyButton}
                  >
                    <Ionicons name="time-outline" size={15} color={colors.primary} />
                    <Text style={styles.historyButtonLabel}>History</Text>
                  </Pressable>
                </View>
                <View accessibilityRole="tablist" style={styles.challengeFilters}>
                  {challengeFilters.map((filter) => (
                    <Pressable
                      accessibilityRole="tab"
                      accessibilityState={{ selected: challengeFilter === filter.value }}
                      key={filter.value}
                      onPress={() => setChallengeFilter(filter.value)}
                      style={[
                        styles.challengeFilter,
                        challengeFilter === filter.value && styles.challengeFilterSelected,
                      ]}
                    >
                      <Text style={[
                        styles.challengeFilterLabel,
                        challengeFilter === filter.value && styles.challengeFilterLabelSelected,
                      ]}>
                        {filter.label} ({challengeFilterCounts[filter.value]})
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {filteredChallenges.length ? (
                  <View style={styles.challengeList}>
                    {filteredChallenges.map((challenge) => (
                      <ChallengeCard
                        key={challenge.id}
                        challenge={challenge}
                        busy={busyId === challenge.id}
                        onAction={(action) => void runAction(
                          challenge.id,
                          async () => { await actOnSocialChallenge(challenge.id, action); },
                          action === 'accept' ? 'Challenge accepted.' : action === 'decline' ? 'Challenge declined.' : 'Challenge cancelled.',
                        )}
                        onOpen={() => router.push(`/(tabs)/social/challenge/${encodeURIComponent(challenge.id)}`)}
                      />
                    ))}
                  </View>
                ) : activeChallenges.length ? (
                  <View style={styles.emptyChallenges}>
                    <View style={styles.emptyChallengeIcon}><Ionicons name="filter-outline" size={21} color={colors.primary} /></View>
                    <Text style={styles.emptyChallengeTitle}>Nothing in this filter</Text>
                    <Text style={styles.helper}>Try another challenge category.</Text>
                  </View>
                ) : (
                  <View style={styles.emptyChallenges}>
                    <View style={styles.emptyChallengeIcon}><Ionicons name="flash-outline" size={21} color={colors.primary} /></View>
                    <Text style={styles.emptyChallengeTitle}>No challenges yet</Text>
                    <Text style={styles.helper}>Challenge a friend from any Practice question. Incoming and sent challenges show here.</Text>
                  </View>
                )}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open leaderboard"
                onPress={() => router.push('/(tabs)/social?section=leaderboard')}
                style={({ pressed }) => [styles.leaderboardPreview, pressed && styles.leaderboardPressed]}
              >
                <View style={styles.leaderboardIcon}>
                  <Ionicons name="trophy" size={22} color={colors.primary} />
                </View>
                <View style={styles.panelHeadingCopy}>
                  <Text style={styles.panelTitle}>Leaderboard</Text>
                  <Text style={styles.helper}>Top learners · Tap to see the rankings</Text>
                </View>
                <View style={styles.openBoardButton}>
                  <Ionicons name="arrow-forward" size={18} color={colors.primary} />
                </View>
              </Pressable>
            </View>
          )}

          {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </View>
    </ScreenWrapper>
  );
}

function PeriodPicker({
  period,
  onChange,
}: {
  period: LeaderboardPeriod;
  onChange: (value: LeaderboardPeriod) => void;
}) {
  return (
    <View style={styles.periodPicker}>
      {periods.map((item) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: period === item.value }}
          key={item.value}
          onPress={() => onChange(item.value)}
          style={[styles.periodButton, period === item.value && styles.periodButtonSelected]}
        >
          <Text style={[styles.periodLabel, period === item.value && styles.periodLabelSelected]}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function SmallAction({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={[styles.smallAction, busy && styles.disabled]}>
      {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.smallActionLabel}>{label}</Text>}
    </Pressable>
  );
}

function ChallengeCard({
  challenge,
  busy,
  onAction,
  onOpen,
}: {
  challenge: SocialChallenge;
  busy: boolean;
  onAction: (action: 'accept' | 'decline' | 'cancel') => void;
  onOpen: () => void;
}) {
  const incoming = challenge.status === 'pending' && challenge.role === 'recipient';
  const waiting = challenge.status === 'pending' && challenge.role === 'sender';
  return (
    <View style={[styles.challengeCard, incoming && styles.incomingChallengeCard]}>
      <View style={styles.challengeCardHeader}>
        <View style={[styles.challengeIcon, incoming && styles.incomingChallengeIcon]}>
          <Ionicons name={incoming ? 'flash' : 'flash-outline'} size={18} color={colors.primary} />
        </View>
        <View style={styles.panelHeadingCopy}>
          <Text style={styles.challengeTitle} numberOfLines={1}>{challenge.title || 'Practice question'}</Text>
          <Text style={styles.challengeSource} numberOfLines={1}>{challenge.sourceLabel}</Text>
        </View>
        <View style={[styles.statusPill, challenge.status === 'accepted' && styles.acceptedPill]}>
          <Text style={[styles.statusText, challenge.status === 'accepted' && styles.acceptedText]}>
            {incoming ? 'New' : challenge.status}
          </Text>
        </View>
      </View>
      <View style={styles.challengeDetail}>
        <Ionicons name="person-circle-outline" size={17} color={colors.textSecondary} />
        <Text style={styles.challengeDetailText}>
          {incoming ? `@${challenge.opponent.username} challenged you` : waiting
            ? `Waiting for @${challenge.opponent.username}`
            : `With @${challenge.opponent.username}`}
        </Text>
        <View style={styles.questionCount}>
          <Ionicons name="document-text-outline" size={13} color={colors.primary} />
          <Text style={styles.questionCountText}>1 question</Text>
        </View>
      </View>
      {incoming ? (
        <View style={styles.challengeActionRow}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onAction('decline')} style={styles.declineButton}>
            <Text style={styles.declineButtonText}>Decline</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onAction('accept')} style={[styles.acceptButton, busy && styles.disabled]}>
            {busy ? <ActivityIndicator size="small" color={colors.white} /> : <><Ionicons name="checkmark" size={16} color={colors.white} /><Text style={styles.acceptButtonText}>Accept challenge</Text></>}
          </Pressable>
        </View>
      ) : waiting ? (
        <View style={styles.waitingRow}>
          <View style={styles.waitingCopy}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.waitingText}>Waiting for acceptance</Text>
          </View>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onAction('cancel')} style={styles.cancelAction}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={onOpen} style={styles.openChallengeButton}>
          <Text style={styles.openChallengeText}>{challenge.submittedByMe ? 'View challenge' : 'Open question'}</Text>
          <Ionicons name="arrow-forward" size={16} color={colors.white} />
        </Pressable>
      )}
    </View>
  );
}

function Podium({ entries }: { entries: LeaderboardEntry[] }) {
  if (!entries.length) return null;
  const ordered = [entries[1], entries[0], entries[2]].filter((entry): entry is LeaderboardEntry => Boolean(entry));
  return (
    <View style={styles.podium}>
      {ordered.map((entry) => (
        <View key={entry.userId} style={[styles.podiumSlot, entry.rank === 1 && styles.winnerSlot]}>
          <View style={[styles.podiumAvatar, entry.rank === 1 && styles.winnerAvatar, entry.rank === 2 && styles.secondAvatar, entry.rank === 3 && styles.thirdAvatar]}>
            <SocialAvatar uri={entry.avatarUrl} name={entry.username} size={entry.rank === 1 ? 52 : 39} />
            <View style={[styles.medal, entry.rank === 1 && styles.goldMedal, entry.rank === 2 && styles.silverMedal, entry.rank === 3 && styles.bronzeMedal]}>
              <Text style={styles.medalText}>{entry.rank}</Text>
            </View>
          </View>
          <Text style={styles.podiumName} numberOfLines={1}>@{entry.username}</Text>
          <Text style={styles.podiumPoints}>{entry.points} pts</Text>
          <View style={[styles.podiumBase, entry.rank === 1 && styles.firstBase, entry.rank === 2 && styles.secondBase, entry.rank === 3 && styles.thirdBase]}>
            <Text style={styles.podiumRank}>#{entry.rank}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function LeaderboardRow({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  return (
    <View style={[styles.rankRow, isMe && styles.myRankRow]}>
      <Text style={[styles.rankValue, entry.rank <= 3 && styles.topRankValue]}>{entry.rank.toString().padStart(2, '0')}</Text>
      <SocialAvatar uri={entry.avatarUrl} name={entry.username} size={36} style={styles.rowAvatar} />
      <View style={styles.panelHeadingCopy}>
        <Text style={styles.userName} numberOfLines={1}>@{entry.username}{isMe ? ' · You' : ''}</Text>
      </View>
      <Text style={styles.rowPoints}>{entry.points} pts</Text>
    </View>
  );
}

function LoadingState() {
  return (
    <View style={styles.loadingState}>
      <View style={styles.skeletonSearch} />
      <View style={styles.skeletonChallenge} />
      <View style={styles.skeletonBoard} />
    </View>
  );
}

function StatePanel({ title, message }: { title: string; message: string }) {
  return (
    <View style={styles.statePanel}>
      <View style={styles.emptyChallengeIcon}><Ionicons name="people-outline" size={22} color={colors.primary} /></View>
      <Text style={styles.emptyChallengeTitle}>{title}</Text>
      <Text style={styles.emptyMessage}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.xs },
  headerCopy: { gap: 2 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 25, fontWeight: '900' },
  profileButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primaryTint },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingBottom: 2 },
  backLabel: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  content: { flexGrow: 1, gap: spacing.md, paddingBottom: spacing.xl },
  pageBody: { flex: 1, gap: spacing.md },
  searchPanel: { gap: spacing.sm, padding: spacing.md, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, shadowColor: colors.text, shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  panelHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  findIllustration: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.primaryLight },
  findPeopleCircle: { width: 35, height: 35, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.primary },
  findSearchBadge: { position: 'absolute', right: -3, bottom: -3, width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.primaryLight },
  panelHeadingCopy: { flex: 1, minWidth: 0, gap: 3 },
  panelTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  helper: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  setupBanner: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm, borderRadius: 11, backgroundColor: colors.primaryTint },
  setupText: { flex: 1, color: colors.primary, fontSize: 11, fontWeight: '600' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  searchInputWrap: { minHeight: 48, flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14 },
  searchButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: spacing.md, borderRadius: 13, backgroundColor: colors.primary },
  searchButtonLabel: { color: colors.white, fontSize: 12, fontWeight: '800' },
  quotaHint: { color: colors.textMuted, fontSize: 10 },
  sectionTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  userCard: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.xs, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  userAvatar: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: colors.primaryTint },
  avatarInitial: { color: colors.primary, fontSize: 14, fontWeight: '900' },
  userName: { color: colors.text, fontSize: 12, fontWeight: '800' },
  socialHint: { color: colors.primary, fontSize: 10, fontWeight: '600' },
  smallAction: { minWidth: 68, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: 11, backgroundColor: colors.primary },
  smallActionLabel: { color: colors.white, fontSize: 10, fontWeight: '800' },
  relationship: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', paddingHorizontal: spacing.xs },
  requestList: { gap: spacing.xs, paddingTop: spacing.xs },
  requestCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.xs, borderRadius: 12, backgroundColor: colors.white },
  requestAvatar: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.primaryTint },
  requestButtons: { alignItems: 'flex-end', gap: 2 },
  declineAction: { minHeight: 40, minWidth: 56, alignItems: 'center', justifyContent: 'center' },
  declineText: { color: colors.error, fontSize: 10, fontWeight: '700', padding: 3 },
  challengeSection: { flex: 1, gap: spacing.sm, minHeight: 230, padding: spacing.md, borderRadius: 22, backgroundColor: colors.primaryTint, borderWidth: 1, borderColor: colors.primaryTint },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  challengeFilters: { flexDirection: 'row', gap: 3, padding: 4, borderRadius: 13, backgroundColor: colors.neutralSoft },
  challengeFilter: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderRadius: 10 },
  challengeFilterSelected: { backgroundColor: colors.white },
  challengeFilterLabel: { color: colors.textSecondary, fontSize: 9, fontWeight: '700' },
  challengeFilterLabelSelected: { color: colors.primary },
  historyButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: spacing.sm, borderRadius: 11, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.primaryTint },
  historyButtonLabel: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  challengeList: { gap: spacing.xs },
  challengeCard: { gap: spacing.xs, padding: spacing.sm, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  incomingChallengeCard: { borderColor: colors.primaryTint, backgroundColor: colors.white },
  challengeCardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  challengeIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.background },
  incomingChallengeIcon: { backgroundColor: colors.primaryTint },
  challengeTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  challengeSource: { color: colors.textSecondary, fontSize: 10 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: colors.warningTint },
  statusText: { color: colors.warningDeep, fontSize: 9, fontWeight: '800', textTransform: 'capitalize' },
  acceptedPill: { backgroundColor: colors.successTint },
  acceptedText: { color: colors.successDark },
  challengeDetail: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  challengeDetailText: { flex: 1, color: colors.textSecondary, fontSize: 10 },
  questionCount: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.primaryTint },
  questionCountText: { color: colors.primary, fontSize: 9, fontWeight: '700' },
  challengeActionRow: { flexDirection: 'row', gap: spacing.xs, paddingTop: 2 },
  declineButton: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  declineButtonText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  acceptButton: { minHeight: 44, flex: 1.5, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 11, backgroundColor: colors.primary },
  acceptButtonText: { color: colors.white, fontSize: 11, fontWeight: '800' },
  waitingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2 },
  waitingCopy: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  waitingText: { color: colors.textSecondary, fontSize: 10, fontWeight: '600' },
  cancelText: { color: colors.error, fontSize: 10, fontWeight: '700', padding: 4 },
  cancelAction: { minHeight: 40, minWidth: 56, alignItems: 'center', justifyContent: 'center' },
  openChallengeButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 11, backgroundColor: colors.primary },
  openChallengeText: { color: colors.white, fontSize: 11, fontWeight: '800' },
  emptyChallenges: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.md },
  emptyChallengeIcon: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: colors.primaryTint },
  emptyChallengeTitle: { color: colors.text, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  emptyMessage: { maxWidth: 280, color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  leaderboardPreview: { width: '100%', minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: 22, borderWidth: 1, borderColor: colors.primaryTint, backgroundColor: colors.surface, shadowColor: colors.text, shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } },
  leaderboardPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  leaderboardIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.primaryTint },
  openBoardButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primaryTint },
  periodPicker: { flexDirection: 'row', gap: 3, padding: 4, borderRadius: 13, backgroundColor: colors.neutralSoft },
  periodButton: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderRadius: 10 },
  periodButtonSelected: { backgroundColor: colors.white, shadowColor: colors.text, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  periodLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  periodLabelSelected: { color: colors.primary },
  podium: { minHeight: 145, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: spacing.xs, paddingTop: spacing.sm },
  podiumSlot: { flex: 1, alignItems: 'center', gap: 4 },
  winnerSlot: { marginBottom: 8 },
  podiumAvatar: { width: 47, height: 47, alignItems: 'center', justifyContent: 'center', position: 'relative', borderRadius: 24, borderWidth: 3, borderColor: colors.neutralBorder, backgroundColor: colors.neutralTint },
  winnerAvatar: { width: 60, height: 60, borderColor: colors.warning, backgroundColor: colors.warningTint },
  secondAvatar: { borderColor: colors.textMuted },
  thirdAvatar: { borderColor: colors.warningDark, backgroundColor: colors.warningTint },
  medal: { position: 'absolute', right: -4, bottom: -4, width: 19, height: 19, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.neutralBorder, borderWidth: 2, borderColor: colors.white },
  goldMedal: { backgroundColor: colors.warning },
  silverMedal: { backgroundColor: colors.textMuted },
  bronzeMedal: { backgroundColor: colors.warningDark },
  medalText: { color: colors.white, fontSize: 9, fontWeight: '900' },
  podiumName: { maxWidth: '100%', color: colors.text, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  podiumPoints: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  podiumBase: { width: '100%', minHeight: 30, alignItems: 'center', justifyContent: 'center', borderTopLeftRadius: 9, borderTopRightRadius: 9, backgroundColor: colors.border },
  firstBase: { minHeight: 46, backgroundColor: colors.warningBorder },
  secondBase: { minHeight: 35, backgroundColor: colors.neutralBorder },
  thirdBase: { minHeight: 28, backgroundColor: colors.warningBorder },
  podiumRank: { color: colors.text, fontSize: 11, fontWeight: '900' },
  scoreSummary: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: 17, backgroundColor: colors.primaryTint },
  scoreIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.white },
  scoreCopy: { flex: 1, gap: 3 },
  scoreTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  scoreHint: { color: colors.textSecondary, fontSize: 10 },
  scoreValue: { color: colors.primary, fontSize: 24, fontWeight: '900' },
  podiumSection: { gap: spacing.xs, padding: spacing.md, borderRadius: 20, backgroundColor: colors.primaryTint, borderWidth: 1, borderColor: colors.primaryTint },
  rankList: { gap: spacing.xs },
  rankListHeading: { gap: 3, paddingBottom: spacing.xs },
  rankRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  myRankRow: { borderColor: colors.primaryTint, backgroundColor: colors.primaryTint },
  rankValue: { width: 28, color: colors.textSecondary, fontSize: 12, fontWeight: '900' },
  topRankValue: { color: colors.warningDark },
  rowAvatar: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.primaryTint },
  rowPoints: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  statePanel: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  loadingState: { flex: 1, gap: spacing.md, paddingTop: spacing.sm },
  skeletonSearch: { minHeight: 170, borderRadius: 18, backgroundColor: colors.neutralSoft },
  skeletonChallenge: { minHeight: 180, borderRadius: 18, backgroundColor: colors.neutralSoft },
  skeletonBoard: { minHeight: 140, borderRadius: 18, backgroundColor: colors.neutralSoft },
  notice: { color: colors.success, textAlign: 'center', fontWeight: '700', fontSize: 12 },
  error: { color: colors.error, textAlign: 'center', fontSize: 12 },
  disabled: { opacity: 0.55 },
});
