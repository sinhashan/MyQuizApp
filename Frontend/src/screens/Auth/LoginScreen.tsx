import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ScreenWrapper } from '../../components/ScreenWrapper';
import { AuthForm } from './AuthForm';
import { colors, spacing } from '../../theme';

export function LoginScreen() {
  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.logoBox}>
              <Image source={require('../../../assets/myquizapp-logo.png')} style={styles.logo} />
            </View>
            <Text style={styles.brand}>MyQuizApp</Text>
          </View>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to continue your learning.</Text>
          <View style={styles.formCard}>
            <AuthForm />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: spacing.xxl,
  },
  logoBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  logo: { width: '100%', height: '100%', resizeMode: 'cover' },
  brand: { color: colors.text, fontSize: 21, fontWeight: '800' },
  title: { color: colors.text, fontSize: 30, fontWeight: '800' },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 15,
    marginTop: 6,
    marginBottom: spacing.xl,
  },
  formCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
});
