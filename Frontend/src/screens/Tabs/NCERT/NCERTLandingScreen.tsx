import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { colors, spacing, theme, typography } from '../../../theme';

export function NCERTLandingScreen() {
  const router = useRouter();

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>STUDY LIBRARY</Text>
          <Text accessibilityRole="header" style={styles.title}>Explore NCERT</Text>
          <Text style={styles.subtitle}>Choose what you would like to study.</Text>
        </View>
        <View style={styles.cards}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="NCERT Books"
            onPress={() => router.push('/(tabs)/formulas/ncert-books')}
            style={({ pressed }) => [styles.card, styles.activeCard, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Ionicons name="book-outline" size={28} color={colors.primary} />
            </View>
            <View style={styles.cardCopy}>
              <Text style={styles.cardTitle}>NCERT Books</Text>
              <Text style={styles.subtitle}>Class 11 and 12 books with exercises.</Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color={colors.primary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="NCERT Exampler"
            onPress={() => router.push('/(tabs)/home/8')}
            style={({ pressed }) => [styles.card, styles.activeCard, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Ionicons name="document-text-outline" size={28} color={colors.primary} />
            </View>
            <View style={styles.cardCopy}>
              <Text style={styles.cardTitle}>NCERT Exampler</Text>
              <Text style={styles.subtitle}>Browse subjects, books, and practice questions.</Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color={colors.primary} />
          </Pressable>
        </View>
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.md },
  header: { gap: spacing.sm, paddingVertical: spacing.md },
  eyebrow: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  title: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  cards: { gap: spacing.md },
  card: { minHeight: 116, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  activeCard: { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  icon: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.md, backgroundColor: colors.surface },
  cardCopy: { flex: 1, gap: spacing.xs },
  cardTitle: { ...typography.title, color: colors.text },
  pressed: { opacity: 0.8 },
});
