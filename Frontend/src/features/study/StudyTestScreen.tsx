import { Ionicons } from '@expo/vector-icons';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { FilterChip } from '../../components/FilterChip';
import { ScreenHeader } from '../../components/ScreenHeader';
import { StatePanel } from '../../components/StatePanel';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import {
  getContentErrorMessage, useGetStudyChapterQuery, useGetStudyProgressQuery,
} from '../../redux/api/contentApi';
import { useAppSelector } from '../../redux/hooks';
import { colors, spacing } from '../../theme';
import type { StudySubjectId } from './types';
import {
  collectStudyQuestions,
  formatStudyText,
  getCorrectOptions,
  questionAnswerText,
  questionProgress,
  type StudyQuestion,
} from './model';
import { useStudyProgress } from './useStudyProgress';
import type { StudyQuestionProgress } from '../backup/backupModel';

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function TextBlock({ value, style }: { value: unknown; style?: object }) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return <Text style={style}>{formatStudyText(String(value))}</Text>;
}

function StructuredValue({ value, depth = 0, style }: { value: unknown; depth?: number; style?: object }) {
  if (typeof value === 'string' || typeof value === 'number') {
    return <TextBlock value={value} style={style ?? styles.structuredText} />;
  }
  if (value === null || typeof value !== 'object') return null;
  if (!Array.isArray(value) && isRecord(value) && typeof value.src === 'string') {
    return (
      <Image
        source={{ uri: value.src }}
        accessibilityLabel={typeof value.alt === 'string' ? value.alt : 'Study material image'}
        resizeMode="contain"
        style={styles.questionImage}
      />
    );
  }
  const entries = Array.isArray(value)
    ? value.map((item, index) => [String(index + 1), item] as const)
    : Object.entries(value);
  return (
    <View style={[styles.structuredValue, style, depth > 0 && styles.structuredNested]}>
      {entries.map(([key, item]) => (
        <View key={key} style={styles.structuredEntry}>
          <Text style={styles.structuredLabel}>{key}</Text>
          <StructuredValue value={item} depth={depth + 1} />
        </View>
      ))}
    </View>
  );
}

const emptyQuestionState: StudyQuestionProgress = {
  solved: false,
  selectedOption: null,
  isCorrect: null,
  answerShown: false,
  solutionShown: false,
};

