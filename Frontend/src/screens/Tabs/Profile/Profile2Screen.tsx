import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { CustomButton } from '../../../components/Button';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { colors, spacing } from '../../../theme';

export function Profile2Screen() {
  const router = useRouter();

  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <Text style={styles.title}>Profile details</Text>
        <Text style={styles.subtitle}>Manage your profile settings.</Text>
        <CustomButton title="Back to Profile" onPress={() => router.back()} />
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.lg,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
