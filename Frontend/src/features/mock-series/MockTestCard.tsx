import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { colors } from '../../theme';
import { quizStyles as styles } from '../quiz-core/styles';

export function MockTestCard() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Open your series mock tests"
      onPress={() => router.push('/(tabs)/home/mock-test')}
      style={({ pressed }) => [styles.homeCard, pressed && styles.homeCardPressed]}
    >
      <View style={styles.homeCardIcon}>
        <Ionicons name="trophy-outline" size={23} color={colors.primary} />
      </View>
      <View style={styles.homeCardCopy}>
        <Text style={styles.title}>Mock tests</Text>
        <Text style={styles.muted}>
          Daily, weekly & monthly tests for your exam
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
    </Pressable>
  );
}