function StudyQuestionCard({
  question,
  state,
  onUpdate,
}: {
  question: StudyQuestion;
  state: StudyQuestionProgress;
  onUpdate: (value: Partial<StudyQuestionProgress>) => void;
}) {
  const data = question.data;
  const options = data.options && typeof data.options === 'object'
    ? Object.entries(data.options)
    : [];
  const images = Array.isArray(data.images)
    ? data.images.filter((image): image is Record<string, unknown> =>
      typeof image === 'object' && image !== null && !Array.isArray(image) &&
      typeof image.src === 'string')
    : typeof data.image === 'string'
      ? [{ src: data.image, alt: typeof data.image_alt === 'string' ? data.image_alt : question.number }]
      : isRecord(data.image) && typeof data.image.src === 'string'
        ? [data.image]
        : [];
  const correct = getCorrectOptions(data.answer);
  const layout = Array.isArray(data.question_layout) ? data.question_layout : [];

  return (
    <View style={[styles.questionCard, state.solved && styles.questionSolved]}>
      <View style={styles.questionHeader}>
        <View style={styles.questionNumberBadge}>
          <Text style={styles.questionNumber}>{question.number.replace(/^Question\s*/i, '')}</Text>
        </View>
        <View style={styles.questionLocation}>
          <Text style={styles.questionSection}>{questionTopic(question)}</Text>
          {questionSection(question) ? (
            <Text numberOfLines={1} style={styles.questionSubsection}>{questionSection(question)}</Text>
          ) : null}
        </View>
      </View>
      <TextBlock value={data.question} style={styles.questionText} />
      {layout.map((row, rowIndex) => (
        <View key={`layout-${rowIndex}`} style={styles.layoutRow}>
          {(Array.isArray(row) ? row : [row]).map((part, partIndex) => (
            <StructuredValue key={`part-${partIndex}`} value={part} style={styles.layoutText} />
          ))}
        </View>
      ))}
      {options.map(([key, value]) => {
        const selected = state.selectedOption === key;
        const isCorrect = correct.includes(key);
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onUpdate({
              selectedOption: key,
              isCorrect: correct.length ? correct.includes(key) : null,
            })}
            style={[
              styles.option,
              selected && styles.optionSelected,
              state.answerShown && isCorrect &&               styles.optionCorrect,
              state.answerShown && selected && correct.length > 0 && !isCorrect && styles.optionWrong,
            ]}
          >
            <View style={[styles.optionKey, selected && styles.optionKeySelected]}>
              <Text style={[styles.optionKeyLabel, selected && styles.optionKeyLabelSelected]}>{key}</Text>
            </View>
            <StructuredValue value={value} style={styles.optionText} />
          </Pressable>
        );
      })}
      {images.map((image, index) => (
        <Image
          key={`image-${index}`}
          source={{ uri: String(image.src) }}
          accessibilityLabel={typeof image.alt === 'string' ? image.alt : `Question image ${index + 1}`}
          resizeMode="contain"
          style={styles.questionImage}
        />
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: state.solved }}
        onPress={() => onUpdate({ solved: !state.solved })}
        style={[styles.solveButton, state.solved && styles.solvedButton]}
      >
        <Ionicons
          name={state.solved ? 'checkmark-circle' : 'checkmark-circle-outline'}
          size={19}
          color={state.solved ? colors.white : colors.primary}
        />
        <Text style={[styles.solveLabel, state.solved && styles.solvedLabel]}>
          {state.solved ? 'Completed' : 'Mark as completed'}
        </Text>
      </Pressable>
      {(data.answer !== undefined || data.solution !== undefined) ? (
        <View style={styles.answerActions}>
          {data.answer !== undefined ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: state.answerShown }}
                  onPress={() => onUpdate({ answerShown: !state.answerShown })}
                  style={styles.answerToggle}
                >
                  <Ionicons name={state.answerShown ? 'eye-off-outline' : 'eye-outline'} size={15} color={colors.textSecondary} />
              <Text style={styles.answerToggleLabel}>{state.answerShown ? 'Hide answer' : 'Show correct answer'}</Text>
            </Pressable>
          ) : null}
          {data.solution !== undefined ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: state.solutionShown }}
                  onPress={() => onUpdate({ solutionShown: !state.solutionShown })}
                  style={styles.answerToggle}
                >
                  <Ionicons name={state.solutionShown ? 'eye-off-outline' : 'bulb-outline'} size={15} color={colors.textSecondary} />
              <Text style={styles.answerToggleLabel}>{state.solutionShown ? 'Hide solution' : 'Show solution'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {state.answerShown ? (
        <View style={styles.answerPanel}>
          <Text style={styles.answerHeading}>ANSWER</Text>
          <TextBlock value={questionAnswerText(data.answer)} style={styles.answerText} />
          {data.answer && typeof data.answer === 'object' && !Array.isArray(data.answer) &&
          Array.isArray((data.answer as Record<string, unknown>).images)
            ? ((data.answer as Record<string, unknown>).images as unknown[]).map((image, index) =>
              isRecord(image) && typeof image.src === 'string'
                ? <Image key={`answer-image-${index}`} source={{ uri: image.src }} resizeMode="contain" style={styles.questionImage} />
                : null)
            : null}
        </View>
      ) : null}
      {state.solutionShown ? (
        <View style={styles.solutionPanel}>
          <Text style={styles.answerHeading}>SOLUTION</Text>
          <StructuredValue value={data.solution} style={styles.answerText} />
        </View>
      ) : null}
      {typeof data.note === 'string' ? (
        <TextBlock value={`Source note: ${data.note}`} style={styles.note} />
      ) : null}
    </View>
  );
}

function questionTopic(question: StudyQuestion): string {
  return question.path.length > 3
    ? question.path[question.path.length - 2]
    : question.section;
}

