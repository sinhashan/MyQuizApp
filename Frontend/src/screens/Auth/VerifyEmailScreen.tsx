import { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { CustomButton } from '../../components/Button';
import { Loader } from '../../components/Loader';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useAuth } from '../../hooks/useAuth';
import { errorMessage } from '../../services/auth.service';
import { openGmail } from '../../services/openGmail';
import { colors, spacing } from '../../theme';

export function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; fresh?: string }>();
  const { isAuthenticated, resendVerificationEmail, checkEmailVerified, logout } = useAuth();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resending, setResending] = useState(false);
  const [checking, setChecking] = useState(false);
  const email = typeof params.email === 'string' ? params.email : '';
  const isFreshSignup = params.fresh === '1';

  useEffect(() => {
    if (isAuthenticated) router.replace('/(tabs)/home');
  }, [isAuthenticated, router]);

  const handleOpenGmail = async () => {
    setError('');
    try {
      await openGmail();
    } catch {
      setNotice('Could not open Gmail. Please open your email app manually.');
    }
  };

  const handleResend = async () => {
    setError('');
    setNotice('');
    try {
      setResending(true);
      await resendVerificationEmail();
      setNotice('A new link is on its way. Check your inbox and spam folder.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setResending(false);
    }
  };

  const handleCheck = async () => {
    setError('');
    setNotice('');
    try {
      setChecking(true);
      const verified = await checkEmailVerified();
      if (verified) {
        router.replace('/(tabs)/home');
        return;
      }
      setNotice('Not yet confirmed. Tap the link in the email first, then check again.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setChecking(false);
    }
  };

  const handleUseDifferentAccount = async () => {
    setError('');
    try {
      await logout();
    } catch {
      console.warn('[auth] Sign-out cleanup had an issue; returning to login anyway.');
    }
    router.replace('/(auth)/login');
  };

  useEffect(() => {
    if (!error || !/session ended|log in again|already registered/i.test(error)) return;
    const timer = setTimeout(() => router.replace('/(auth)/login'), 2500);
    return () => clearTimeout(timer);
  }, [error, router]);

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/(auth)/login')} style={styles.backButton}>
              <Ionicons name="arrow-back" size={22} color={colors.text} />
              <Text style={styles.backText}>Back to login</Text>
            </Pressable>
            <View style={styles.logoBox}>
              <Image source={require('../../../assets/myquizapp-logo.png')} style={styles.logo} />
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.iconBox}>
              <Ionicons name="mail-open-outline" size={38} color={colors.primary} />
            </View>
            <Text style={styles.title}>Check your email</Text>
            <Text style={styles.body}>
              {isFreshSignup ? 'Your account is created.' : 'Your account is not confirmed yet.'}
              {' '}Open the email{email ? ` sent to ${email}` : ''} and tap the confirmation link.
            </Text>

            <View style={styles.steps}>
              <Text style={styles.step}>1. Open Gmail and find the email.</Text>
              <Text style={styles.step}>2. Tap the confirmation link.</Text>
              <Text style={styles.step}>3. Come back and tap “I have confirmed”.</Text>
            </View>

            <Text style={styles.hint}>Can&apos;t find it? Check your spam folder.</Text>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}

            {checking ? (
              <Loader label="Checking..." />
            ) : (
              <CustomButton title="I have confirmed" onPress={() => void handleCheck()} disabled={resending} />
            )}
            <CustomButton
              title="Open Gmail"
              variant="secondary"
              onPress={() => void handleOpenGmail()}
              disabled={resending || checking}
            />
            {resending ? (
              <Loader label="Sending..." />
            ) : (
              <CustomButton
                title="Send the link again"
                variant="ghost"
                onPress={() => void handleResend()}
                disabled={checking}
              />
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleUseDifferentAccount()}
              disabled={resending || checking}
              style={styles.linkButton}
            >
              <Text style={styles.linkText}>Use a different account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxl,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 8,
  },
  backText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  logoBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  logo: { width: '100%', height: '100%', resizeMode: 'cover' },
  card: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  iconBox: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primaryTint,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  body: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  steps: {
    backgroundColor: colors.neutralTint,
    borderRadius: 14,
    padding: spacing.md,
    gap: 9,
  },
  step: { color: colors.text, fontSize: 13, lineHeight: 20 },
  hint: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  error: { color: colors.error, fontSize: 13, textAlign: 'center' },
  notice: { color: colors.successDark, fontSize: 13, textAlign: 'center' },
  linkButton: { alignItems: 'center', paddingVertical: 4 },
  linkText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
});
