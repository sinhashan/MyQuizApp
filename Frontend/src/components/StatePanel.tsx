import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { CustomButton } from './Button';
import { colors, spacing } from '../theme';

interface StatePanelProps {
  state: 'loading' | 'error' | 'empty';
  message: string;
  onRetry?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}

// Standard loading / error / empty panel used across screens.
export function StatePanel({ state, message, onRetry, icon }: StatePanelProps) {
  if (state === 'loading') {
    return (
      <View style={styles.state}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.text}>{message}</Text>
      </View>
    );
  }
  if (state === 'error') {
    return (
      <View style={styles.state}>
        <Ionicons name="cloud-offline-outline" size={32} color={colors.error} />
        <Text accessibilityRole="alert" style={styles.text}>{message}</Text>
        {onRetry ? <CustomButton title="Try again" onPress={onRetry} /> : null}
      </View>
    );
  }
  return (
    <View style={styles.state}>
      <Ionicons name={icon ?? 'library-outline'} size={30} color={colors.textSecondary} />
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  text: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});