function questionSection(question: StudyQuestion): string {
  return question.path.length > 3
    ? question.path.slice(1, -2).join(' · ')
    : question.path.slice(0, -1).join(' · ');
}

export function StudyTestScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    exam?: string; book?: string; bookTitle?: string; chapter?: string;
    chapterTitle?: string; subject?: string;
  }>();
  const exam = param(params.exam);
  const bookId = param(params.book);
  const bookTitle = param(params.bookTitle);
  const chapterId = param(params.chapter);
  const chapterTitle = param(params.chapterTitle);
  const subject = param(params.subject) as StudySubjectId;
  const request = exam && bookId && chapterId ? { exam, book: bookId, chapter: chapterId } : skipToken;
  const contentQuery = useGetStudyChapterQuery(request);
  const userId = useAppSelector((state) => state.auth.user?.id);
  const cloudProgressQuery = useGetStudyProgressQuery({ userId: userId ?? '' }, { skip: !userId });
  const questions = useMemo(() => contentQuery.currentData
    ? collectStudyQuestions(contentQuery.currentData.sections)
    : [], [contentQuery.currentData]);
  const progress = useStudyProgress(userId, {
    examId: exam,
    bookId,
    bookTitle,
    subject,
    chapterId,
    chapterTitle,
  }, questions.length);
  const summary = questionProgress(questions, progress.states);
  const cloudProgress = cloudProgressQuery.currentData?.find((entry) =>
    entry.examId === exam && entry.bookId === bookId && entry.chapterId === chapterId);
  const progressTotal = questions.length || cloudProgress?.totalQuestions || summary.total;
  const progressSolved = Math.max(summary.solved,
    Math.min(progressTotal, cloudProgress?.completedQuestions ?? 0));
  const progressPercent = progressTotal ? Math.round((progressSolved / progressTotal) * 100) : 0;
  const chapterComplete = progressTotal > 0 && progressSolved >= progressTotal;
  const [questionFilter, setQuestionFilter] = useState<'all' | 'unsolved' | 'solved'>('all');
  const [topicFilter, setTopicFilter] = useState('all');
  const [topicPickerVisible, setTopicPickerVisible] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const topicNames = useMemo(() => [...new Set(questions.map(questionTopic))], [questions]);
  const filteredQuestions = questions.filter((question) =>
    (topicFilter === 'all' || questionTopic(question) === topicFilter) &&
    (questionFilter === 'all' ||
      Boolean(progress.states[question.id]?.solved) === (questionFilter === 'solved')));
  const activeQuestionIndex = Math.min(questionIndex, Math.max(filteredQuestions.length - 1, 0));
  const activeQuestion = filteredQuestions[activeQuestionIndex];
  const currentError = contentQuery.error
    ? getContentErrorMessage(contentQuery.error, 'Could not load chapter exercises.')
    : null;

  function clearProgress() {
    const clear = () => {
      progress.clearAll();
      setQuestionFilter('all');
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Clear every solved marker and saved answer for this chapter?')) clear();
      return;
    }
    Alert.alert('Clear chapter progress?', 'Solved markers and saved answers for this chapter will be reset.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear all', style: 'destructive', onPress: clear },
    ]);
  }

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.screenScroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          eyebrow={subject}
          title={chapterTitle || 'Chapter test'}
          titleSize={18}
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace({
              pathname: '/(tabs)/study/chapter',
              params: {
                exam,
                book: bookId,
                bookTitle,
                chapter: chapterId,
                chapterTitle,
                subject,
              },
            });
          }}
          right={(
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear this chapter's saved progress"
              onPress={clearProgress}
              style={styles.clearButton}
            >
              <Ionicons name="refresh-outline" size={14} color={colors.error} />
              <Text style={styles.clearLabel}>Clear all</Text>
            </Pressable>
          )}
        />

        <View style={styles.summaryCard}>
          <View style={styles.summaryCopy}>
            <Text style={styles.summaryTitle}>{chapterComplete ? 'Chapter complete' : 'Chapter practice'}</Text>
            <Text style={styles.summaryCaption}>
              {progressSolved}/{progressTotal} solved · {summary.correct} correct · {summary.wrong} wrong
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: summary.solved === 0, selected: questionFilter === 'solved' }}
            disabled={summary.solved === 0}
            onPress={() => {
              setQuestionFilter((value) => value === 'solved' ? 'all' : 'solved');
              setQuestionIndex(0);
            }}
            style={[styles.completedButton, questionFilter === 'solved' && styles.completedButtonActive]}
          >
            <Text style={[styles.completedLabel, questionFilter === 'solved' && styles.completedLabelActive]}>
              {questionFilter === 'solved' ? 'All questions' : 'Review solved'}
            </Text>
          </Pressable>
          <View style={styles.progressLine}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
            </View>
            <Text style={styles.percentLabel}>{progressPercent}%</Text>
          </View>
        </View>

        {contentQuery.isLoading || !progress.ready ? (
          <StatePanel state="loading" message="Restoring your saved answers…" />
        ) : currentError ? (
          <StatePanel state="error" message={currentError} onRetry={() => void contentQuery.refetch()} />
        ) : questions.length === 0 ? (
          <StatePanel state="empty" message="No exercise questions are available for this chapter yet." />
        ) : (
          <>
            {progress.storageError || cloudProgressQuery.error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {progress.storageError ?? getContentErrorMessage(cloudProgressQuery.error, 'Could not load cloud study progress.')}
              </Text>
            ) : null}
            <View style={styles.practiceToolbar}>
              <View style={styles.filterRow} accessibilityRole="tablist">
                {([
                  ['all', 'All'],
                  ['unsolved', 'To practise'],
                  ['solved', 'Solved'],
                ] as const).map(([filter, label]) => (
                  <FilterChip
                    key={filter}
                    label={label}
                    selected={questionFilter === filter}
                    onPress={() => {
                      setQuestionFilter(filter);
                      setQuestionIndex(0);
                    }}
                  />
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Choose topic. Current topic: ${topicFilter === 'all' ? 'All topics' : topicFilter}`}
                accessibilityState={{ expanded: topicPickerVisible }}
                onPress={() => setTopicPickerVisible(true)}
                style={styles.topicPickerButton}
              >
                <Ionicons name="list-outline" size={18} color={colors.primary} />
                <Text numberOfLines={1} style={styles.topicPickerLabel}>
                  {topicFilter === 'all' ? 'All topics' : topicFilter}
                </Text>
                <Ionicons name="chevron-down" size={17} color={colors.textSecondary} />
              </Pressable>
            </View>
            {activeQuestion ? (
              <>
                <View style={styles.questionProgress}>
                  <View style={styles.questionProgressCopy}>
                    <Text style={styles.questionProgressTitle}>
                      Question {activeQuestionIndex + 1} of {filteredQuestions.length}
                    </Text>
                    <Text style={styles.questionProgressCaption}>
                      {summary.solved} of {summary.total} completed
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, {
                      width: `${filteredQuestions.length ? ((activeQuestionIndex + 1) / filteredQuestions.length) * 100 : 0}%`,
                    }]} />
                  </View>
                </View>
                <StudyQuestionCard
                  key={activeQuestion.id}
                  question={activeQuestion}
                  state={progress.states[activeQuestion.id] ?? emptyQuestionState}
                  onUpdate={(update) => progress.updateQuestion(activeQuestion.id, update)}
                />
                <View style={styles.questionNavigation}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={activeQuestionIndex === 0}
                    onPress={() => setQuestionIndex((index) => Math.max(0, index - 1))}
                    style={[styles.pageButton, styles.previousButton, activeQuestionIndex === 0 && styles.pageButtonDisabled]}
                  >
                    <Ionicons name="arrow-back" size={17} color={activeQuestionIndex === 0 ? colors.textMuted : colors.primary} />
                    <Text style={[styles.pageButtonLabel, styles.previousButtonLabel]}>Previous</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={activeQuestionIndex >= filteredQuestions.length - 1}
                    onPress={() => setQuestionIndex((index) => Math.min(filteredQuestions.length - 1, index + 1))}
                    style={[styles.pageButton, styles.nextButton, activeQuestionIndex >= filteredQuestions.length - 1 && styles.pageButtonDisabled]}
                  >
                    <Text style={[styles.pageButtonLabel, styles.nextButtonLabel]}>Next question</Text>
                    <Ionicons name="arrow-forward" size={17} color={colors.white} />
                  </Pressable>
                </View>
              </>
            ) : (
              <View style={styles.filterEmpty}>
                <Ionicons name="checkmark-circle-outline" size={27} color={colors.primary} />
                <Text style={styles.filterEmptyText}>
                  {questionFilter === 'solved'
                    ? 'No completed questions in this topic yet.'
                    : 'All questions in this topic are completed. Great work!'}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
      <Modal
        visible={topicPickerVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setTopicPickerVisible(false)}
      >
        <Pressable style={styles.topicModalBackdrop} onPress={() => setTopicPickerVisible(false)}>
          <Pressable style={styles.topicModal} onPress={(event) => event.stopPropagation()}>
            <View style={styles.topicModalHeader}>
              <View style={styles.topicModalHeading}>
                <Text style={styles.topicModalTitle}>Choose a topic</Text>
                <Text style={styles.topicModalSubtitle}>Practice one topic at a time.</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close topic selector"
                onPress={() => setTopicPickerVisible(false)}
                style={styles.topicModalClose}
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <ScrollView style={styles.topicModalList} showsVerticalScrollIndicator={false}>
              {(['all', ...topicNames]).map((topic) => {
                const selected = topicFilter === topic;
                const count = topic === 'all'
                  ? questions.length
                  : questions.filter((question) => questionTopic(question) === topic).length;
                return (
                  <Pressable
                    key={topic}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setTopicFilter(topic);
                      setQuestionIndex(0);
                      setTopicPickerVisible(false);
                    }}
                    style={[styles.topicChoice, selected && styles.topicChoiceSelected]}
                  >
                    <View style={styles.topicChoiceCopy}>
                      <Text style={[styles.topicChoiceTitle, selected && styles.topicChoiceTitleSelected]}>
                        {topic === 'all' ? 'All topics' : topic}
                      </Text>
                      <Text style={styles.topicChoiceCount}>
                        {count} {count === 1 ? 'question' : 'questions'}
                      </Text>
                    </View>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'chevron-forward'}
                      size={20}
                      color={selected ? colors.primary : colors.textMuted}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  screenScroll: { flex: 1 },
  container: { flexGrow: 1, gap: spacing.sm, paddingBottom: spacing.md },
  clearButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.errorSoft, borderWidth: 1, borderColor: colors.errorTint },
  clearLabel: { color: colors.error, fontSize: 11, fontWeight: '800' },
  summaryCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 9, padding: 12, borderRadius: 17, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  summaryCopy: { flex: 1, gap: 3 },
  summaryTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  summaryCaption: { color: colors.textSecondary, fontSize: 11 },
  completedButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.primaryTint },
  completedButtonActive: { backgroundColor: colors.primary },
  completedLabel: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  completedLabelActive: { color: colors.white },
  progressLine: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 9 },
  progressTrack: { flex: 1, height: 7, overflow: 'hidden', borderRadius: 4, backgroundColor: colors.primaryTint },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: colors.primary },
  percentLabel: { width: 36, color: colors.primary, fontSize: 11, fontWeight: '900', textAlign: 'right' },
  practiceToolbar: { gap: spacing.sm, paddingHorizontal: 2 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  topicPickerButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  topicPickerLabel: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '700' },
  topicModalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(15, 23, 42, 0.48)' },
  topicModal: { width: '100%', maxWidth: 440, maxHeight: '80%', gap: spacing.md, padding: spacing.md, borderRadius: 22, backgroundColor: colors.white },
  topicModalHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  topicModalHeading: { flex: 1, gap: 4 },
  topicModalTitle: { color: colors.text, fontSize: 19, fontWeight: '900' },
  topicModalSubtitle: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  topicModalClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.background },
  topicModalList: { flexGrow: 0 },
  topicChoice: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  topicChoiceSelected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  topicChoiceCopy: { flex: 1, gap: 3 },
  topicChoiceTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  topicChoiceTitleSelected: { color: colors.primary, fontWeight: '900' },
  topicChoiceCount: { color: colors.textSecondary, fontSize: 11 },
  questionProgress: { gap: 7, paddingHorizontal: 2 },
  questionProgressCopy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  questionProgressTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  questionProgressCaption: { color: colors.textSecondary, fontSize: 11 },
  questionNavigation: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs },
  pageButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 15 },
  previousButton: { flex: 0.8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  nextButton: { flex: 1.2, backgroundColor: colors.primary },
  pageButtonDisabled: { opacity: 0.5 },
  pageButtonLabel: { fontSize: 13, fontWeight: '800' },
  previousButtonLabel: { color: colors.primary },
  nextButtonLabel: { color: colors.white },
  filterEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  filterEmptyText: { maxWidth: 280, color: colors.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  questionCard: { gap: spacing.md, padding: 18, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  questionSolved: { borderColor: colors.primaryLight },
  questionHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  questionNumberBadge: { minWidth: 42, height: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 13, backgroundColor: colors.primaryTint },
  questionSection: { color: colors.primary, fontSize: 13, fontWeight: '900', textTransform: 'uppercase' },
  questionNumber: { color: colors.primary, fontSize: 14, fontWeight: '900' },
  questionLocation: { flex: 1, gap: 2 },
  questionSubsection: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  questionText: { color: colors.text, fontSize: 17, lineHeight: 26, fontWeight: '600' },
  structuredValue: { gap: 5 },
  structuredNested: { paddingLeft: 8, borderLeftWidth: 1, borderLeftColor: colors.border },
  structuredEntry: { gap: 3 },
  structuredLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  structuredText: { color: colors.text, fontSize: 16, lineHeight: 25 },
  layoutRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  layoutText: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 25 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F8FAFC' },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  optionCorrect: { borderColor: colors.primaryLight, backgroundColor: colors.primaryTint },
  optionWrong: { borderColor: colors.error, backgroundColor: colors.errorSoft },
  optionKey: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: '#E2E8F0' },
  optionKeySelected: { backgroundColor: colors.primary },
  optionKeyLabel: { color: colors.textSecondary, fontSize: 13, fontWeight: '800' },
  optionKeyLabelSelected: { color: colors.white },
  optionText: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 24 },
  questionImage: { width: '100%', height: 230, marginVertical: 5 },
  solveButton: { minHeight: 47, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  solvedButton: { borderColor: colors.primary, backgroundColor: colors.primary },
  solveLabel: { color: colors.primary, fontSize: 13, fontWeight: '800' },
  solvedLabel: { color: colors.white },
  answerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  answerToggle: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, borderRadius: 12, backgroundColor: '#F1F5F9' },
  answerToggleLabel: { color: colors.text, fontSize: 13, fontWeight: '800' },
  answerPanel: { gap: 7, padding: 15, borderRadius: 15, borderLeftWidth: 4, borderLeftColor: colors.primary, backgroundColor: colors.primaryTint },
  solutionPanel: { gap: 7, padding: 15, borderRadius: 15, borderLeftWidth: 4, borderLeftColor: colors.primary, backgroundColor: colors.primaryTint },
  answerHeading: { color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 0.9 },
  answerText: { color: colors.text, fontSize: 16, lineHeight: 25 },
  note: { color: colors.warningNote, fontSize: 14, lineHeight: 21, padding: 12, borderRadius: 12, backgroundColor: colors.warningTint },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  stateText: { color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  error: { color: colors.error, textAlign: 'center', fontSize: 12 },
  retry: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 14, backgroundColor: colors.primary },
  retryLabel: { color: colors.white, fontWeight: '700' },
});
