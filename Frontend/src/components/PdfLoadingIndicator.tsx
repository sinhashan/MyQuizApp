import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../theme';

export function PdfLoadingIndicator({
  progress,
  label,
  compact = false,
}: {
  progress: number;
  label: string;
  compact?: boolean;
}) {
  const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));

  return (
    <View pointerEvents="none" style={[styles.container, compact && styles.compact]}>
      <View style={styles.row}>
        <ActivityIndicator size={compact ? 'small' : 'large'} color={colors.primary} />
        <Text style={styles.label}>{label} · {percent}%</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  compact: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    right: spacing.md,
    bottom: undefined,
    alignSelf: 'center',
    minHeight: 52,
    padding: spacing.sm,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.94)',
    elevation: 3,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  label: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
  track: { width: '100%', maxWidth: 280, height: 7, overflow: 'hidden', borderRadius: 99, backgroundColor: colors.border },
  fill: { height: '100%', borderRadius: 99, backgroundColor: colors.primary },
});
