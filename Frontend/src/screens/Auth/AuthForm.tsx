import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useRouter } from 'expo-router';

import { CustomButton } from '../../components/Button';
import { CustomInput } from '../../components/Input';
import { Loader } from '../../components/Loader';
import { useAuth } from '../../hooks/useAuth';
import { appConstants } from '../../constants/appConstants';
import { errorMessage } from '../../services/auth.service';
import { colors, spacing } from '../../theme';

const isSupportedGoogleRuntime =
  Platform.OS === 'android' &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

export function AuthForm() {
  const router = useRouter();
  const {
    isAuthenticated,
    loginWithGoogle,
    loginWithAnonymous,
    loginWithEmail,
    getGuestRemainingMinutes,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [anonymousLoading, setAnonymousLoading] = useState(false);
  const [guestMinutes, setGuestMinutes] = useState<number | null>(null);
  const isNativePlatform = Platform.OS === 'android' || Platform.OS === 'ios';
  const isBusy = emailLoading || googleLoading || anonymousLoading;

  useEffect(() => {
    if (isAuthenticated) router.replace('/(tabs)/home');
  }, [isAuthenticated, router]);

  useEffect(() => {
    let cancelled = false;
    void getGuestRemainingMinutes().then((minutes) => {
      if (!cancelled) setGuestMinutes(minutes);
    });
    return () => { cancelled = true; };
  }, [getGuestRemainingMinutes]);

  const handleEmailSignIn = async () => {
    setError('');
    setNotice('');
    try {
      setEmailLoading(true);
      const { emailVerified } = await loginWithEmail({ email, password });
      if (!emailVerified) {
        router.push({ pathname: '/(auth)/verify-email', params: { email: email.trim() } });
        return;
      }
      router.replace('/(tabs)/home');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    if (!isSupportedGoogleRuntime) {
      setError('Google sign-in is available in the Android app.');
      return;
    }
    try {
      setGoogleLoading(true);
      if (!appConstants.googleWebClientId.endsWith('.apps.googleusercontent.com') ||
        !appConstants.googleWebClientId.startsWith(`${appConstants.firebaseMessagingSenderId}-`)) {
        throw new Error('Google sign-in is not configured for this app.');
      }
      const { GoogleSignin, isSuccessResponse } =
        await import('@react-native-google-signin/google-signin');
      GoogleSignin.configure({ webClientId: appConstants.googleWebClientId });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      await GoogleSignin.signOut();
      const response = await GoogleSignin.signIn();
      if (!isSuccessResponse(response)) {
        return;
      }
      if (!response.data.idToken) throw new Error('Google sign-in did not return a token.');
      await loginWithGoogle(response.data.idToken);
      router.replace('/(tabs)/home');
    } catch (failure) {
      const code = failure && typeof failure === 'object' && 'code' in failure
        ? String((failure as { code?: unknown }).code)
        : '';
      if (code === 'SIGN_IN_CANCELLED' || code === 'ERR_CANCELED') {
        return;
      }
      setError(errorMessage(failure));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleAnonymousSignIn = async () => {
    setError('');
    setNotice('');
    try {
      setAnonymousLoading(true);
      await loginWithAnonymous();
      router.replace('/(tabs)/home');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setAnonymousLoading(false);
    }
  };

  return (
    <View style={styles.form}>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}

      <CustomInput
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        containerStyle={styles.inputContainer}
      />
      <View style={styles.passwordWrap}>
        <CustomInput
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secureTextEntry={!passwordVisible}
          autoComplete="password"
          textContentType="password"
          onSubmitEditing={() => void handleEmailSignIn()}
          returnKeyType="go"
          containerStyle={styles.passwordContainer}
          style={styles.passwordInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
          onPress={() => setPasswordVisible((visible) => !visible)}
          style={styles.eyeButton}
        >
          <Ionicons name={passwordVisible ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.textMuted} />
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({
          pathname: '/(auth)/forgot-password',
          params: email.trim() ? { email: email.trim() } : undefined,
        })}
        disabled={isBusy}
        style={styles.forgotButton}
      >
        <Text style={styles.forgotText}>Forgot password?</Text>
      </Pressable>

      {emailLoading ? (
        <Loader label="Signing in..." />
      ) : (
        <CustomButton
          title="Sign In"
          onPress={() => void handleEmailSignIn()}
          disabled={isBusy || !email.trim() || !password}
        />
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/(auth)/create-account')}
        disabled={isBusy}
        style={styles.createButton}
      >
        <Text style={styles.createText}>New here? <Text style={styles.createStrong}>Create account</Text></Text>
      </Pressable>

      <View style={styles.separator}>
        <View style={styles.line} />
        <Text style={styles.or}>OR</Text>
        <View style={styles.line} />
      </View>

      {googleLoading ? (
        <Loader label="Opening Google..." />
      ) : (
        <CustomButton
          title="Continue with Google"
          variant="secondary"
          onPress={() => void handleGoogleSignIn()}
          disabled={!isSupportedGoogleRuntime || isBusy}
        />
      )}

      <View style={styles.guestSection}>
        <View style={styles.guestHeader}>
          <Text style={styles.guestTitle}>Try as guest</Text>
          <Text style={styles.guestBadge}>30 min free</Text>
        </View>
        <Text style={styles.guestHelper}>
          Guest time keeps counting down when the app is closed.
          {guestMinutes !== null ? ` About ${guestMinutes} minutes left.` : ''}
        </Text>
        {anonymousLoading ? (
          <Loader label="Starting guest mode..." />
        ) : (
          <CustomButton
            title="Start Guest Mode"
            variant="secondary"
            onPress={() => void handleAnonymousSignIn()}
            disabled={isBusy || !isNativePlatform}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  inputContainer: { marginBottom: 0 },
  passwordWrap: { position: 'relative' },
  passwordContainer: { marginBottom: 0 },
  passwordInput: { paddingRight: 52 },
  eyeButton: { position: 'absolute', right: 14, top: 13, padding: 4 },
  forgotButton: { alignSelf: 'flex-end', paddingVertical: 5 },
  forgotText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  createButton: { alignItems: 'center', paddingVertical: 8 },
  createText: { color: colors.textSecondary, fontSize: 13 },
  createStrong: { color: colors.primary, fontWeight: '700' },
  separator: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
  guestSection: {
    marginTop: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  guestHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  guestTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  guestBadge: {
    color: colors.primary,
    backgroundColor: colors.primaryTint,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: '700',
  },
  guestHelper: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  error: { color: colors.error, fontSize: 13, textAlign: 'center' },
  notice: { color: colors.successDark, fontSize: 13, textAlign: 'center' },
});
