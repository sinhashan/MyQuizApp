import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScreenWrapper } from '../../components/ScreenWrapper';
import { CustomButton } from '../../components/Button';
import { ShimmerCard, SkeletonBlock } from '../../components/Skeleton';
import type { StudyProgressBackup } from '../backup/backupModel';
import {
  getContentErrorMessage, useGetStudyLibraryQuery, useGetStudyProgressQuery,
} from '../../redux/api/contentApi';
import { useAppSelector } from '../../redux/hooks';
import { listLocalQuizRecords } from '../../services/localQuizData';
import { colors, spacing } from '../../theme';
import type { StudySubjectId } from './types';
import { subscribeToStudyProgress } from './useStudyProgress';

const exams = [
  { id: 'jee-mains', label: 'JEE Main' },
  { id: 'neet', label: 'NEET' },
  { id: 'jee-advance', label: 'JEE Advanced' },
  { id: 'bitsat', label: 'BITSAT' },
] as const;
const defaultExam: string = 'jee-mains';
const preferencePrefix = 'myquiz:study-exam:v1:';

const subjectLabels: Record<StudySubjectId, string> = {
  PHYSICS: 'Physics',
  CHEMISTRY: 'Chemistry',
  MATHEMATICS: 'Maths',
  BIOLOGY: 'Biology',
};
const ringSegmentCount = 48;
const ringSize = 132;
const ringCenter = ringSize / 2;
const ringRadius = 58.5;
const ringSegments = Array.from({ length: ringSegmentCount }, (_, index) => {
  const angle = (index / ringSegmentCount) * Math.PI * 2 - Math.PI / 2;
  return {
    key: index,
    left: ringCenter + Math.cos(angle) * ringRadius - 3.4,
    top: ringCenter + Math.sin(angle) * ringRadius - 1.5,
    rotation: `${(angle * 180) / Math.PI + 90}deg`,
  };
});

function examTitle(examId: string | null) {
  return exams.find((exam) => exam.id === examId)?.label ?? examId ?? 'Choose exam';
}

