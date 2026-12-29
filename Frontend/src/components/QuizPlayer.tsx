import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePreventRemove } from 'expo-router';
import { ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ContentImage } from './ContentImage';
import { QuestionText } from './QuestionText';
import { ScreenWrapper } from './ScreenWrapper';
import { colors, spacing } from '../theme';
import { ChallengeQuestionAction } from '../features/social/ChallengeQuestionAction';
import type { QuestionChallengeSource } from '../features/social/types';
import type { NumericalAnswerMode } from '../utils/numerical-answer';
import { isAllowedNumericalInput } from '../utils/numerical-answer';

export interface QuizPlayerOption {
  value: string;
  label: string;
  text?: string;
  images?: string[];
  isCorrect?: boolean;
}

export interface QuizPlayerQuestion {
  id: string;
  prompt?: string;
  type?: string;
  topic?: string;
  answerMode?: NumericalAnswerMode;
  subject?: string;
  marks?: number;
  wrongMarks?: number;
  questionImages: string[];
  optionImages?: string[];
  options: QuizPlayerOption[];
  answer?: string;
  explanation?: string;
  explanationImages?: string[];
}

interface QuizPlayerProps {
  title: string;
  modeLabel: string;
  questions: QuizPlayerQuestion[];
  selected: Record<number, string>;
  visited: Set<number>;
  marked: Set<number>;
  currentIndex: number;
  questionCount?: number;
  challengeSource?: QuestionChallengeSource | null;
  timerText?: string;
  details?: ReactNode;
  notice?: ReactNode;
  disabled?: boolean;
  canSubmit?: boolean;
  submitting?: boolean;
  navigationAllowed?: boolean;
  submitError?: string | null;
  submitLabel?: string;
  confirmTitle?: string;
  confirmMessage?: string;
  showMark?: boolean;
  showClear?: boolean;
  readOnly?: boolean;
  onAnswer(index: number, value: string): void;
  onClear?(index: number): void;
  onNavigate(index: number): void;
  onToggleMark?(): void;
  onSubmit(): void;
  onExit(): void;
  onRetry?(): void;
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

export function QuizPlayer({
  title, modeLabel, questions, selected, visited, marked, currentIndex, questionCount, challengeSource, timerText,
  details, notice, disabled = false, canSubmit = true, submitting = false, navigationAllowed = false,
  submitError, submitLabel = 'End quiz',
  confirmTitle = 'Submit quiz?', confirmMessage = 'Your current answers will be submitted.',
  showMark = true, showClear = false, readOnly = false, onAnswer, onClear, onNavigate,
  onToggleMark, onSubmit, onExit, onRetry,
}: QuizPlayerProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [allowExit, setAllowExit] = useState(false);
  const onExitRef = useRef(onExit);
  const [drawerProgress] = useState(() => new Animated.Value(0));
  onExitRef.current = onExit;
  usePreventRemove(!readOnly && !allowExit && !navigationAllowed, () => setConfirmOpen(true));
  useEffect(() => {
    if (allowExit) onExitRef.current();
  }, [allowExit]);
  const question = questions[currentIndex];
  if (!question) return <Text style={styles.error}>Question content is not available.</Text>;
  const freeResponse = question.answerMode === 'numeric' || question.options.length === 0;

  const answeredCount = Object.keys(selected).length;
  const totalQuestions = questionCount ?? questions.length;
  const unvisitedCount = Math.max(0, totalQuestions - visited.size);
  const markedCount = [...marked].filter((index) => !selected[index]).length;
  const answeredMarkedCount = [...marked].filter((index) => !!selected[index]).length;
  const canAnswer = !readOnly && !disabled && !submitting;

  function navigateTo(index: number) {
    if (index < 0 || index >= questions.length) return;
    onNavigate(index);
  }

  function endQuiz() {
    if (!canSubmit) return;
    onSubmit();
  }

  function exitQuiz() {
    setConfirmOpen(false);
    setAllowExit(true);
  }

  function openDrawer() {
    setMenuOpen(true);
    drawerProgress.setValue(0);
    Animated.timing(drawerProgress, { toValue: 1, duration: 240, useNativeDriver: true }).start();
  }

  function closeDrawer(afterClose?: () => void) {
    Animated.timing(drawerProgress, { toValue: 0, duration: 210, useNativeDriver: true })
      .start(({ finished }) => {
        if (!finished) return;
        setMenuOpen(false);
        afterClose?.();
      });
  }

  return (
    <ScreenWrapper style={styles.screen}>
      <StatusBar hidden />
      <View style={styles.topBar}>
        <View style={styles.titleContainer}>
          <Text numberOfLines={1} style={styles.quizTitle}>{title}</Text>
          <Text style={styles.modeLabel}>{modeLabel}</Text>
        </View>
        {timerText ? (
          <View style={styles.timer}>
            <Ionicons name="time-outline" size={17} color={colors.primary} />
            <Text style={styles.timerText}>{timerText}</Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open question navigator and quiz menu"
          onPress={openDrawer}
          style={styles.menuButton}
        >
          <View style={styles.menuLine} />
          <View style={[styles.menuLine, styles.menuLineMedium]} />
          <View style={[styles.menuLine, styles.menuLineShort]} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.contentScroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {details}
        {submitting && !confirmOpen ? (
          <View style={styles.submissionStatus}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.mutedText}>Submitting your test and saving your result…</Text>
          </View>
        ) : null}
        {notice}
        <View style={styles.questionCard}>
          <View style={styles.questionHeading}>
            <Text style={styles.questionNumber}>Question {currentIndex + 1}</Text>
            <Text style={styles.questionTotal}>of {totalQuestions}</Text>
          </View>
          {challengeSource ? <ChallengeQuestionAction key={JSON.stringify(challengeSource)} source={challengeSource} /> : null}
          {question.subject ? <Text style={styles.questionType}>{question.subject}</Text> : null}
          {question.topic ? <Text style={styles.questionType}>Topic: {question.topic}</Text> : null}
          {question.type ? <Text style={styles.questionType}>{question.type}</Text> : null}
          {question.prompt ? <QuestionText value={question.prompt} selectable style={styles.prompt} /> : null}
          {question.questionImages.map((uri) => (
            <ContentImage key={uri} uri={uri} label="Question illustration" />
          ))}
          {(question.marks !== undefined || question.wrongMarks !== undefined) ? (
            <Text style={styles.questionType}>
              {question.marks !== undefined ? `${question.marks} marks` : ''}
              {question.wrongMarks ? ` · ${question.wrongMarks} for a wrong answer` : ''}
            </Text>
          ) : null}
          {freeResponse ? (
            <View style={styles.answerSection}>
              <Text style={styles.answerLabel}>Your answer</Text>
              {readOnly ? (
                <QuestionText
                  value={selected[currentIndex]?.trim() || 'Not answered'}
                  selectable
                  style={styles.answerReview}
                />
              ) : (
                <TextInput
                  accessibilityLabel={question.answerMode === 'numeric' ? 'Numerical answer' : 'Your answer'}
                  accessibilityHint={question.answerMode === 'numeric'
                    ? 'Only digits, one decimal point, and a leading minus sign are accepted.'
                    : undefined}
                  editable={canAnswer}
                  keyboardType={question.answerMode === 'numeric' ? 'numbers-and-punctuation' : 'default'}
                  maxLength={100}
                  onChangeText={(value) => {
                    if (question.answerMode === 'numeric' && !isAllowedNumericalInput(value)) return;
                    onAnswer(currentIndex, value);
                  }}
                  placeholder={question.answerMode === 'numeric' ? 'Enter numerical answer' : 'Enter your answer'}
                  returnKeyType="done"
                  autoCorrect={false}
                  style={styles.answerInput}
                  value={selected[currentIndex] ?? ''}
                />
              )}
            </View>
          ) : (
            <View style={styles.options}>
              {question.options.map((option) => {
                const isSelected = selected[currentIndex] === option.value;
                const correct = readOnly && option.isCorrect === true;
                const incorrect = readOnly && isSelected && option.isCorrect === false;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected, disabled: !canAnswer }}
                    disabled={!canAnswer}
                    onPress={() => onAnswer(currentIndex, option.value)}
                    style={[
                      styles.option,
                      readOnly && correct ? styles.correctReviewOption : null,
                      readOnly && incorrect ? styles.incorrectReviewOption : null,
                      !readOnly && isSelected ? styles.selectedOption : null,
                    ]}
                  >
                    <View style={[
                      styles.optionLetter,
                      !readOnly && isSelected ? styles.selectedOptionLetter : null,
                      correct ? styles.correctReviewLetter : null,
                      incorrect ? styles.incorrectReviewLetter : null,
                    ]}>
                      <Text style={[
                        styles.optionLetterText,
                        (!readOnly && isSelected || correct || incorrect) ? styles.selectedOptionLetterText : null,
                      ]}>
                        {option.label}
                      </Text>
                    </View>
                    <View style={styles.optionContent}>
                      {option.text ? <QuestionText value={option.text} selectable style={styles.optionText} /> : null}
                      {option.images?.map((uri) => (
                        <View key={uri} style={styles.optionImageFrame}>
                          <ContentImage
                            maxHeight={220}
                            uri={uri}
                            label={`Option ${option.label}`}
                          />
                        </View>
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          {question.optionImages?.map((uri) => (
            <ContentImage key={uri} uri={uri} label="Option illustration" />
          ))}
          {readOnly && (question.answer || question.explanation || question.explanationImages?.length) ? (
            <View style={styles.reviewSolution}>
              {question.answer ? (
                <QuestionText value={`Correct answer: ${question.answer}`} style={styles.correctAnswer} />
              ) : null}
              {question.explanation ? (
                <QuestionText value={question.explanation} style={styles.solutionText} />
              ) : null}
              {question.explanationImages?.map((uri) => (
                <ContentImage key={uri} uri={uri} label="Answer explanation" />
              ))}
            </View>
          ) : null}
          {showClear && selected[currentIndex] !== undefined && onClear ? (
            <Pressable
              accessibilityRole="button"
              disabled={!canAnswer}
              onPress={() => onClear(currentIndex)}
              style={styles.clearButton}
            >
              <Text style={styles.reviewButtonText}>Clear answer</Text>
            </Pressable>
          ) : null}
        </View>
        {submitError ? (
          <View style={styles.errorPanel}>
            <Text accessibilityRole="alert" style={styles.error}>{submitError}</Text>
            {onRetry ? (
              <Pressable accessibilityRole="button" disabled={submitting} onPress={onRetry} style={styles.retryButton}>
                <Text style={styles.retryButtonText}>Retry submission</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.bottomBar}>
        {currentIndex > 0 ? (
          <Pressable accessibilityRole="button" disabled={disabled || submitting}
            onPress={() => navigateTo(currentIndex - 1)} style={styles.navButton}>
            <Ionicons name="chevron-back" size={18} color={colors.text} />
            <Text style={styles.navButtonText}>Previous</Text>
          </Pressable>
        ) : <View />}
        <Pressable
          accessibilityRole="button"
          disabled={disabled || submitting || (currentIndex === questions.length - 1 && !canSubmit)}
          onPress={() => {
            if (currentIndex === questions.length - 1 && !canSubmit) return;
            if (readOnly && currentIndex === questions.length - 1) onExit();
            else if (currentIndex === questions.length - 1) setConfirmOpen(true);
            else navigateTo(currentIndex + 1);
          }}
          style={[styles.navButton, styles.nextButton,
            (disabled || submitting || (currentIndex === questions.length - 1 && !canSubmit)) && styles.disabledButton]}
        >
          <Text style={styles.nextButtonText}>
            {currentIndex === questions.length - 1
              ? !canSubmit ? 'Loading questions…' : readOnly ? 'Back to history' : submitLabel
              : 'Next'}
          </Text>
          {currentIndex !== questions.length - 1 && <Ionicons name="chevron-forward" size={18} color={colors.white} />}
        </Pressable>
      </View>

      {showMark && !readOnly && onToggleMark ? (
        <Pressable accessibilityRole="button" disabled={disabled || submitting}
          onPress={onToggleMark} style={styles.reviewButton}>
          <Ionicons name={marked.has(currentIndex) ? 'bookmark' : 'bookmark-outline'}
            size={18} color={colors.primary} />
          <Text style={styles.reviewButtonText}>
            {marked.has(currentIndex) ? 'Remove review mark' : 'Mark for review'}
          </Text>
        </Pressable>
      ) : null}

      <Modal visible={menuOpen} transparent animationType="none" onRequestClose={() => closeDrawer()}>
        <View style={styles.drawerBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close question navigator"
            onPress={() => closeDrawer()} style={styles.drawerScrim}>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.drawerScrimColor,
              { opacity: drawerProgress }]} />
          </Pressable>
          <Animated.View style={[styles.drawerPanel, {
            transform: [{ translateX: drawerProgress.interpolate({ inputRange: [0, 1], outputRange: [420, 0] }) }],
          }]}>
            <View style={styles.drawerHeader}>
              <View style={styles.drawerHeading}>
                <Text style={styles.drawerTitle}>{title}</Text>
                <Text style={styles.mutedText}>{readOnly ? 'Attempt review' : 'Question navigator'}</Text>
              </View>
              <Pressable accessibilityRole="button" onPress={() => closeDrawer()} style={styles.closeButton}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            {timerText ? (
              <View style={styles.drawerTimer}>
                <Ionicons name="time-outline" size={18} color={colors.primary} />
                <Text style={styles.drawerTimerText}>{timerText} remaining</Text>
              </View>
            ) : null}
            <View style={styles.paletteCard}>
              <View style={styles.stats}>
                <Text style={styles.statText}>Not visited {unvisitedCount}</Text>
                <Text style={styles.statText}>Not answered {questions.length - answeredCount}</Text>
                <Text style={styles.statText}>Answered {answeredCount}</Text>
                <Text style={styles.statText}>Marked {markedCount + answeredMarkedCount}</Text>
              </View>
              <View style={styles.legend}>
                <Legend color={colors.border} label="Not visited" />
                <Legend color={colors.error} label="Not answered" />
                <Legend color={colors.success} label="Answered" />
                <Legend color={colors.marked} label="Marked for review" />
                <Legend color={colors.infoDark} label="Answered & marked" />
              </View>
              <ScrollView style={styles.paletteScroll} contentContainerStyle={styles.palette}
                nestedScrollEnabled showsVerticalScrollIndicator>
                {questions.map((_, index) => {
                  const hasAnswer = !!selected[index];
                  const isMarked = marked.has(index);
                  const color = isMarked
                    ? hasAnswer ? colors.infoDark : colors.marked
                    : hasAnswer ? colors.success : visited.has(index) ? colors.error : colors.white;
                  return (
                    <Pressable key={index} accessibilityRole="button"
                      accessibilityLabel={`Question ${index + 1}${hasAnswer ? ', answered' : ''}${isMarked ? ', marked for review' : ''}`}
                      accessibilityState={{ selected: currentIndex === index }}
                      onPress={() => { navigateTo(index); closeDrawer(); }}
                      style={[styles.paletteNumber, { backgroundColor: color },
                        !visited.has(index) && styles.unvisitedNumber,
                        currentIndex === index && styles.currentNumber]}>
                      <Text style={[styles.paletteNumberLabel,
                        (hasAnswer || isMarked || visited.has(index)) && styles.filledNumberLabel]}>
                        {index + 1}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <Pressable accessibilityRole="button" disabled={disabled || submitting || !canSubmit}
              onPress={() => closeDrawer(() => { if (readOnly) onExit(); else setConfirmOpen(true); })}
              style={[styles.drawerEndButton, (disabled || submitting || !canSubmit) && styles.disabledButton]}>
              <Text style={styles.drawerEndButtonLabel}>
                {!canSubmit ? 'LOADING QUESTIONS…' : readOnly ? 'BACK TO HISTORY' : submitLabel.toUpperCase()}
              </Text>
            </Pressable>
          </Animated.View>
        </View>
      </Modal>

      <Modal
        visible={confirmOpen && !navigationAllowed}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!submitting) setConfirmOpen(false);
        }}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmPanel}>
            <Text style={styles.confirmTitle}>{confirmTitle}</Text>
            <Text style={styles.confirmMessage}>{confirmMessage}</Text>
            <Text style={styles.confirmMessage}>
              {answeredCount} answered · {totalQuestions - answeredCount} unanswered
            </Text>
            {submitError ? <Text accessibilityRole="alert" style={styles.error}>{submitError}</Text> : null}
            <Pressable accessibilityRole="button"
              disabled={submitting || !canSubmit || (disabled && !submitError)} onPress={endQuiz}
              accessibilityState={{
                disabled: submitting || !canSubmit || (disabled && !submitError),
                busy: submitting,
              }}
              style={[styles.confirmButton,
                (submitting || !canSubmit || (disabled && !submitError)) && styles.disabledButton]}>
              <View style={styles.confirmButtonContent}>
                {submitting ? <ActivityIndicator size="small" color={colors.white} /> : null}
                <Text style={styles.confirmButtonText}>{submitting ? 'Submitting…' : submitLabel}</Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => setConfirmOpen(false)}
              style={[styles.cancelButton, submitting && styles.disabledButton]}
            >
              <Text style={styles.navButtonText}>Continue quiz</Text>
            </Pressable>
            {!canSubmit && !readOnly ? (
              <Pressable
                accessibilityRole="button"
                disabled={submitting}
                onPress={exitQuiz}
                style={[styles.cancelButton, submitting && styles.disabledButton]}
              >
                <Text style={styles.navButtonText}>Leave without submitting</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.md, gap: spacing.sm },
  topBar: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  menuButton: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center', gap: 5,
    borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  menuLine: { width: 22, height: 2, borderRadius: 1, backgroundColor: colors.text },
  menuLineMedium: { width: 15 },
  menuLineShort: { width: 9 },
  titleContainer: { flex: 1, gap: 2 },
  quizTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  modeLabel: { fontSize: 11, color: colors.textSecondary },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm, borderRadius: 10, backgroundColor: colors.primaryTint },
  timerText: { color: colors.primary, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  contentScroll: { flex: 1 },
  content: { gap: spacing.md, paddingBottom: spacing.md },
  submissionStatus: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.md, borderRadius: 12, backgroundColor: colors.primaryTint },
  paletteCard: { flex: 1, gap: spacing.sm, padding: spacing.md, backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.border, borderStyle: 'dotted', borderRadius: 12 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  statText: { fontSize: 11, color: colors.textSecondary },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: colors.border },
  legendLabel: { fontSize: 10, color: colors.textSecondary },
  paletteScroll: { flex: 1, minHeight: 128 },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  paletteNumber: { width: 34, height: 32, alignItems: 'center', justifyContent: 'center',
    borderRadius: 6, borderWidth: 1, borderColor: colors.border },
  unvisitedNumber: { backgroundColor: colors.neutralSoft },
  currentNumber: { borderWidth: 2, borderColor: colors.primary },
  paletteNumberLabel: { fontSize: 10, fontWeight: '600', color: colors.textSecondary },
  filledNumberLabel: { color: colors.white },
  questionCard: { gap: spacing.md, padding: spacing.lg, backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.border, borderRadius: 16 },
  questionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  questionNumber: { fontSize: 17, fontWeight: '700', color: colors.primary },
  questionTotal: { fontSize: 13, color: colors.textSecondary },
  questionType: { fontSize: 12, color: colors.textSecondary },
  prompt: { fontSize: 17, lineHeight: 26, color: colors.text },
  options: { gap: spacing.sm },
  answerSection: { gap: spacing.sm },
  answerLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  answerInput: { minHeight: 50, paddingHorizontal: spacing.md, borderRadius: 12,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
    color: colors.text, fontSize: 17 },
  answerReview: { minHeight: 50, padding: spacing.md, borderRadius: 12,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background,
    color: colors.text, fontSize: 17 },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.md,
    borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  selectedOption: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  correctReviewOption: { borderColor: colors.success, backgroundColor: colors.successTint },
  incorrectReviewOption: { borderColor: colors.error, backgroundColor: colors.errorTint },
  optionLetter: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, backgroundColor: colors.neutralSoft },
  selectedOptionLetter: { backgroundColor: colors.primary },
  correctReviewLetter: { backgroundColor: colors.success },
  incorrectReviewLetter: { backgroundColor: colors.error },
  optionLetterText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  selectedOptionLetterText: { color: colors.white },
  optionContent: { flex: 1, gap: spacing.sm },
  optionText: { flex: 1, fontSize: 15, lineHeight: 23, color: colors.text },
  optionImageFrame: { width: '100%', overflow: 'hidden', borderRadius: 8,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  reviewSolution: { gap: spacing.sm, paddingTop: spacing.sm },
  correctAnswer: { color: colors.success, fontWeight: '700' },
  solutionText: { fontSize: 14, lineHeight: 22, color: colors.textSecondary },
  bottomBar: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  navButton: { minHeight: 46, minWidth: 112, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 4, paddingHorizontal: spacing.md, borderRadius: 12,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  navButtonText: { fontSize: 14, fontWeight: '600', color: colors.text },
  nextButton: { borderColor: colors.primary, backgroundColor: colors.primary },
  nextButtonText: { fontSize: 14, fontWeight: '700', color: colors.white },
  reviewButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: spacing.xs },
  reviewButtonText: { fontSize: 13, fontWeight: '600', color: colors.primary },
  drawerBackdrop: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end',
    backgroundColor: 'transparent' },
  drawerScrim: { flex: 1 },
  drawerScrimColor: { backgroundColor: 'rgba(0,0,0,0.42)' },
  drawerPanel: { width: '88%', maxWidth: 420, padding: spacing.lg, gap: spacing.md,
    backgroundColor: colors.background },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  drawerHeading: { flex: 1, gap: 3 },
  drawerTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  mutedText: { fontSize: 12, color: colors.textSecondary },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center',
    borderRadius: 20, backgroundColor: colors.white },
  drawerTimer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.md, borderRadius: 10, backgroundColor: colors.primaryTint },
  drawerTimerText: { color: colors.primary, fontWeight: '700', fontVariant: ['tabular-nums'] },
  drawerEndButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, backgroundColor: colors.primary },
  drawerEndButtonLabel: { color: colors.white, fontSize: 13, fontWeight: '700', letterSpacing: 0.5 },
  disabledButton: { opacity: 0.5 },
  confirmBackdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.overlay },
  confirmPanel: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing.md,
    padding: spacing.lg, borderRadius: 16, backgroundColor: colors.surface },
  confirmTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  confirmMessage: { fontSize: 14, lineHeight: 21, color: colors.textSecondary },
  confirmButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, backgroundColor: colors.primary },
  confirmButtonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  confirmButtonText: { color: colors.white, fontWeight: '700' },
  cancelButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
  clearButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  errorPanel: { gap: spacing.sm, padding: spacing.md, borderRadius: 12, backgroundColor: colors.surface },
  error: { color: colors.error },
  retryButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center',
    borderRadius: 10, backgroundColor: colors.primary },
  retryButtonText: { color: colors.white, fontWeight: '700' },
});
