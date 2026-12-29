import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export async function openGmail(): Promise<void> {
  const targets = Platform.OS === 'android'
    ? [
      'intent://mail.google.com/#Intent;scheme=https;package=com.google.android.gm;end',
      'https://mail.google.com',
    ]
    : Platform.OS === 'ios'
      ? [
        'googlegmail://',
        'https://mail.google.com',
      ]
      : ['https://mail.google.com'];

  let lastError: unknown;
  for (const target of targets) {
    try {
      await Linking.openURL(target);
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Could not open Gmail.');
}