function StudyPathSkeleton({ fullPage = false }: { fullPage?: boolean }) {
  return (
    <View accessibilityLabel="Loading study path" accessibilityState={{ busy: true }} style={styles.skeletonContainer}>
      {fullPage ? (
        <>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <SkeletonBlock style={styles.skeletonEyebrow} />
              <SkeletonBlock style={styles.skeletonHeading} />
            </View>
            <ShimmerCard style={styles.skeletonBackup}>
              <SkeletonBlock style={styles.skeletonCardFill} />
            </ShimmerCard>
          </View>
          <ShimmerCard style={styles.skeletonBanner}>
            <View style={styles.skeletonBannerCopy}>
              <SkeletonBlock style={styles.skeletonBannerCaption} />
              <SkeletonBlock style={styles.skeletonBannerTitle} />
            </View>
            <SkeletonBlock style={styles.skeletonChange} />
          </ShimmerCard>
          <View style={styles.skeletonSubjects}>
            <ShimmerCard style={styles.skeletonSubjectOne}>
              <SkeletonBlock style={styles.skeletonPillFill} />
            </ShimmerCard>
            <ShimmerCard style={styles.skeletonSubjectTwo}>
              <SkeletonBlock style={styles.skeletonPillFill} />
            </ShimmerCard>
            <ShimmerCard style={styles.skeletonSubjectThree}>
              <SkeletonBlock style={styles.skeletonPillFill} />
            </ShimmerCard>
          </View>
        </>
      ) : null}
      <View style={styles.path}>
        {Array.from({ length: fullPage ? 6 : 4 }, (_, index) => (
          <View
            key={`chapter-skeleton-${index}`}
            style={[
              styles.skeletonNode,
              index % 2 === 0 ? styles.nodeLeft : styles.nodeRight,
            ]}
          >
            <View style={styles.skeletonNodeCircle}>
              <View style={styles.skeletonNodeBase} />
              <ShimmerCard style={styles.skeletonNodeFace}>
                <SkeletonBlock style={styles.skeletonNumber} />
                <SkeletonBlock style={styles.skeletonTitleLong} />
                <SkeletonBlock style={styles.skeletonTitleShort} />
                <SkeletonBlock style={styles.skeletonCount} />
              </ShimmerCard>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const ChapterNode = memo(function ChapterNode({
  exam,
  bookId,
  bookTitle,
  chapterId,
  number,
  title,
  subject,
  solved,
  total,
}: {
  exam: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  number: number;
  title: string;
  subject: StudySubjectId;
  solved: number;
  total: number;
}) {
  const router = useRouter();
  const complete = total > 0 && solved >= total;
  const progress = total ? Math.min(1, solved / total) : 0;
  const filledSegments = complete
    ? ringSegmentCount
    : progress > 0
      ? Math.max(1, Math.round(progress * ringSegmentCount))
      : 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${total ? `${solved} of ${total} questions solved` : 'not started'}`}
      onPress={() => router.push({
        pathname: '/(tabs)/study/chapter',
        params: {
          exam,
          book: bookId,
          bookTitle,
          chapter: chapterId,
          chapterTitle: title,
          subject,
        },
      })}
      style={({ pressed }) => [
        styles.nodeSlot,
        number % 2 === 0 ? styles.nodeRight : styles.nodeLeft,
        pressed && styles.nodePressed,
      ]}
    >
      <View style={styles.nodeCircle}>
        <View style={[styles.nodeBase, complete && styles.nodeBaseComplete]} />
        <View style={[styles.nodeFace, complete && styles.nodeFaceComplete, progress > 0 && !complete && styles.nodeFaceStarted]}>
          <Text style={[styles.nodeNumber, complete && styles.nodeNumberComplete]}>
            {complete ? '✓' : String(number).padStart(2, '0')}
          </Text>
          <Text numberOfLines={4} style={[styles.nodeTitle, complete && styles.nodeTitleComplete]}>
            {title}
          </Text>
          {total > 0 ? (
            <Text style={[styles.nodeCount, complete && styles.nodeCountComplete]}>
              {solved}/{total} questions
            </Text>
          ) : null}
        </View>
        {!complete && ringSegments.slice(0, filledSegments).map((segment) => (
          <View
            key={segment.key}
            style={[
              styles.ringSegment,
              {
                left: segment.left,
                top: segment.top,
                transform: [{ rotate: segment.rotation }],
              },
              styles.ringSegmentDone,
            ]}
          />
        ))}
      </View>
    </Pressable>
  );
});

export function StudyPathScreen() {
  const router = useRouter();
  const userId = useAppSelector((state) => state.auth.user?.id);
  const [exam, setExam] = useState<string | null>(null);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [choosingExam, setChoosingExam] = useState(false);
  const [subjectId, setSubjectId] = useState<StudySubjectId>('PHYSICS');
  const [savingExam, setSavingExam] = useState(false);
  const [progressById, setProgressById] = useState<Record<string, StudyProgressBackup>>({});
  const [progressError, setProgressError] = useState<string | null>(null);
  const loadedProgressUser = useRef<string | null>(null);
  const progressDirty = useRef(true);
  const libraryQuery = useGetStudyLibraryQuery(
    { exam: exam ?? '', subject: subjectId },
    { skip: !exam },
  );
  const cloudProgressQuery = useGetStudyProgressQuery({ userId: userId ?? '' }, { skip: !userId });
  const cloudProgressById = useMemo(() => Object.fromEntries(
    (cloudProgressQuery.currentData ?? [])
      .filter((progress) => progress.examId === exam)
      .map((progress) => [`${progress.examId}:${progress.bookId}:${progress.chapterId}`, progress]),
  ), [cloudProgressQuery.currentData, exam]);
  const subjects = libraryQuery.currentData?.subjects ?? [];
  const activeSubject = subjects.find((subject) => subject.id === subjectId) ?? subjects[0];
  useEffect(() => {
    let active = true;
    if (!userId) {
      setExam(null);
      setPreferencesReady(true);
      return () => { active = false; };
    }
    setPreferencesReady(false);
    void AsyncStorage.getItem(`${preferencePrefix}${encodeURIComponent(userId)}`).then((stored) => {
      if (!active) return;
      const valid = exams.some((item) => item.id === stored);
      // First-time users land directly on the JEE Main path; they can change anytime.
      setExam(valid ? stored : defaultExam);
      setPreferencesReady(true);
      setChoosingExam(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setProgressError(error instanceof Error ? error.message : 'Could not load your saved exam choice.');
      setExam(defaultExam);
      setPreferencesReady(true);
      setChoosingExam(false);
    });
    return () => { active = false; };
  }, [userId]);

  const loadProgress = useCallback(async () => {
    if (!userId) {
      setProgressById({});
      loadedProgressUser.current = null;
      progressDirty.current = false;
      return;
    }
    try {
      const records = await listLocalQuizRecords(userId, 'study-progress');
      setProgressById(Object.fromEntries(records.flatMap((record) =>
        record.recordType === 'study-progress'
          ? [[record.recordId, record.payload]]
          : [])));
      loadedProgressUser.current = userId;
      progressDirty.current = false;
      setProgressError(null);
    } catch (error) {
      progressDirty.current = true;
      setProgressError(error instanceof Error ? error.message : 'Could not load saved study progress.');
    }
  }, [userId]);

  useEffect(() => subscribeToStudyProgress((updatedUserId) => {
    if (updatedUserId === userId) progressDirty.current = true;
  }), [userId]);

  useFocusEffect(useCallback(() => {
    if ((userId && loadedProgressUser.current !== userId) || progressDirty.current) void loadProgress();
  }, [loadProgress, userId]));

  async function chooseExam(examId: string) {
    if (!userId || savingExam) return;
    setSavingExam(true);
    try {
      await AsyncStorage.setItem(`${preferencePrefix}${encodeURIComponent(userId)}`, examId);
      setExam(examId);
      setChoosingExam(false);
      setSubjectId('PHYSICS');
    } catch (error) {
      setProgressError(error instanceof Error ? error.message : 'Could not save your exam choice.');
    } finally {
      setSavingExam(false);
    }
  }

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>YOUR STUDY PATH</Text>
            <Text accessibilityRole="header" style={styles.title}>Learn & practise</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open backup and restore"
            onPress={() => router.push('/(tabs)/home/backup')}
            style={styles.backupButton}
          >
            <Ionicons name="cloud-upload-outline" size={18} color={colors.primary} />
            <Text style={styles.backupLabel}>Backup</Text>
          </Pressable>
        </View>

        {!preferencesReady ? (
          <StudyPathSkeleton fullPage />
        ) : (
          <>
            <View style={styles.examBanner}>
              <View style={styles.examBannerCopy}>
                <Text style={styles.examCaption}>PREPARING FOR</Text>
                <Text style={styles.examSelected}>{examTitle(exam)}</Text>
              </View>
              <Pressable onPress={() => setChoosingExam(true)} style={styles.changeButton}>
                <Text style={styles.changeLabel}>Change</Text>
              </Pressable>
            </View>

            {subjects.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subjectTabs}>
                {subjects.map((subject) => (
                  <Pressable
                    key={subject.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: activeSubject?.id === subject.id }}
                    onPress={() => setSubjectId(subject.id)}
                    style={[styles.subjectTab, activeSubject?.id === subject.id && styles.subjectTabSelected]}
                  >
                    <Text style={[styles.subjectLabel, activeSubject?.id === subject.id && styles.subjectLabelSelected]}>
                      {subjectLabels[subject.id] ?? subject.title}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            {libraryQuery.isLoading ? (
              <StudyPathSkeleton />
            ) : libraryQuery.error ? (
              <View style={styles.state}>
                <Text accessibilityRole="alert" style={styles.error}>
                  {getContentErrorMessage(libraryQuery.error, 'Could not load the study library.')}
                </Text>
                <CustomButton title="Try again" onPress={() => void libraryQuery.refetch()} />
              </View>
            ) : activeSubject?.books.length ? (
              <View style={styles.path}>
                {activeSubject.books.flatMap((book) => book.chapters.map((chapter) => ({
                  book,
                  chapter,
                }))).map(({ book, chapter }, index) => {
                  const recordId = `${exam}:${book.id}:${chapter.id}`;
                  const progress = progressById[recordId];
                  const cloudProgress = cloudProgressById[recordId];
                  const total = chapter.questionCount || cloudProgress?.totalQuestions || progress?.questionCount || 0;
                  const localSolved = progress
                    ? Math.min(total, Object.values(progress.questionStates).filter((state) => state.solved).length)
                    : 0;
                  const solved = Math.max(localSolved,
                    Math.min(total, cloudProgress?.completedQuestions ?? 0));
                  return (
                    <ChapterNode
                      key={`${book.id}:${chapter.id}`}
                      exam={exam ?? defaultExam}
                      bookId={book.id}
                      bookTitle={book.title}
                      chapterId={chapter.id}
                      number={index + 1}
                      title={chapter.title}
                      subject={activeSubject.id}
                      solved={solved}
                      total={total}
                    />
                  );
          })}
              </View>
            ) : (
              <View style={styles.empty}>
                <Ionicons name="library-outline" size={34} color={colors.textSecondary} />
                <Text style={styles.emptyTitle}>No {subjectLabels[activeSubject?.id ?? subjectId]} book uploaded yet</Text>
                <Text style={styles.message}>
                  {subjectLabels[activeSubject?.id ?? subjectId]} chapters will appear here when a book is available.
                </Text>
              </View>
            )}
          </>
        )}

        <Modal
          visible={choosingExam}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setChoosingExam(false)}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setChoosingExam(false)}>
            <Pressable style={styles.examModal} onPress={(event) => event.stopPropagation()}>
              <View style={styles.modalHeader}>
                <View style={styles.modalHeading}>
                  <Text style={styles.examTitle}>Choose your exam</Text>
                  <Text style={styles.examSubtitle}>Your saved progress stays separate for each exam.</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close exam selection"
                  onPress={() => setChoosingExam(false)}
                  style={styles.closeButton}
                >
                  <Ionicons name="close" size={21} color={colors.textSecondary} />
                </Pressable>
              </View>
              <View style={styles.examChoices}>
                {exams.map((item) => {
                  const selected = exam === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled: savingExam }}
                      disabled={savingExam}
                      onPress={() => void chooseExam(item.id)}
                      style={[styles.examChoice, selected && styles.examChoiceSelected]}
                    >
                      <Text style={[styles.examChoiceLabel, selected && styles.examChoiceLabelSelected]}>
                        {item.label}
                      </Text>
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'chevron-forward'}
                        size={19}
                        color={selected ? colors.primary : colors.textSecondary}
                      />
                    </Pressable>
                  );
                })}
              </View>
              {savingExam ? <ActivityIndicator color={colors.primary} /> : null}
            </Pressable>
          </Pressable>
        </Modal>

        {progressError || cloudProgressQuery.error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {progressError ?? getContentErrorMessage(cloudProgressQuery.error, 'Could not load cloud study progress.')}
          </Text>
        ) : null}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: spacing.xs },
  headerCopy: { gap: 2 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.text, fontSize: 26, fontWeight: '900' },
  backupButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  backupLabel: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  examModal: { width: '100%', maxWidth: 440, gap: spacing.md, padding: spacing.md, borderRadius: 22, backgroundColor: colors.white },
  modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(20, 24, 31, 0.48)' },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  modalHeading: { flex: 1, gap: 5 },
  closeButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.background },
  examTitle: { color: colors.text, fontSize: 19, fontWeight: '800' },
  examSubtitle: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  examChoices: { gap: 8 },
  examChoice: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  examChoiceSelected: { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  examChoiceLabel: { color: colors.text, fontWeight: '700' },
  examChoiceLabelSelected: { color: colors.primary },
  examBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 20, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.primary },
  examBannerCopy: { gap: 2 },
  examCaption: { color: '#E0E7FF', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  examSelected: { color: colors.white, fontSize: 18, fontWeight: '900' },
  changeButton: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 12, backgroundColor: '#FFFFFF' },
  changeLabel: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  subjectTabs: { gap: 8, paddingVertical: 2 },
  subjectTab: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  subjectTabSelected: { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  subjectLabel: { color: colors.textSecondary, fontWeight: '700', fontSize: 13 },
  subjectLabelSelected: { color: colors.primary },
  path: { paddingHorizontal: 12, paddingTop: spacing.md, paddingBottom: spacing.lg, borderRadius: 24, backgroundColor: '#F1F5F9' },
  nodeSlot: { width: 174, minHeight: 142, alignItems: 'center', justifyContent: 'center', marginBottom: 0 },
  nodePressed: { transform: [{ translateY: 3 }] },
  nodeLeft: { alignSelf: 'flex-start' },
  nodeRight: { alignSelf: 'flex-end' },
  nodeCircle: { position: 'relative', width: 132, height: 132, alignItems: 'center', justifyContent: 'center' },
  ringSegment: { position: 'absolute', width: 6.8, height: 3, borderRadius: 2 },
  ringSegmentDone: { backgroundColor: '#64748B' },
  nodeBase: { position: 'absolute', left: 13, top: 15, width: 106, height: 106, borderRadius: 53, backgroundColor: '#94A3B8' },
  nodeBaseComplete: { backgroundColor: '#86EFAC' },
  nodeFace: {
    position: 'absolute',
    left: 13,
    top: 9,
    width: 106,
    height: 106,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 10,
    borderRadius: 53,
    borderWidth: 0,
    backgroundColor: '#E2E8F0',
    elevation: 5,
    shadowColor: '#475569',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
  },
  nodeFaceStarted: { backgroundColor: '#CBD5E1' },
  nodeFaceComplete: { backgroundColor: '#DCFCE7' },
  nodeNumber: { color: '#475569', fontSize: 15, fontWeight: '900' },
  nodeNumberComplete: { color: '#166534', fontSize: 20 },
  nodeTitle: { color: '#1E293B', fontSize: 10, fontWeight: '800', textAlign: 'center', lineHeight: 12 },
  nodeTitleComplete: { color: '#166534' },
  nodeCount: { color: '#475569', fontSize: 9, fontWeight: '700', textAlign: 'center' },
  nodeCountComplete: { color: '#166534' },
  skeletonContainer: { gap: spacing.md },
  skeletonEyebrow: { width: 106, height: 10, marginBottom: 6 },
  skeletonHeading: { width: 192, height: 25, borderRadius: 8 },
  skeletonBackup: { width: 78, height: 40, borderRadius: 13 },
  skeletonCardFill: { ...StyleSheet.absoluteFill, borderRadius: 12 },
  skeletonBanner: { minHeight: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 20 },
  skeletonBannerCopy: { gap: 8 },
  skeletonBannerCaption: { width: 86, height: 9 },
  skeletonBannerTitle: { width: 128, height: 17, borderRadius: 8 },
  skeletonChange: { width: 64, height: 32, borderRadius: 12 },
  skeletonSubjects: { flexDirection: 'row', gap: 8 },
  skeletonSubjectOne: { width: 92, height: 42, borderRadius: 22 },
  skeletonSubjectTwo: { width: 92, height: 42, borderRadius: 22 },
  skeletonSubjectThree: { width: 82, height: 42, borderRadius: 22 },
  skeletonPillFill: { ...StyleSheet.absoluteFill, borderRadius: 22 },
  skeletonNode: { width: 174, minHeight: 142, alignItems: 'center', justifyContent: 'center' },
  skeletonNodeCircle: { position: 'relative', width: 132, height: 132, alignItems: 'center', justifyContent: 'center' },
  skeletonNodeBase: { position: 'absolute', left: 13, top: 15, width: 106, height: 106, borderRadius: 53, backgroundColor: '#94A3B8' },
  skeletonNodeFace: { position: 'absolute', left: 13, top: 9, width: 106, height: 106, alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 0, borderRadius: 53, backgroundColor: '#CBD5E1' },
  skeletonNumber: { width: 25, height: 8, borderRadius: 5 },
  skeletonTitleLong: { width: 60, height: 7, borderRadius: 4 },
  skeletonTitleShort: { width: 46, height: 7, borderRadius: 4 },
  skeletonCount: { width: 40, height: 6, borderRadius: 4 },
  state: { minHeight: 140, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg },
  message: { color: colors.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  error: { color: colors.error, fontSize: 13, textAlign: 'center' },
  empty: { alignItems: 'center', gap: spacing.sm, padding: spacing.xl, borderRadius: 20, backgroundColor: colors.white },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  pressed: { opacity: 0.75 },
});
