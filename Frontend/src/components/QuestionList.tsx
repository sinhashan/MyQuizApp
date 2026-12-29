import { FlatList, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../theme';
import type { QuestionRecord } from '../types/exam.types';
import { getQuestionContent } from '../utils/question-content';
import { ContentImage } from './ContentImage';
import { QuestionText } from './QuestionText';

interface QuestionListProps {
  questions: QuestionRecord[];
  startIndex?: number;
  refreshing?: boolean;
  onRefresh?: () => void;
}

export function QuestionList({ questions, startIndex = 0, refreshing = false, onRefresh }: QuestionListProps) {
  return (
    <FlatList
      data={questions}
      keyExtractor={(question, index) => `${String(question.id ?? question.sequence ?? 'question')}:${startIndex + index}`}
      initialNumToRender={3}
      maxToRenderPerBatch={3}
      windowSize={5}
      contentContainerStyle={styles.list}
      showsVerticalScrollIndicator={false}
      refreshing={refreshing}
      onRefresh={onRefresh}
      renderItem={({ item: question, index }) => {
        const content = getQuestionContent(question);
        return (
          <View style={styles.question}>
            <Text style={styles.questionNumber}>Question {startIndex + index + 1}</Text>
            {content.exam ? <Text style={styles.exam}>{content.exam}</Text> : null}
            {content.topic ? <Text style={styles.exam}>Topic: {content.topic}</Text> : null}
            {content.type ? <Text style={styles.exam}>{content.type}</Text> : null}
            {content.prompt ? <QuestionText value={content.prompt} selectable style={styles.prompt} /> : null}
            {content.questionImages.map((uri) => (
              <ContentImage key={uri} uri={uri} label="Question illustration" onRetry={onRefresh} />
            ))}
            {content.options.map((option) => (
              <View key={option.label} style={styles.optionGroup}>
                <QuestionText
                  value={`${option.label}. ${option.text ?? ''}`}
                  selectable
                  style={[styles.option, option.isCorrect && styles.answer]}
                />
                {option.images.map((uri) => (
                  <ContentImage key={uri} uri={uri} label={`Option ${option.label}`} onRetry={onRefresh} />
                ))}
              </View>
            ))}
            {content.optionImages.map((uri) => (
              <ContentImage key={uri} uri={uri} label="Option illustration" onRetry={onRefresh} />
            ))}
            {content.answer ? (
              <QuestionText value={`Answer: ${content.answer}`} selectable style={styles.answer} />
            ) : null}
            {content.solution ? (
              <QuestionText value={content.solution} selectable style={styles.solution} />
            ) : null}
            {content.solutionImages.map((uri) => (
              <ContentImage key={uri} uri={uri} label="Solution illustration" onRetry={onRefresh} />
            ))}
          </View>
        );
      }}
      ListEmptyComponent={<Text style={styles.empty}>No questions found in this file.</Text>}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  question: {
    gap: spacing.sm,
    padding: spacing.lg,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  questionNumber: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  exam: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  prompt: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
  },
  optionGroup: {
    gap: spacing.xs,
  },
  option: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
  answer: {
    fontWeight: '700',
    color: colors.primary,
  },
  solution: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  empty: {
    color: colors.textSecondary,
    textAlign: 'center',
    padding: spacing.lg,
  },
});
