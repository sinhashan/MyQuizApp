import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { CustomButton } from '../../components/Button';
import { QuizPlayer } from '../../components/QuizPlayer';
import type { QuizPlayerQuestion } from '../../components/QuizPlayer';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { getContentErrorMessage } from '../../redux/api/contentApi';
import { useGetSeriesReviewQuery } from '../../redux/api/mockSeriesApi';
import { useAppSelector } from '../../redux/hooks';
import { createSeriesResultRecord } from '../backup/backupModel';
import type { LocalQuizRecord, SeriesResultBackup } from '../backup/backupModel';
import {
  getLocalQuizRecord,
  listDeletedLocalQuizRecords,
  putLocalQuizRecord,
} from '../../services/localQuizData';
import { colors } from '../../theme';
import { QuizResultSummary } from '../quiz-core/QuizResultSummary';
import { quizStyles as styles } from '../quiz-core/styles';
import { CADENCE_LABELS, seriesCoordsFromId } from './model';

export default function SeriesReviewScreen() {
  const params = useLocalSearchParams<{ quizId?: string | string[]; localRecordId?: string | string[] }>();
  const quizId = typeof params.quizId === 'string' ? params.quizId : '';
  const requestedLocalRecordId = typeof params.localRecordId === 'string' ? params.localRecordId : '';
  const localRecordId = requestedLocalRecordId || quizId;
  const coords = seriesCoordsFromId(quizId);
  const userId = useAppSelector((state) => state.auth.user?.id);
  const [deletionState, setDeletionState] = useState<{ key: string; deleted: boolean } | null>(null);
  const deletionKey = `${userId ?? ''}:${localRecordId}`;
  const deletionKnown = deletionState?.key === deletionKey;
  const isLocallyDeleted = deletionKnown && deletionState.deleted;
  const review = useGetSeriesReviewQuery(
    { userId: userId ?? '', quizId },
    { skip: !userId || !quizId || !coords || !deletionKnown || isLocallyDeleted, refetchOnMountOrArgChange: true },
  );
  const remoteData = review.currentData;
  const [localRecordState, setLocalRecordState] = useState<{
    key: string;
    record: LocalQuizRecord<SeriesResultBackup> | null;
  } | null>(null);
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSaveError, setLocalSaveError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const localRecordKey = `${userId ?? ''}:${localRecordId}`;
  const localRecord = localRecordState?.key === localRecordKey ? localRecordState.record : null;

  useEffect(() => {
    if (!userId || !localRecordId) {
      setDeletionState({ key: deletionKey, deleted: false });
      return undefined;
    }
    let active = true;
    setDeletionState(null);
    void listDeletedLocalQuizRecords(userId, 'series-result').then((records) => {
      if (active) setDeletionState({
        key: deletionKey,
        deleted: records.some((record) => record.recordId === localRecordId),
      });
    }).catch((failure: unknown) => {
      if (active) setLocalError(failure instanceof Error ? failure.message : 'Local history is unavailable.');
    });
    return () => { active = false; };
  }, [deletionKey, localRecordId, userId]);

  useEffect(() => {
    if (!userId || !localRecordId) {
      setLocalRecordState(null);
      setLocalError(null);
      return undefined;
    }
    let active = true;
    setLocalLoading(true);
    setLocalError(null);
    void getLocalQuizRecord(userId, 'series-result', localRecordId).then((record) => {
      if (active) {
        setLocalRecordState({
          key: localRecordKey,
          record: record?.recordType === 'series-result' ? record : null,
        });
      }
    }).catch((error: unknown) => {
      if (active) setLocalError(error instanceof Error ? error.message : 'Local result is unavailable.');
    }).finally(() => {
      if (active) setLocalLoading(false);
    });
    return () => { active = false; };
  }, [localRecordId, localRecordKey, userId]);

  const sourceData = remoteData ?? localRecord?.payload.review ?? null;
  const data = sourceData && localRecord
    ? {
      ...sourceData,
      result: sourceData.result ?? localRecord.payload.result,
      answersAvailable: true,
      selectedAnswers: sourceData.selectedAnswers ?? sourceData.quiz.questions.map((question) => ({
        questionId: question.id,
        selectedAnswer: localRecord.payload.selected[question.id] ?? null,
      })),
    }
    : sourceData;

  useEffect(() => {
    if (!userId || !remoteData || !coords) return;
    const savedResult = remoteData.result ?? localRecord?.payload.result;
    const savedAnswers = remoteData.selectedAnswers ?? (localRecord
      ? remoteData.quiz.questions.map((question) => ({
        questionId: question.id,
        selectedAnswer: localRecord.payload.selected[question.id] ?? null,
      }))
      : null);
    if (!savedResult || !savedAnswers) return;
    const selected = Object.fromEntries(savedAnswers.flatMap((answer) =>
      answer.selectedAnswer === null ? [] : [[answer.questionId, answer.selectedAnswer]],
    ));
    const savedReview = {
      ...remoteData,
      result: savedResult,
      answersAvailable: true,
      selectedAnswers: savedAnswers,
    };
    const updatedAt = localRecord?.payload.review?.answersAvailable
      ? localRecord.updatedAt
      : new Date().toISOString();
    void putLocalQuizRecord(
      userId,
      createSeriesResultRecord(remoteData.quiz, savedResult, selected, coords, savedReview, updatedAt),
    ).then(() => setLocalSaveError(null)).catch((error: unknown) => {
      setLocalSaveError(error instanceof Error ? error.message : 'Local review could not be saved.');
    });
  }, [coords, localRecord, remoteData, userId]);

  if (!userId) {
    return <ScreenWrapper><Text style={styles.muted}>Sign in to review your submitted test.</Text></ScreenWrapper>;
  }
  if (!coords) {
    return <ScreenWrapper><Text style={styles.muted}>This mock test review could not be opened.</Text></ScreenWrapper>;
  }
  if (!deletionKnown && localError) {
    return <ScreenWrapper><Text accessibilityRole="alert" style={styles.error}>{localError}</Text></ScreenWrapper>;
  }
  if (!deletionKnown) {
    return <ScreenWrapper><View style={styles.reviewState}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Checking local history…</Text></View></ScreenWrapper>;
  }
  if (isLocallyDeleted) {
    return (
      <ScreenWrapper>
        <View style={styles.reviewState}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>‹ History</Text></Pressable>
          <Text style={styles.muted}>This result was deleted from this device. Restore your Google Drive backup to bring it back.</Text>
        </View>
      </ScreenWrapper>
    );
  }
  if ((review.isFetching || localLoading) && !data && !localRecord) {
    return <ScreenWrapper><View style={styles.reviewState}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Loading your read-only review…</Text></View></ScreenWrapper>;
  }
  if (!data && localRecord) {
    return (
      <ScreenWrapper>
        <View style={styles.reviewState}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>‹ History</Text></Pressable>
          <QuizResultSummary result={localRecord.payload.result} />
          <Text style={styles.muted}>
            This backup has your score and selected answers, but not the answer key. Connect to the internet to load and save the detailed review.
          </Text>
          {localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}
          <CustomButton title="Retry review" variant="secondary" onPress={() => { void review.refetch(); }} loading={review.isFetching} />
        </View>
      </ScreenWrapper>
    );
  }
  if (review.error || !data) {
    return (
      <ScreenWrapper>
        <View style={styles.reviewState}>
          <Text accessibilityRole="alert" style={styles.error}>
            {getContentErrorMessage(review.error, 'Could not load this test review. Please try again.')}
          </Text>
          <CustomButton title="Retry review" variant="secondary" onPress={() => { void review.refetch(); }} loading={review.isFetching} />
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>Go back to history</Text></Pressable>
        </View>
      </ScreenWrapper>
    );
  }

  if (!data.result) {
    return (
      <ScreenWrapper>
        <View style={styles.reviewState}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>‹ History</Text></Pressable>
          <Text style={styles.muted}>This device has no saved result for this test. Restore your Drive backup to view your score and selected answers.</Text>
        </View>
      </ScreenWrapper>
    );
  }
  if (!data.answersAvailable || !data.selectedAnswers) {
    return (
      <ScreenWrapper>
        <View style={styles.reviewState}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>‹ History</Text></Pressable>
          <QuizResultSummary result={data.result} />
          <Text style={styles.muted}>Selected answers are available only from this device or your Drive backup.</Text>
        </View>
      </ScreenWrapper>
    );
  }

  const quiz = data.quiz;
  const questions: QuizPlayerQuestion[] = quiz.questions.map((question) => ({
    id: question.id,
    subject: question.subject ? `${question.subject}${question.chapter ? ` · ${question.chapter}` : ''}` : question.chapter,
    type: question.displayType,
    prompt: question.question,
    marks: question.marks,
    wrongMarks: question.wrongMarks,
    questionImages: question.questionImages ?? [],
    options: question.options.map((option, optionIndex) => ({
      value: option,
      label: String.fromCharCode(65 + optionIndex),
      text: option,
      images: question.optionImageGroups?.[optionIndex],
      isCorrect: option === question.correctAnswer,
    })),
    answer: question.correctAnswer,
    explanation: question.explanation,
    explanationImages: question.explanationImages,
  }));
  const selected = Object.fromEntries(data.selectedAnswers.flatMap((answer, index) =>
    answer.selectedAnswer === null ? [] : [[index, answer.selectedAnswer]],
  ));
  const kindLabel = `${CADENCE_LABELS[coords.cadence]} mock test review · ${coords.exam} · Test ${coords.seq}`;

  return (
    <QuizPlayer
      key={quiz.id}
      title={quiz.title}
      modeLabel="Read-only review"
      questions={questions}
      selected={selected}
      visited={new Set(questions.map((_question, index) => index))}
      marked={new Set()}
      currentIndex={Math.min(currentIndex, Math.max(0, questions.length - 1))}
      details={(
        <View style={styles.reviewState}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.reviewBack}>‹ History</Text></Pressable>
          <Text style={styles.small}>{kindLabel} · {quiz.quizDate}</Text>
          <QuizResultSummary result={data.result} />
          <Text style={styles.small}>Correct answers are green. Your incorrect choices are red.</Text>
          {localSaveError ? <Text accessibilityRole="alert" style={styles.error}>
            Review is loaded, but could not be saved locally: {localSaveError}
          </Text> : null}
        </View>
      )}
      readOnly
      showMark={false}
      onAnswer={() => undefined}
      onNavigate={setCurrentIndex}
      onSubmit={() => undefined}
      onExit={() => router.back()}
    />
  );
}
