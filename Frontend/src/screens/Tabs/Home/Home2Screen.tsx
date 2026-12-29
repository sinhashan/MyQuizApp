import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { ScreenHeader } from '../../../components/ScreenHeader';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { colors, spacing } from '../../../theme';
import { Card } from '../../../components/Card';
import { isExamId } from '../../../types/exam.types';

export function Home2Screen() {
  const router = useRouter();
  const { exam } = useLocalSearchParams<{ exam?: string }>();
  const examId = isExamId(exam) ? exam : undefined;
  const data = [
    {
      title: 'Year Wise',
      subtitle: 'Browse questions by year',
      icon: 'calendar-outline' as const,
      mode: 'year-wise' as const,
    },
    {
      title: 'Chapter Wise',
      subtitle: 'Browse questions by chapter',
      icon: 'book-outline' as const,
      mode: 'chapter-wise' as const,
    },
  ];

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <ScreenHeader title="Choose how to practice" subtitle="Select a question set" titleSize={24} />

        <View style={styles.cardRow}>
          {data.map((item) => (
            <Card
              key={item.mode}
              title={item.title}
              layout="horizontal"
              subtitle={item.subtitle}
              onPress={
                examId
                  ? () =>
                      router.push({
                        pathname: '/(tabs)/home/3',
                        params: { exam: examId, mode: item.mode },
                      })
                  : undefined
              }
              icon={
                <Ionicons
                  name={item.icon}
                  size={34}
                  color={colors.primary}
                />
              }
            />
          ))}
        </View>
        {!examId && (
          <Text style={styles.error}>
            Exam selection is missing. Go back and choose an exam.
          </Text>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'flex-start',
    gap: spacing.lg,
    paddingTop: spacing.lg,
  },
  cardRow: {
    gap: spacing.md,
    width: '100%',
  },
  error: {
    color: colors.error,
    fontSize: 14,
  },
});
