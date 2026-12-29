import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Provider } from 'react-redux';

import { GuestSessionBanner } from '../src/components/GuestSessionBanner';
import { PushNotifications } from '../src/features/notifications/PushNotifications';
import { AcceptedChallengeNotifier } from '../src/features/social/AcceptedChallengeNotifier';
import { startAuthBootstrap } from '../src/features/startup/authBootstrap';
import { STARTUP_SPLASH_DURATION_MS, StartupScreen } from '../src/features/startup/StartupScreen';
import { useAppSelector } from '../src/redux/hooks';
import { setupContentListeners } from '../src/redux/setupContentListeners';
import { store } from '../src/redux/store';
import { colors } from '../src/theme';

if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync().catch(() => {
    console.warn('[startup] Native splash could not be retained.');
  });
  SplashScreen.setOptions({ duration: 200, fade: true });
}

function AppNavigator() {
  const { isAuthenticated, isLoading, initializationError } = useAppSelector((state) => state.auth);
  const lifecycle = useRef<ReturnType<typeof startAuthBootstrap> | null>(null);
  const nativeSplashHidden = useRef(false);
  const splashPlaybackStarted = useRef(false);
  const splashPlaybackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const splashSafetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [brandSplashElapsed, setBrandSplashElapsed] = useState(false);
  const finishBrandSplash = useCallback(() => {
    if (splashPlaybackTimer.current) clearTimeout(splashPlaybackTimer.current);
    if (splashSafetyTimer.current) clearTimeout(splashSafetyTimer.current);
    splashPlaybackTimer.current = null;
    splashSafetyTimer.current = null;
    setBrandSplashElapsed(true);
  }, []);
  const startSplashPlaybackTimer = useCallback(() => {
    if (splashPlaybackStarted.current) return;
    splashPlaybackStarted.current = true;
    splashPlaybackTimer.current = setTimeout(finishBrandSplash, STARTUP_SPLASH_DURATION_MS);
  }, [finishBrandSplash]);
  const hideNativeSplash = useCallback(() => {
    if (nativeSplashHidden.current || Platform.OS === 'web') return;
    nativeSplashHidden.current = true;
    SplashScreen.hide();
  }, []);

  useEffect(() => {
    const stopContentListeners = setupContentListeners(store.dispatch);
    lifecycle.current = startAuthBootstrap(store);
    return () => {
      lifecycle.current?.dispose();
      lifecycle.current = null;
      stopContentListeners();
    };
  }, []);

  useEffect(() => {
    splashSafetyTimer.current = setTimeout(finishBrandSplash, 10_000);
    return () => {
      if (splashPlaybackTimer.current) clearTimeout(splashPlaybackTimer.current);
      if (splashSafetyTimer.current) clearTimeout(splashSafetyTimer.current);
    };
  }, [finishBrandSplash]);

  useEffect(() => {
    if (!isLoading && !initializationError) hideNativeSplash();
  }, [isLoading, initializationError, hideNativeSplash]);

  if (!brandSplashElapsed || isLoading || initializationError) {
    return (
      <StartupScreen
        showBranding={!brandSplashElapsed}
        error={initializationError}
        onRetry={() => lifecycle.current?.retry()}
        onReady={hideNativeSplash}
        onBrandingDisplayed={startSplashPlaybackTimer}
        onBrandingError={finishBrandSplash}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <GuestSessionBanner />
      <AcceptedChallengeNotifier />
      <PushNotifications />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={isAuthenticated} redirectTo="index">
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
        <Stack.Protected guard={!isAuthenticated} redirectTo="index">
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  return (
    <Provider store={store}>
      <StatusBar style="dark" />
      <AppNavigator />
    </Provider>
  );
}
