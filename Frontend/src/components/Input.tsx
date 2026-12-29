import { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, spacing, theme, typography } from '../theme';

interface CustomInputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  secure?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
}

// Reusable labeled input with error state.
export function CustomInput({
  label,
  error,
  secure = false,
  style,
  containerStyle,
  onFocus,
  onBlur,
  accessibilityLabel,
  ...rest
}: CustomInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={styles.label}>{label}</Text>
      ) : null}
      <TextInput
        {...rest}
        accessibilityLabel={accessibilityLabel ?? label}
        secureTextEntry={rest.secureTextEntry ?? secure}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, focused && styles.focused, error ? styles.error : null, style]}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); onBlur?.(event); }}
      />
      {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  label: {
    ...typography.label,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.textPrimary,
    ...typography.body,
    backgroundColor: colors.white,
  },
  error: {
    borderColor: colors.error,
  },
  focused: {
    borderColor: colors.primary,
  },
  errorText: {
    ...typography.caption,
    color: colors.error,
    marginTop: spacing.xs,
  },
});
