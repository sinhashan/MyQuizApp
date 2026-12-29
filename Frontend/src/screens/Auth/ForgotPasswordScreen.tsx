import { useState } from 'react';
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
import { CustomInput } from '../../components/Input';
import { Loader } from '../../components/Loader';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useAuth } from '../../hooks/useAuth';
import { errorMessage } from '../../services/auth.service';
import { openGmail } from '../../services/openGmail';
import { colors, spacing } from '../../theme';

export function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { forgotPassword } = useAuth();
  const initialEmail = typeof params.email === 'string' ? params.email : '';
  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const handleGetLink = async () => {
    setError('');
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    try {
      setLoading(true);
      await forgotPassword(email);
      setSent(true);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  };

  const handleOpenGmail = async () => {
    setError('');
    try {
      await openGmail();
    } catch {
      setError('Could not open Gmail. Please open your email app manually.');
    }
  };

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/(auth)/login')}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={22} color={colors.text} />
              <Text style={styles.backText}>Back to Login</Text>
            </Pressable>
            <View style={styles.logoBox}>
              <Image source={require('../../../assets/myquizapp-logo.png')} style={styles.logo} />
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.iconBox}>
              <Ionicons name="lock-open-outline" size={38} color={colors.primary} />
            </View>
            <Text style={styles.title}>{sent ? 'Check your email' : 'Forgot password?'}</Text>
            <Text style={styles.body}>
              {sent
                ? `If an account exists for ${email.trim()}, a password reset link was sent. Open your email and tap the link.`
                : 'Enter your account email. We will send you a link to create a new password.'}
            </Text>

            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

            {!sent ? (
              <>
                <CustomInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="Enter your email"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  textContentType="emailAddress"
                  containerStyle={styles.inputContainer}
                  onSubmitEditing={() => void handleGetLink()}
                  returnKeyType="send"
                />
                {loading ? (
                  <Loader label="Sending link..." />
                ) : (
                  <CustomButton
                    title="Get Link"
                    onPress={() => void handleGetLink()}
                    disabled={!email.trim() || loading}
                  />
                )}
              </>
            ) : (
              <>
                <CustomButton title="Open Gmail" onPress={() => void handleOpenGmail()} />
                {loading ? (
                  <Loader label="Sending link..." />
                ) : (
                  <CustomButton
                    title="Send link again"
                    variant="secondary"
                    onPress={() => void handleGetLink()}
                    disabled={loading}
                  />
                )}
              </>
            )}

            <CustomButton
              title="Back to Login"
              variant="ghost"
              onPress={() => router.replace('/(auth)/login')}
            />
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
  body: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  inputContainer: { marginBottom: 0 },
  error: { color: colors.error, fontSize: 13, textAlign: 'center' },
});
