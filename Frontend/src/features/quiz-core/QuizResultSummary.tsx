import { Text, View } from 'react-native';
import type { DailyResult } from './model';
import { quizStyles as styles } from './styles';

export function QuizResultSummary({ result, sourceLabel = 'Official server result. Answer keys are not stored in the backend.' }: {
  result: DailyResult;
  sourceLabel?: string;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.heading}>{result.title}</Text>
      <Text style={styles.small}>{result.quizDate} · Submitted {new Date(result.submittedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</Text>
      <Text style={styles.heading}>Score: {result.score} / {result.maxScore}</Text>
      <View style={styles.row}>
        <View style={styles.stat}><Text style={styles.title}>{result.correctCount}</Text><Text style={styles.muted}>Correct</Text></View>
        <View style={styles.stat}><Text style={styles.title}>{result.wrongCount}</Text><Text style={styles.muted}>Wrong</Text></View>
        <View style={styles.stat}><Text style={styles.title}>{result.unansweredCount}</Text><Text style={styles.muted}>Unanswered</Text></View>
      </View>
      <Text style={styles.small}>{sourceLabel}</Text>
    </View>
  );
}
