import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../theme';

interface LoaderProps {
  label?: string;
  fullScreen?: boolean;
  color?: string;
}

// Simple centered loading indicator.
export function Loader({ label = 'Loading...', fullScreen = false, color = colors.primary }: LoaderProps) {
  return (
    <View style={[styles.container, fullScreen && styles.fullScreen]}>
      <ActivityIndicator size="large" color={color} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  fullScreen: {
    flex: 1,
  },
  label: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 14,
  },
});
