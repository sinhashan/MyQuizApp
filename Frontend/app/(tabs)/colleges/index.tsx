import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ScreenWrapper } from '../../../src/components/ScreenWrapper';
import { colors, spacing, typography } from '../../../src/theme';

export default function CollegesScreen() {
  const router = useRouter();

  return (
    <ScreenWrapper style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heading}>
          <Text style={styles.title}>Your college journey</Text>
          <Text style={styles.subtitle}>Choose what you’d like to explore</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(tabs)/colleges/cutoff')}
          style={({ pressed }) => [styles.card, styles.cutoffCard, pressed && styles.pressed]}
        >
          <View style={[styles.icon, styles.cutoffIcon]}>
            <Ionicons name="podium-outline" size={24} color={colors.primary} />
          </View>
          <View style={styles.cardCopy}>
            <Text style={styles.cardTitle}>College Cutoff</Text>
            <Text style={styles.cardSubtitle}>Explore colleges and compare closing ranks</Text>
          </View>
          <View style={[styles.arrow, styles.cutoffArrow]}>
            <Ionicons name="arrow-forward" size={18} color={colors.primary} />
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(tabs)/colleges/rank')}
          style={({ pressed }) => [styles.card, styles.rankCard, pressed && styles.pressed]}
        >
          <View style={[styles.icon, styles.rankIcon]}>
            <Ionicons name="school-outline" size={24} color={colors.successDark} />
          </View>
          <View style={styles.cardCopy}>
            <Text style={styles.cardTitle}>Predict College</Text>
            <Text style={styles.cardSubtitle}>Find college options from your exam rank</Text>
          </View>
          <View style={[styles.arrow, styles.rankArrow]}>
            <Ionicons name="arrow-forward" size={18} color={colors.successDark} />
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(tabs)/colleges/syllabus')}
          style={({ pressed }) => [styles.card, styles.syllabusCard, pressed && styles.pressed]}
        >
          <View style={[styles.icon, styles.syllabusIcon]}>
            <Ionicons name="document-text-outline" size={24} color={colors.warningDark} />
          </View>
          <View style={styles.cardCopy}>
            <Text style={styles.cardTitle}>Exam Syllabus</Text>
            <Text style={styles.cardSubtitle}>Browse syllabus PDFs by exam</Text>
          </View>
          <View style={[styles.arrow, styles.syllabusArrow]}>
            <Ionicons name="arrow-forward" size={18} color={colors.warningDark} />
          </View>
        </Pressable>

      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  content: { gap: spacing.sm, paddingBottom: spacing.xl },
  heading: { gap: 2, marginBottom: 2 },
  title: { color: colors.text, fontSize: 20, lineHeight: 24, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, ...typography.label },
  card: {
    minHeight: 88,
    height: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  cutoffCard: {},
  rankCard: {},
  syllabusCard: {},
  icon: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  cutoffIcon: { backgroundColor: colors.primaryTint },
  rankIcon: { backgroundColor: colors.successTint },
  syllabusIcon: { backgroundColor: colors.warningTint },
  cardCopy: { flex: 1, gap: 5 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  cardSubtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  arrow: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  cutoffArrow: { backgroundColor: colors.primaryTint },
  rankArrow: { backgroundColor: colors.successTint },
  syllabusArrow: { backgroundColor: colors.warningTint },
  pressed: { opacity: 0.75 },
});
