import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import RenderHTML from 'react-native-render-html';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../components/ScreenWrapper';
import { ContentImage } from '../../components/ContentImage';
import { QuestionText } from '../../components/QuestionText';
import { useAppSelector } from '../../redux/hooks';
import { SocialAvatar } from './SocialAvatar';
import { getSocialChallenge, actOnSocialChallenge, submitSocialChallenge } from './api';
import type { SocialChallenge } from './types';
import { colors, spacing } from '../../theme';
import type { QuestionRecord } from '../../types/exam.types';
import { getQuestionContent } from '../../utils/question-content';

export function SocialChallengeScreen() {
  const router = useRouter();
  const { id: routeId } = useLocalSearchParams<{ id?: string }>();
  const challengeId = Array.isArray(routeId) ? routeId[0] : routeId ?? '';
  const { width } = useWindowDimensions();
  const userId = useAppSelector((state) => state.auth.user?.id);
  const [challenge, setChallenge] = useState<SocialChallenge | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [now, setNow] = useState(Date.now());
  const refreshInProgress = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void getSocialChallenge(challengeId)
      .then((result) => {
        if (active) setChallenge(result);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Could not load this challenge.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [challengeId]);

  useEffect(() => {
    if (challenge?.status !== 'accepted' || challenge.submittedByMe) return undefined;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [challenge?.id, challenge?.status, challenge?.submittedByMe]);

  useEffect(() => {
    if (challenge?.status !== 'accepted') return undefined;
    const challengeId = challenge.id;
    let active = true;
    async function refresh() {
      if (!active || AppState.currentState !== 'active' || refreshInProgress.current) return;
      refreshInProgress.current = true;
      try {
        const latest = await getSocialChallenge(challengeId);
        if (active) {
          setChallenge(latest);
          setError(null);
        }
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : 'Could not refresh this challenge.');
      } finally {
        refreshInProgress.current = false;
      }
    }
    const timer = setInterval(() => { void refresh(); }, 30_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      active = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [challenge?.id, challenge?.status]);

  const question = challenge?.question;
  const ncertHtml = question && typeof question.question_html === 'string'
    ? question.question_html
    : null;
  const content = useMemo(() => question && !ncertHtml
    ? getQuestionContent(question as QuestionRecord)
    : null, [ncertHtml, question]);
  const isMultiSelect = /multiple|multi-select|msq/i.test(content?.type ?? '');
  const selectedOptions = answer.split(/[,\s]+/).filter(Boolean);

  async function runAction(action: 'accept' | 'decline' | 'cancel') {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      setChallenge(await actOnSocialChallenge(challenge.id, action));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The challenge could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  async function submitAnswer() {
    if (remaining <= 0) {
      setError('The challenge timer has expired.');
      return;
    }
    if (!challenge || !answer.trim()) {
      setError('Enter your answer before submitting.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setChallenge(await submitSocialChallenge(challenge.id, answer.trim()));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Your answer could not be submitted.');
    } finally {
      setBusy(false);
    }
  }

  const deadlineAt = challenge?.deadlineAt ? Date.parse(challenge.deadlineAt) : Number.NaN;
  const remaining = Number.isFinite(deadlineAt)
    ? Math.max(0, Math.ceil((deadlineAt - now) / 1000))
    : 0;
  const timer = `${Math.floor(remaining / 60).toString().padStart(2, '0')}:${(remaining % 60).toString().padStart(2, '0')}`;

  if (loading) {
    return <ScreenWrapper><View style={styles.state}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.muted}>Loading challenge…</Text></View></ScreenWrapper>;
  }
  if (!challenge) {
    return <ScreenWrapper><View style={styles.state}><Text style={styles.error}>{error ?? 'Challenge not found.'}</Text><PrimaryButton label="Back to Social" onPress={() => router.replace('/(tabs)/social')} /></View></ScreenWrapper>;
  }

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to Social" onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={21} color={colors.text} />
          </Pressable>
          <View style={styles.headingCopy}>
            <Text style={styles.eyebrow}>FRIEND CHALLENGE</Text>
            <Text style={styles.title} numberOfLines={1}>{challenge.title || 'Practice question'}</Text>
          </View>
          <Text style={styles.status}>{challenge.status}</Text>
        </View>

        <ScrollView
          style={styles.mainScroll}
          contentContainerStyle={styles.mainContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        {challenge.status === 'pending' ? (
          <View style={styles.statusCard}>
            <View style={styles.statusIcon}><Ionicons name="hourglass-outline" size={23} color={colors.primary} /></View>
            <Text style={styles.cardTitle}>{challenge.role === 'sender' ? 'Waiting for your friend' : `@${challenge.opponent.username} challenged you`}</Text>
            <Text style={styles.muted}>This challenge stays saved in Social if you leave this screen.</Text>
            {challenge.role === 'recipient' ? (
              <View style={styles.actions}>
                <PrimaryButton label="Accept challenge" busy={busy} onPress={() => void runAction('accept')} />
                <Pressable accessibilityRole="button" disabled={busy} onPress={() => void runAction('decline')}><Text style={styles.decline}>Decline</Text></Pressable>
              </View>
            ) : <Pressable accessibilityRole="button" disabled={busy} onPress={() => void runAction('cancel')}><Text style={styles.decline}>Cancel challenge</Text></Pressable>}
          </View>
        ) : challenge.status === 'declined' || challenge.status === 'cancelled' || challenge.status === 'expired' ? (
          <View style={styles.statusCard}>
            <Text style={styles.cardTitle}>Challenge {challenge.status}</Text>
            <Text style={styles.muted}>You can find other challenges in Social.</Text>
            <PrimaryButton label="Back to Social" onPress={() => router.replace('/(tabs)/social')} />
          </View>
        ) : (
          <>
            <View style={styles.duelBanner}>
              <View style={styles.duelPlayers}>
                <DuelPlayer
                  name={challenge.role === 'sender' ? 'You' : `@${challenge.sender.username}`}
                  status={challenge.role === 'sender'
                    ? challenge.submittedByMe ? 'Answer sent' : 'Ready to play'
                    : challenge.submittedByOpponent ? 'Answer sent' : 'Playing'}
                  uri={challenge.sender.avatarUrl}
                  isMe={challenge.role === 'sender'}
                />
                <View style={styles.versusBadge}><Text style={styles.versusLabel}>VS</Text></View>
                <DuelPlayer
                  name={challenge.role === 'recipient' ? 'You' : `@${challenge.recipient.username}`}
                  status={challenge.role === 'recipient'
                    ? challenge.submittedByMe ? 'Answer sent' : 'Ready to play'
                    : challenge.submittedByOpponent ? 'Answer sent' : 'Playing'}
                  uri={challenge.recipient.avatarUrl}
                  isMe={challenge.role === 'recipient'}
                />
              </View>
              <View style={styles.roundBar}>
                <Text style={styles.roundLabel}>ROUND 01</Text>
                <View style={styles.roundDivider} />
                <Text style={styles.roundLabel}>1 QUESTION</Text>
              </View>
            </View>
            <View style={styles.challengeMeta}>
              <View style={styles.metaCell}><Text style={styles.metaValue}>1</Text><Text style={styles.metaLabel}>Question</Text></View>
              <View style={styles.metaCell}><Text style={styles.metaValue}>15 min</Text><Text style={styles.metaLabel}>Time</Text></View>
              <View style={styles.metaCell}><Text style={styles.metaValue}>100</Text><Text style={styles.metaLabel}>Winner points</Text></View>
            </View>
            <View style={styles.participantStatus}>
              <Text style={styles.cardTitle}>Challenge status</Text>
              <StatusRow name={challenge.role === 'sender' ? 'You' : `@${challenge.opponent.username}`} done={challenge.role === 'sender' ? challenge.submittedByMe : challenge.submittedByOpponent} correct={challenge.role === 'sender' ? challenge.myCorrect : challenge.opponentCorrect} />
              <StatusRow name={challenge.role === 'recipient' ? 'You' : `@${challenge.opponent.username}`} done={challenge.role === 'recipient' ? challenge.submittedByMe : challenge.submittedByOpponent} correct={challenge.role === 'recipient' ? challenge.myCorrect : challenge.opponentCorrect} />
            </View>
            {challenge.status === 'completed' ? (
              <View style={styles.reviewContent}>
                <View style={styles.resultCard}>
                  <Ionicons name="trophy-outline" size={27} color={colors.warningDark} />
                  <Text style={styles.resultTitle}>
                    {challenge.winnerUserId
                      ? challenge.winnerUserId === userId ? 'You won!' : 'Your friend won'
                      : 'Challenge complete'}
                  </Text>
                  <Text style={styles.muted}>
                    {challenge.completedAt ? `Completed ${formatChallengeDate(challenge.completedAt)}` : 'Both answers have been submitted.'}
                  </Text>
                </View>
                <CompletedReview
                  challenge={challenge}
                  content={content}
                  ncertHtml={ncertHtml}
                  userId={userId}
                  width={width}
                />
                <PrimaryButton label="Back to Social" onPress={() => router.replace('/(tabs)/social')} />
              </View>
            ) : challenge.submittedByMe ? (
              <View style={styles.statusCard}>
                <Text style={styles.cardTitle}>Answer submitted</Text>
                <Text style={styles.muted}>Waiting for your friend to finish. You can leave this screen; the result will stay in Social.</Text>
              </View>
            ) : (
              <View style={styles.questionContent}>
                <View style={styles.timerCard}>
                  <Ionicons name="time-outline" size={19} color={remaining === 0 ? colors.error : colors.primary} />
                  <Text style={[styles.timerText, remaining === 0 && styles.error]}>{timer}</Text>
                  <Text style={styles.muted}>remaining</Text>
                </View>
                <View style={styles.questionCard}>
                  {ncertHtml ? (
                    <RenderHTML
                      contentWidth={Math.max(260, width - spacing.lg * 4)}
                      source={{ html: ncertHtml }}
                      baseStyle={styles.questionText}
                    />
                  ) : (
                    <>
                      <QuestionText
                        value={content?.prompt ?? 'Question content is unavailable.'}
                        style={styles.questionText}
                      />
                      {content?.questionImages.map((uri) => <ContentImage key={uri} uri={uri} label="Question illustration" />)}
                      {content?.options.map((option) => (
                        <Pressable
                          accessibilityRole={isMultiSelect ? 'checkbox' : 'radio'}
                          accessibilityState={{ checked: selectedOptions.includes(option.label) }}
                          key={option.label}
                          onPress={() => setAnswer(isMultiSelect
                            ? (selectedOptions.includes(option.label)
                              ? selectedOptions.filter((label) => label !== option.label)
                              : [...selectedOptions, option.label]).sort().join(', ')
                            : option.label)}
                          style={[styles.option, selectedOptions.includes(option.label) && styles.selectedOption]}
                        >
                          <Text style={[styles.optionLabel, selectedOptions.includes(option.label) && styles.selectedOptionLabel]}>{option.label}</Text>
                          <QuestionText
                            value={option.text ?? (option.images.length ? 'Image option' : '')}
                            style={styles.optionText}
                          />
                          {option.images.map((uri) => <ContentImage key={uri} uri={uri} label={`Option ${option.label}`} />)}
                        </Pressable>
                      ))}
                    </>
                  )}
                  {(!content?.options.length || ncertHtml) ? (
                    <TextInput
                      accessibilityLabel="Your answer"
                      autoCapitalize="none"
                      onChangeText={setAnswer}
                      placeholder="Type your answer"
                      placeholderTextColor={colors.textMuted}
                      style={styles.answerInput}
                      value={answer}
                    />
                  ) : null}
                </View>
                <PrimaryButton label={busy ? 'Submitting…' : 'Submit answer'} busy={busy} onPress={() => void submitAnswer()} />
              </View>
            )}
          </>
        )}
        </ScrollView>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </View>
    </ScreenWrapper>
  );
}

function formatChallengeDate(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value));
}

function CompletedReview({
  challenge,
  content,
  ncertHtml,
  userId,
  width,
}: {
  challenge: SocialChallenge;
  content: ReturnType<typeof getQuestionContent> | null;
  ncertHtml: string | null;
  userId: string | undefined;
  width: number;
}) {
  const correctLabels = new Set((challenge.review?.correctAnswer ?? '').split(/[,\s]+/).filter(Boolean));
  const senderCorrect = challenge.role === 'sender' ? challenge.myCorrect : challenge.opponentCorrect;
  const recipientCorrect = challenge.role === 'recipient' ? challenge.myCorrect : challenge.opponentCorrect;
  return (
    <>
      <View style={styles.questionCard}>
        <Text style={styles.reviewHeading}>Question</Text>
        {ncertHtml ? (
          <RenderHTML contentWidth={Math.max(260, width - spacing.lg * 4)} source={{ html: ncertHtml }} baseStyle={styles.questionText} />
        ) : (
          <>
            <QuestionText
              value={content?.prompt ?? 'Question content is unavailable.'}
              style={styles.questionText}
            />
            {content?.questionImages.map((uri) => <ContentImage key={uri} uri={uri} label="Question illustration" />)}
            {content?.options.map((option) => {
              const isCorrect = correctLabels.has(option.label);
              return (
                <View key={option.label} style={[styles.option, isCorrect && styles.correctOption]}>
                  <Text style={[styles.optionLabel, isCorrect && styles.correctOptionLabel]}>{option.label}</Text>
                  <QuestionText
                    value={option.text ?? (option.images.length ? 'Image option' : '')}
                    style={styles.optionText}
                  />
                  {option.images.map((uri) => <ContentImage key={uri} uri={uri} label={`Option ${option.label}`} />)}
                  {isCorrect ? <Ionicons name="checkmark-circle" size={18} color={colors.successDark} /> : null}
                </View>
              );
            })}
          </>
        )}
        <View style={styles.answerKey}>
          <Text style={styles.reviewHeading}>Correct answer</Text>
          <Text style={styles.answerValue}>{challenge.review?.correctAnswer ?? 'Not available in the source data'}</Text>
        </View>
      </View>

      <View style={styles.answersCard}>
        <Text style={styles.reviewHeading}>Players’ answers</Text>
        <SubmissionRow
          name={`@${challenge.sender.username}${challenge.sender.userId === userId ? ' · You' : ''}`}
          answer={challenge.senderAnswer}
          correct={senderCorrect}
        />
        <SubmissionRow
          name={`@${challenge.recipient.username}${challenge.recipient.userId === userId ? ' · You' : ''}`}
          answer={challenge.recipientAnswer}
          correct={recipientCorrect}
        />
      </View>

      <View style={styles.explanationCard}>
        <View style={styles.explanationHeading}>
          <Ionicons name="bulb-outline" size={18} color={colors.primary} />
          <Text style={styles.reviewHeading}>Explanation</Text>
        </View>
        {challenge.review?.explanation ? (
          /<[^>]+>/.test(challenge.review.explanation)
            ? <RenderHTML contentWidth={Math.max(260, width - spacing.lg * 4)} source={{ html: challenge.review.explanation }} baseStyle={styles.explanationText} />
            : <Text style={styles.explanationText}>{challenge.review.explanation}</Text>
        ) : (
          <Text style={styles.muted}>No explanation is available for this question.</Text>
        )}
      </View>
    </>
  );
}

function SubmissionRow({
  name,
  answer,
  correct,
}: {
  name: string;
  answer: string | null;
  correct: boolean | null;
}) {
  return (
    <View style={styles.submissionRow}>
      <View style={styles.submissionCopy}>
        <Text numberOfLines={1} style={styles.statusName}>{name}</Text>
        <Text style={styles.submittedAnswer}>Selected: {answer ?? 'No answer submitted'}</Text>
      </View>
      <Text style={[styles.statusPill, correct ? styles.donePill : styles.waitingPill]}>
        {correct === null ? 'Unverified' : correct ? 'Correct' : 'Incorrect'}
      </Text>
    </View>
  );
}

function DuelPlayer({
  name,
  status,
  uri,
  isMe = false,
}: {
  name: string;
  status: string;
  uri: string | null;
  isMe?: boolean;
}) {
  return (
    <View style={styles.duelPlayer}>
      <SocialAvatar uri={uri} name={name} size={52} style={[styles.duelAvatar, isMe && styles.myDuelAvatar]} textStyle={[styles.duelInitial, isMe && styles.myDuelInitial]} />
      <Text style={styles.duelName} numberOfLines={1}>{name}</Text>
      <Text style={styles.duelPlayerStatus} numberOfLines={1}>{status}</Text>
    </View>
  );
}

function StatusRow({ name, done, correct }: { name: string; done: boolean; correct: boolean | null }) {
  return (
    <View style={styles.statusRow}>
      <Text style={styles.statusName}>{name}</Text>
      <Text style={[styles.statusPill, done ? styles.donePill : styles.waitingPill]}>
        {done ? correct === null ? 'Completed' : correct ? 'Correct' : 'Completed' : 'Pending'}
      </Text>
    </View>
  );
}

function PrimaryButton({ label, busy = false, onPress }: { label: string; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={[styles.primaryButton, busy && styles.disabled]}>
      {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryButtonLabel}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.md },
  mainScroll: { flex: 1 },
  mainContent: { gap: spacing.md, paddingBottom: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  headingCopy: { flex: 1, gap: 2 },
  eyebrow: { color: colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  status: { color: colors.primary, fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  duelBanner: { gap: spacing.sm, padding: spacing.md, borderRadius: 18, backgroundColor: colors.primaryDark },
  duelPlayers: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  duelPlayer: { flex: 1, alignItems: 'center', gap: 4 },
  duelAvatar: { borderWidth: 2, borderColor: colors.marked },
  myDuelAvatar: { borderColor: colors.warning },
  duelInitial: { color: colors.marked, fontSize: 17, fontWeight: '900' },
  myDuelInitial: { color: colors.primary },
  duelName: { maxWidth: '100%', color: colors.white, fontSize: 12, fontWeight: '800' },
  duelPlayerStatus: { color: colors.markedTint, fontSize: 9, fontWeight: '600' },
  versusBadge: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.primary },
  versusLabel: { color: colors.markedTint, fontSize: 10, fontWeight: '900' },
  roundBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingTop: spacing.xs, borderTopWidth: 1, borderTopColor: colors.primaryLight },
  roundLabel: { color: colors.markedTint, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  roundDivider: { width: 1, height: 11, backgroundColor: colors.primaryLight },
  challengeMeta: { flexDirection: 'row', padding: spacing.md, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  metaCell: { flex: 1, alignItems: 'center', gap: 3 },
  metaValue: { color: colors.text, fontSize: 16, fontWeight: '800' },
  metaLabel: { color: colors.textSecondary, fontSize: 10 },
  participantStatus: { gap: spacing.sm, padding: spacing.md, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  statusRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusName: { color: colors.text, fontSize: 13, fontWeight: '600' },
  statusPill: { fontSize: 10, fontWeight: '800', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, overflow: 'hidden' },
  donePill: { color: colors.successDark, backgroundColor: colors.successTint },
  waitingPill: { color: colors.warningDark, backgroundColor: colors.warningTint },
  questionContent: { gap: spacing.md, paddingBottom: spacing.md },
  reviewContent: { gap: spacing.md },
  timerCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: 13, backgroundColor: colors.primaryTint },
  timerText: { color: colors.primary, fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  questionCard: { gap: spacing.md, padding: spacing.md, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  questionText: { color: colors.text, fontSize: 16, lineHeight: 24 },
  imageHint: { color: colors.textMuted, fontSize: 11 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
  selectedOption: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  optionLabel: { color: colors.textSecondary, fontWeight: '800' },
  selectedOptionLabel: { color: colors.primary },
  optionText: { flex: 1, color: colors.text, fontSize: 13 },
  correctOption: { borderColor: colors.successTint, backgroundColor: colors.successSoft },
  correctOptionLabel: { color: colors.successDark },
  answerKey: { gap: 5, padding: spacing.sm, borderRadius: 12, backgroundColor: colors.primaryTint },
  reviewHeading: { color: colors.text, fontSize: 13, fontWeight: '800' },
  answerValue: { color: colors.primary, fontSize: 14, fontWeight: '800' },
  answersCard: { gap: spacing.sm, padding: spacing.md, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  submissionRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
  submissionCopy: { flex: 1, gap: 4 },
  submittedAnswer: { color: colors.textSecondary, fontSize: 11 },
  explanationCard: { gap: spacing.sm, padding: spacing.md, borderRadius: 16, backgroundColor: colors.primaryTint },
  explanationHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  explanationText: { color: colors.text, fontSize: 13, lineHeight: 20 },
  answerInput: { minHeight: 48, paddingHorizontal: spacing.md, borderRadius: 12, borderWidth: 1, borderColor: colors.border, color: colors.text },
  statusCard: { alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  statusIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: colors.primaryTint },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  muted: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  actions: { width: '100%', alignItems: 'center', gap: spacing.sm },
  primaryButton: { width: '100%', minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primary },
  primaryButtonLabel: { color: colors.white, fontSize: 13, fontWeight: '800' },
  decline: { color: colors.error, fontSize: 12, fontWeight: '700', padding: spacing.sm },
  resultCard: { alignItems: 'center', gap: spacing.sm, padding: spacing.lg, borderRadius: 17, backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningBorder },
  resultTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  error: { color: colors.error, fontSize: 12, textAlign: 'center' },
  disabled: { opacity: 0.6 },
});
