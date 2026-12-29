import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { CustomButton } from '../../components/Button';
import { CustomInput } from '../../components/Input';
import { Loader } from '../../components/Loader';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useAuth } from '../../hooks/useAuth';
import { errorMessage } from '../../services/auth.service';
import { openGmail } from '../../services/openGmail';
import { colors, spacing } from '../../theme';

export function CreateAccountScreen() {
  const router = useRouter();
  const {
    signUpWithEmail,
    resendVerificationEmail,
    checkEmailVerified,
    logout,
  } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verificationPopup, setVerificationPopup] = useState(false);
  const [verificationError, setVerificationError] = useState('');
  const [verificationNotice, setVerificationNotice] = useState('');
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);

  const canSubmit =
    name.trim().length > 0 &&
    email.trim().length > 0 &&
    password.length >= 6 &&
    confirmPassword.length >= 6 &&
    phone.length === 10;

  const handleCreateAccount = async () => {
    setError('');
    try {
      setLoading(true);
      await signUpWithEmail({ name, email, password, confirmPassword, phone });
      setVerificationPopup(true);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  };

  const handleOpenGmail = async () => {
    setVerificationError('');
    try {
      await openGmail();
    } catch {
      setVerificationNotice('Could not open Gmail. Please open your email app manually.');
    }
  };

  const handleCheckVerification = async () => {
    setVerificationError('');
    setVerificationNotice('');
    try {
      setCheckingVerification(true);
      const verified = await checkEmailVerified();
      if (verified) {
        setVerificationPopup(false);
        router.replace('/(tabs)/home');
        return;
      }
      setVerificationNotice('Not yet confirmed. Tap the link in the email first, then check again.');
    } catch (failure) {
      setVerificationError(errorMessage(failure));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerification = async () => {
    setVerificationError('');
    setVerificationNotice('');
    try {
      setResendingVerification(true);
      await resendVerificationEmail();
      setVerificationNotice('A new link is on its way. Check your inbox and spam folder.');
    } catch (failure) {
      setVerificationError(errorMessage(failure));
    } finally {
      setResendingVerification(false);
    }
  };

  const handleUseDifferentAccount = async () => {
    setVerificationError('');
    try {
      await logout();
    } catch {
      console.warn('[auth] Sign-out cleanup had an issue; returning to login anyway.');
    }
    setVerificationPopup(false);
    router.replace('/(auth)/login');
  };

  return (
    <ScreenWrapper>
      <Modal visible={verificationPopup} transparent animationType="fade" onRequestClose={() => undefined}>
        <View style={styles.modalBackdrop}>
          <View style={styles.verificationCard}>
            <View style={styles.envelopeIcon}>
              <Ionicons name="mail-open-outline" size={38} color={colors.primary} />
              <View style={styles.checkBadge}>
                <Ionicons name="checkmark" size={15} color={colors.white} />
              </View>
            </View>
            <Text style={styles.modalTitle}>Almost there!</Text>
            <Text style={styles.modalBody}>
              Your account is created. Please complete the verification for {email.trim()}.
            </Text>
            <View style={styles.steps}>
              <Text style={styles.step}>1. Open Gmail and find the email we sent you.</Text>
              <Text style={styles.step}>2. Tap the confirmation link inside it.</Text>
              <Text style={styles.step}>3. Come back here and tap “I have confirmed”.</Text>
            </View>
            <Text style={styles.modalHint}>Can&apos;t find it? Check your spam folder too.</Text>
            {verificationError ? <Text accessibilityRole="alert" style={styles.modalError}>{verificationError}</Text> : null}
            {verificationNotice ? <Text style={styles.modalNotice}>{verificationNotice}</Text> : null}
            {checkingVerification ? (
              <Loader label="Checking your email..." />
            ) : (
              <CustomButton
                title="I have confirmed"
                onPress={() => void handleCheckVerification()}
                disabled={resendingVerification}
              />
            )}
            <CustomButton
              title="Open Gmail"
              variant="secondary"
              onPress={() => void handleOpenGmail()}
              disabled={checkingVerification || resendingVerification}
            />
            {resendingVerification ? (
              <Loader label="Sending a new link..." />
            ) : (
              <CustomButton
                title="Send the link again"
                variant="ghost"
                onPress={() => void handleResendVerification()}
                disabled={checkingVerification}
              />
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleUseDifferentAccount()}
              disabled={checkingVerification || resendingVerification}
              style={styles.modalLinkButton}
            >
              <Text style={styles.modalLinkText}>Use a different account</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={22} color={colors.text} />
              <Text style={styles.backText}>Back</Text>
            </Pressable>
            <View style={styles.logoBox}>
              <Image source={require('../../../assets/myquizapp-logo.png')} style={styles.logo} />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>Start your learning journey today.</Text>

            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

            <View style={styles.fieldWrap}>
              <Ionicons name="person-outline" size={22} color={colors.textMuted} style={styles.fieldIcon} />
              <CustomInput
                value={name}
                onChangeText={setName}
                placeholder="Enter your full name"
                autoComplete="name"
                textContentType="name"
                maxLength={100}
                style={styles.fieldInput}
                containerStyle={styles.fieldContainer}
              />
            </View>
            <View style={styles.fieldWrap}>
              <Ionicons name="mail-outline" size={22} color={colors.textMuted} style={styles.fieldIcon} />
              <CustomInput
                value={email}
                onChangeText={setEmail}
                placeholder="Enter your email"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                style={styles.fieldInput}
                containerStyle={styles.fieldContainer}
              />
            </View>
            <View style={styles.fieldWrap}>
              <Ionicons name="lock-closed-outline" size={22} color={colors.textMuted} style={styles.fieldIcon} />
              <CustomInput
                value={password}
                onChangeText={setPassword}
                placeholder="Create password"
                secureTextEntry={!passwordVisible}
                autoComplete="new-password"
                textContentType="newPassword"
                style={styles.passwordInput}
                containerStyle={styles.fieldContainer}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
                onPress={() => setPasswordVisible((visible) => !visible)}
                style={styles.eyeButton}
              >
                <Ionicons name={passwordVisible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
              </Pressable>
            </View>
            <View style={styles.fieldWrap}>
              <Ionicons name="lock-closed-outline" size={22} color={colors.textMuted} style={styles.fieldIcon} />
              <CustomInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm password"
                secureTextEntry={!confirmVisible}
                autoComplete="new-password"
                textContentType="newPassword"
                style={styles.passwordInput}
                containerStyle={styles.fieldContainer}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={confirmVisible ? 'Hide password' : 'Show password'}
                onPress={() => setConfirmVisible((visible) => !visible)}
                style={styles.eyeButton}
              >
                <Ionicons name={confirmVisible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
              </Pressable>
            </View>

            <View style={styles.phoneRow}>
              <View style={styles.countryBox}>
                <Text style={styles.flag}>🇮🇳</Text>
                <Text style={styles.prefix}>+91</Text>
              </View>
              <View style={styles.phoneInput}>
                <CustomInput
                  value={phone}
                  onChangeText={(text) => setPhone(text.replace(/[^0-9]/g, '').slice(0, 10))}
                  placeholder="Enter 10-digit mobile number"
                  keyboardType="number-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  maxLength={10}
                  style={styles.phoneField}
                  containerStyle={styles.phoneContainer}
                />
              </View>
            </View>

            {loading ? (
              <Loader label="Creating your account..." />
            ) : (
              <CustomButton
                title="Create Account"
                onPress={() => void handleCreateAccount()}
                disabled={!canSubmit || loading}
              />
            )}

            <Pressable accessibilityRole="button" onPress={() => router.replace('/(auth)/login')} style={styles.signInLink}>
              <Text style={styles.signInText}>Already have an account? <Text style={styles.signInStrong}>Sign In</Text></Text>
            </Pressable>
            <Text style={styles.terms}>By signing up, you agree to our Terms & Privacy Policy.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, padding: spacing.lg, paddingBottom: 40 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  logoBox: { width: 58, height: 58, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.white },
  logo: { width: '100%', height: '100%', resizeMode: 'cover' },
  card: {
    backgroundColor: colors.white,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  title: { color: colors.text, fontSize: 30, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: colors.textSecondary, fontSize: 15, textAlign: 'center', marginTop: 6, marginBottom: spacing.xl },
  error: { color: colors.error, fontSize: 13, textAlign: 'center', marginBottom: spacing.md },
  fieldWrap: { position: 'relative' },
  fieldIcon: { position: 'absolute', left: 16, top: 15, zIndex: 2 },
  fieldContainer: { marginBottom: spacing.md },
  fieldInput: { paddingLeft: 52 },
  passwordInput: { paddingLeft: 52, paddingRight: 52 },
  eyeButton: { position: 'absolute', right: 14, top: 13, padding: 4 },
  phoneRow: { flexDirection: 'row', gap: 10, marginBottom: spacing.md },
  countryBox: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
  },
  flag: { fontSize: 20 },
  prefix: { color: colors.text, fontSize: 15, fontWeight: '700' },
  phoneInput: { flex: 1 },
  phoneField: { paddingLeft: 14 },
  phoneContainer: { marginBottom: 0 },
  signInLink: { alignItems: 'center', paddingVertical: spacing.md },
  signInText: { color: colors.textSecondary, fontSize: 14 },
  signInStrong: { color: colors.primary, fontWeight: '700' },
  terms: { color: colors.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  verificationCard: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '92%',
    backgroundColor: colors.white,
    borderRadius: 28,
    padding: spacing.lg,
    gap: spacing.md,
  },
  envelopeIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primaryTint,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBadge: {
    position: 'absolute',
    right: -4,
    bottom: -2,
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { color: colors.text, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  modalBody: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  steps: { backgroundColor: colors.neutralTint, borderRadius: 16, padding: spacing.md, gap: 10 },
  step: { color: colors.text, fontSize: 13, lineHeight: 20 },
  modalHint: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  modalError: { color: colors.error, fontSize: 13, textAlign: 'center' },
  modalNotice: { color: colors.warning, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  modalLinkButton: { alignItems: 'center', paddingVertical: 4 },
  modalLinkText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
});
