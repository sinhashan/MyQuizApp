import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, theme, typography } from '../theme';

interface CardProps {
  title: string;
  subtitle: string;
  icon: ReactNode;
  onPress?: () => void;
  layout?: 'vertical' | 'horizontal';
  compact?: boolean;
}

export function Card({
  title,
  subtitle,
  icon,
  onPress,
  layout = 'vertical',
  compact = false,
}: CardProps) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.card,
        layout === 'horizontal' && styles.horizontalCard,
        compact && styles.compactCard,
        pressed && styles.pressed,
      ]}
    >
      {layout === 'horizontal' ? (
        <View style={styles.horizontalHeader}>
          <View style={styles.icon}>{icon}</View>
          <View style={styles.horizontalContent}>
            <Text style={styles.horizontalTitle}>{title}</Text>
            <Text style={styles.horizontalSubtitle}>{subtitle}</Text>
          </View>
        </View>
      ) : (
        <>
          <View style={[styles.icon, compact && styles.compactIcon]}>{icon}</View>
          <Text numberOfLines={2} style={[styles.title, compact && styles.compactTitle]}>{title}</Text>
          <Text numberOfLines={2} style={[styles.subtitle, compact && styles.compactSubtitle]}>{subtitle}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '47%',
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: theme.radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  horizontalCard: {
    width: '100%',
    minHeight: 80,
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  compactCard: {
    minHeight: 174,
    height: 174,
    padding: 16,
    gap: 8,
  },
  pressed: {
    opacity: 0.8,
  },
  horizontalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  horizontalContent: {
    flex: 1,
    gap: spacing.xs,
  },
  horizontalTitle: {
    ...typography.bodyBold,
    color: colors.text,
  },
  horizontalSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  icon: {
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
  },
  compactIcon: {
    height: 52,
  },
  title: {
    ...typography.bodyBold,
    color: colors.text,
    textAlign: 'center',
  },
  compactTitle: {
    minHeight: 42,
    fontSize: 14,
    lineHeight: 20,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  compactSubtitle: {
    minHeight: 34,
    fontSize: 12,
    lineHeight: 17,
  },
});

export default Card;
