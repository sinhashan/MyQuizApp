import { getMessaging, unsubscribeFromTopic } from '@react-native-firebase/messaging';
import { isAxiosError } from 'axios';

import { currentSessionUserId } from './auth/session';
import { apiClient } from './api/apiClient';

let activeDeviceToken: string | null = null;
let activeDeviceUserId: string | null = null;

export async function savePushDeviceToken(token: string): Promise<void> {
  const userId = currentSessionUserId();
  if (token === activeDeviceToken && userId === activeDeviceUserId) return;
  await apiClient.post('/notifications/device', { token });
  activeDeviceToken = token;
  activeDeviceUserId = userId;
}

export async function unregisterPushDevice(): Promise<void> {
  try {
    await unsubscribeFromTopic(getMessaging(), 'all_users');
  } catch (error) {
    console.warn('[notifications] Could not unsubscribe from announcement topic.', error);
  }
  if (!activeDeviceToken) return;
  const token = activeDeviceToken;
  try {
    await apiClient.delete('/notifications/device', { data: { token } });
    activeDeviceToken = null;
    activeDeviceUserId = null;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 400) {
      activeDeviceToken = null;
      activeDeviceUserId = null;
      return;
    }
    console.warn('[notifications] Could not unregister this device token.', error);
  }
}
