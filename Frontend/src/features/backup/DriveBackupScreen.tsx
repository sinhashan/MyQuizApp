import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { useAppSelector } from '../../redux/hooks';
import { colors, spacing, typography } from '../../theme';
import { backupQuizData, clearDriveBackupData, restoreQuizData } from '../../services/driveBackup';

type Action = 'backup' | 'restore' | 'clear' | null;

export default function DriveBackupScreen() {
  const router = useRouter();
  const user = useAppSelector((state) => state.auth.user);
  const actionLock = useRef(false);
  const [action, setAction] = useState<Action>(null);
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setMessage(null);
  }, [user?.id]);

  async function backup() {
    if (!user || actionLock.current) return;
    actionLock.current = true;
    setAction('backup');
    setError(null);
    setMessage(null);
    setProgress('Requesting private Google Drive access…');
    try {
      const result = await backupQuizData(user, (complete, total) => {
        setProgress(`Backing up batch ${complete} of ${total}…`);
      });
      setMessage(result.uploadedRecords
        ? `Backed up ${result.uploadedRecords} new or changed quiz ${result.uploadedRecords === 1 ? 'record' : 'records'}.`
        : 'Your local quiz history is already backed up.');
      setProgress('');
    } catch (failure) {
      setProgress('');
      setError(failure instanceof Error ? failure.message : 'Google Drive backup failed. Please retry.');
    } finally {
      actionLock.current = false;
      setAction(null);
    }
  }

  async function restore() {
    if (!user || actionLock.current) return;
    actionLock.current = true;
    setAction('restore');
    setError(null);
    setMessage(null);
    setProgress('Requesting private Google Drive access…');
    try {
      const result = await restoreQuizData(user, (complete, total) => {
        setProgress(`Restoring batch ${complete} of ${total}…`);
      });
      setMessage(result.batches
        ? `Restored ${result.restoredRecords} newer ${result.restoredRecords === 1 ? 'result' : 'results'} from ${result.batches} backup ${result.batches === 1 ? 'file' : 'files'}.`
        : 'No backup for this quiz account was found in Drive.');
      setProgress('');
    } catch (failure) {
      setProgress('');
      setError(failure instanceof Error ? failure.message : 'Google Drive restore failed. Please retry.');
    } finally {
      actionLock.current = false;
      setAction(null);
    }
  }

  async function clearBackupData() {
    if (!user || actionLock.current) return;
    actionLock.current = true;
    setAction('clear');
    setError(null);
    setMessage(null);
    setProgress('Requesting private Google Drive access…');
    try {
      const result = await clearDriveBackupData(user, (complete, total) => {
        setProgress(total
          ? `Clearing backup file ${complete} of ${total}…`
          : 'Checking Google Drive for your backups…');
      });
      setMessage(result.deletedFiles
        ? `Cleared ${result.deletedFiles} Google Drive backup ${result.deletedFiles === 1 ? 'file' : 'files'}. Your local quiz data is unchanged.`
        : 'No Google Drive backup files were found. Your local quiz data is unchanged.');
      setProgress('');
    } catch (failure) {
      setProgress('');
      setError(failure instanceof Error ? failure.message : 'Could not clear Google Drive backup data. Please retry.');
    } finally {
      actionLock.current = false;
      setAction(null);
    }
  }

  function confirmClearBackupData() {
    if (!user || actionLock.current || Platform.OS !== 'android') return;
    Alert.alert(
      'Clear Backup Data?',
      'This permanently deletes this quiz account’s backup files from Google Drive. Quiz history saved on this device will not be deleted. You can create a new Drive backup later.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Backup Data',
          style: 'destructive',
          onPress: () => { void clearBackupData(); },
        },
      ],
    );
  }

  const busy = !!action;
  const unavailable = !user || busy || Platform.OS !== 'android';

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.heading}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.headingCopy}>
            <Text style={styles.title}>Quiz data backup</Text>
            <Text style={styles.subtitle}>Keep your exam history safe on Google Drive</Text>
          </View>
        </View>

        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Ionicons name="cloud-done-outline" size={34} color={colors.primary} />
          </View>
          <Text style={styles.heroTitle}>Private Google Drive backup</Text>
          <Text style={styles.heroText}>
            One backup includes exam attempts, practice and mock-test history, and study progress. Restore
            everything on a new phone. Backups are compressed, incremental, and stored in this app’s
            private Drive area — they never appear as regular Drive files.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.actionRow}>
            <View style={styles.actionIcon}>
              <Ionicons name="cloud-upload-outline" size={24} color={colors.primary} />
            </View>
            <View style={styles.actionCopy}>
              <Text style={styles.actionTitle}>Back up now</Text>
              <Text style={styles.actionText}>
                Backs up new or changed exam, practice, mock-test, and study-progress data. Use the Google account that matches your quiz account.
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={unavailable}
            onPress={() => void backup()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, unavailable && styles.disabled]}
          >
            {action === 'backup'
              ? <ActivityIndicator color={colors.white} />
              : <Ionicons name="cloud-upload-outline" size={20} color={colors.white} />}
            <Text style={styles.primaryLabel}>Back up now</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <View style={styles.actionRow}>
            <View style={styles.actionIcon}>
              <Ionicons name="cloud-download-outline" size={24} color={colors.primary} />
            </View>
            <View style={styles.actionCopy}>
              <Text style={styles.actionTitle}>Restore from Drive</Text>
              <Text style={styles.actionText}>
                Merges newer test, practice, mock-test, and study-progress data into this device. It never clears or replaces local data.
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={unavailable}
            onPress={() => void restore()}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed, unavailable && styles.disabled]}
          >
            {action === 'restore'
              ? <ActivityIndicator color={colors.primary} />
              : <Ionicons name="cloud-download-outline" size={20} color={colors.primary} />}
            <Text style={styles.secondaryLabel}>Restore from Drive</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <View style={styles.actionRow}>
            <View style={styles.destructiveIcon}>
              <Ionicons name="trash-outline" size={23} color={colors.error} />
            </View>
            <View style={styles.actionCopy}>
              <Text style={styles.actionTitle}>Clear Backup Data</Text>
              <Text style={styles.actionText}>
                Permanently removes this quiz account’s backup files from Google Drive. Local quiz history on this device stays safe.
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={unavailable}
            onPress={confirmClearBackupData}
            style={({ pressed }) => [styles.clearButton, pressed && styles.pressed, unavailable && styles.disabled]}
          >
            {action === 'clear'
              ? <ActivityIndicator color={colors.white} />
              : <Ionicons name="trash-outline" size={19} color={colors.white} />}
            <Text style={styles.clearLabel}>Clear Backup Data</Text>
          </Pressable>
        </View>

        {!user ? (
          <Text style={styles.warning}>Sign in to manage your quiz history.</Text>
        ) : null}
        {user && Platform.OS !== 'android' ? (
          <Text style={styles.warning}>Drive backup is currently supported in the Android app only.</Text>
        ) : null}

        {progress ? (
          <View accessibilityLiveRegion="polite" style={styles.progressRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.progressText}>{progress}</Text>
          </View>
        ) : null}
        {message ? <Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.xs },
  headingCopy: { flex: 1, gap: 2 },
  title: { ...typography.h3, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  backButton: {
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  hero: {
    alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg, paddingHorizontal: spacing.md,
    borderRadius: 20, backgroundColor: colors.primaryTint,
  },
  heroIcon: {
    width: 64, height: 64, alignItems: 'center', justifyContent: 'center',
    borderRadius: 32, backgroundColor: colors.white,
  },
  heroTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  heroText: { fontSize: 13, lineHeight: 20, color: colors.textSecondary, textAlign: 'center' },
  card: {
    gap: spacing.md, padding: spacing.md, borderRadius: 16,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  actionRow: { flexDirection: 'row', gap: spacing.md },
  actionIcon: {
    width: 46, height: 46, alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, backgroundColor: colors.primaryTint,
  },
  destructiveIcon: {
    width: 46, height: 46, alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, backgroundColor: '#FDECEC',
  },
  actionCopy: { flex: 1, gap: 3 },
  actionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  actionText: { fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  primaryButton: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: 12, backgroundColor: colors.primary,
  },
  primaryLabel: { color: colors.white, fontWeight: '700' },
  secondaryButton: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: 12, borderWidth: 1, borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  secondaryLabel: { color: colors.primary, fontWeight: '700' },
  clearButton: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: 12, backgroundColor: colors.error,
  },
  clearLabel: { color: colors.white, fontWeight: '700' },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  progressText: { flex: 1, fontSize: 13, color: colors.textSecondary },
  warning: { fontSize: 13, lineHeight: 19, color: colors.error, paddingHorizontal: spacing.xs },
  success: { fontSize: 14, lineHeight: 20, color: colors.success, paddingHorizontal: spacing.xs },
  error: { fontSize: 14, lineHeight: 20, color: colors.error, paddingHorizontal: spacing.xs },
});
