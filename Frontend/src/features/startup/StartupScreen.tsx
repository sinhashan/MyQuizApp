import { Image } from 'expo-image';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { CustomButton } from '../../components/Button';
import { colors, spacing } from '../../theme';

export const STARTUP_SPLASH_DURATION_MS = 2000;

export function StartupScreen({
  showBranding,
  error,
  onRetry,
  onReady,
  onBrandingDisplayed,
  onBrandingError,
}: {
  showBranding: boolean;
  error?: string | null;
  onRetry?: () => void;
  onReady?: () => void;
  onBrandingDisplayed?: () => void;
  onBrandingError?: () => void;
}) {
  return (
    <View style={[styles.container, showBranding && styles.brandingContainer]} onLayout={onReady}>
      {showBranding ? <StatusBar style="light" /> : null}
      {showBranding ? (
        <Image
          source={require('../../../assets/splash_pro.gif')}
          contentFit="cover"
          autoplay
          style={styles.brandingBackground}
          accessibilityLabel="MyQuizApp splash screen"
          onDisplay={onBrandingDisplayed}
          onError={(event) => {
            console.warn('[startup] Splash GIF could not be displayed.', event.error);
            onBrandingError?.();
          }}
        />
      ) : error ? (
        <View style={styles.errorState}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          <CustomButton title="Retry" onPress={onRetry} />
        </View>
      ) : (
        <ActivityIndicator style={styles.progress} size="large" color={colors.primary} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  brandingContainer: { overflow: 'hidden', backgroundColor: '#253D73' },
  brandingBackground: StyleSheet.absoluteFill,
  progress: { marginTop: spacing.lg },
  errorState: { maxWidth: 360, alignSelf: 'stretch', gap: spacing.md, marginTop: spacing.lg },
  error: { color: colors.error, textAlign: 'center', fontSize: 13 },
});
