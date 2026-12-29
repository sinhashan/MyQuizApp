import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
  requestPermission,
  subscribeToTopic,
} from '@react-native-firebase/messaging';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, PermissionsAndroid, Platform } from 'react-native';

import { contentApi } from '../../redux/api/contentApi';
import { useAppDispatch, useAppSelector } from '../../redux/hooks';
import { savePushDeviceToken } from '../../services/pushNotifications';
import { MOCK_TEST_CADENCES, MOCK_TEST_EXAMS } from '../mock-tests/model';

function openNotification(router: ReturnType<typeof useRouter>, data?: Record<string, unknown>) {
  if (data?.type === 'social_challenge' &&
      typeof data.challengeId === 'string' && data.challengeId.length > 0) {
    router.push(`/(tabs)/social/challenge/${encodeURIComponent(data.challengeId)}`);
    return;
  }
  if (data?.type === 'mock_test') {
    const exam = data.exam;
    const cadence = data.cadence;
    const date = data.date;
    if (typeof exam === 'string' && MOCK_TEST_EXAMS.includes(exam as (typeof MOCK_TEST_EXAMS)[number]) &&
        typeof cadence === 'string' && MOCK_TEST_CADENCES.includes(cadence as (typeof MOCK_TEST_CADENCES)[number]) &&
        typeof date === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(date)) {
      router.push({
        pathname: '/(tabs)/home/mock-test',
        params: { exam, cadence, date },
      });
    } else {
      router.push('/(tabs)/home/mock-test');
    }
    return;
  }
  router.push('/(tabs)');
}

export function PushNotifications() {
  const user = useAppSelector((state) => state.auth.user);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const registering = useRef(false);
  const registeredForUser = useRef<string | null>(null);
  const permissionAskedForUser = useRef<string | null>(null);
  const registerRef = useRef<() => Promise<void>>(async () => {});

  registerRef.current = async () => {
    if (Platform.OS !== 'android' || !user || registering.current ||
        registeredForUser.current === user.id) return;
    registering.current = true;
    try {
      const messaging = getMessaging();
      if (Platform.Version >= 33) {
        const notificationPermission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
        if (notificationPermission) {
          const current = await PermissionsAndroid.check(notificationPermission);
          if (!current) {
            const wasAsked = await AsyncStorage.getItem(`notification-permission-asked:${user.id}`);
            if (wasAsked === 'true' || permissionAskedForUser.current === user.id) return;
            permissionAskedForUser.current = user.id;
            const result = await PermissionsAndroid.request(notificationPermission);
            await AsyncStorage.setItem(`notification-permission-asked:${user.id}`, 'true');
            if (result !== PermissionsAndroid.RESULTS.GRANTED) return;
          }
        }
      }
      const permission = await requestPermission(messaging);
      if (permission !== AuthorizationStatus.AUTHORIZED &&
          permission !== AuthorizationStatus.PROVISIONAL) return;
      await registerDeviceForRemoteMessages(messaging);
      const token = await getToken(messaging);
      if (!token) throw new Error('Firebase returned an empty notification token.');
      await savePushDeviceToken(token);
      await subscribeToTopic(messaging, 'all_users');
      registeredForUser.current = user.id;
    } catch (error) {
      console.warn('[notifications] Push registration failed; it will retry while the app is active.', error);
    } finally {
      registering.current = false;
    }
  };

  useEffect(() => {
    if (!user) return undefined;
    registeredForUser.current = null;
    void registerRef.current();
    const unsubscribeToken = onTokenRefresh(getMessaging(), () => {
      registeredForUser.current = null;
      void registerRef.current();
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void registerRef.current();
    });
    return () => {
      unsubscribeToken();
      appState.remove();
    };
  }, [user?.id]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const messaging = getMessaging();
    const unsubscribeForeground = onMessage(messaging, () => {
      if (user?.id) {
        dispatch(contentApi.util.invalidateTags([{ type: 'NotificationInbox', id: user.id }]));
      }
    });
    const unsubscribeOpened = onNotificationOpenedApp(messaging, (message) => {
      openNotification(router, message.data);
    });
    void getInitialNotification(messaging).then((message) => {
      if (message) openNotification(router, message.data);
    }).catch((error: unknown) => {
      console.warn('[notifications] Initial notification could not be read.', error);
    });
    return () => {
      unsubscribeForeground();
      unsubscribeOpened();
    };
  }, [dispatch, router, user?.id]);

  return null;
}
