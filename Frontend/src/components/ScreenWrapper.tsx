import { type ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppSelector } from '../redux/hooks';
import { colors, spacing } from '../theme';

// SafeAreaView + StatusBar wrapper for every screen.
export function ScreenWrapper({
  children,
  style,
  ...rest
}: ViewProps & { children: ReactNode }) {
  const isGuest = useAppSelector((state) => state.auth.user?.isAnonymous === true);
  return (
    <SafeAreaView style={styles.safe} edges={isGuest ? ['bottom'] : ['top', 'bottom']}>
      <View style={[styles.container, isGuest && styles.guestContainer, style]} {...rest}>
        {children}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 1100,
    alignSelf: 'center',
  },
  guestContainer: {
    paddingTop: spacing.sm,
  },
});
