import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';

import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { getContentErrorMessage, useGetNcertExerciseIndexQuery } from '../../../redux/api/contentApi';
import type { NcertExerciseSubjectId } from '../../../types/exam.types';
import { ScreenHeader } from '../../../components/ScreenHeader';
import { StatePanel } from '../../../components/StatePanel';
import { colors, getSubjectTheme, spacing, theme } from '../../../theme';

const subjects: {
  id: NcertExerciseSubjectId;
  shortName: string;
  name: string;
}[] = [
  { id: 'CHEMISTRY', shortName: 'Chem', name: 'Chemistry' },
  { id: 'PHYSICS', shortName: 'Phy', name: 'Physics' },
  { id: 'MATHEMATICS', shortName: 'Maths', name: 'Mathematics' },
  { id: 'BIOLOGY', shortName: 'Bio', name: 'Biology' },
];

export function NcertBooksOptionsScreen() {
  const router = useRouter();
  const [subject, setSubject] = useState<NcertExerciseSubjectId>('CHEMISTRY');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [refreshCooldownUntil, setRefreshCooldownUntil] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const query = useGetNcertExerciseIndexQuery({ subject, refreshNonce });
  const selectedSubject = subjects.find((item) => item.id === subject)!;
  const selectedTheme = getSubjectTheme(subject);
  const classes = query.currentData?.classes ?? [];
  const hasChapters = classes.some((item) => item.chapters.length > 0);
  const error = query.error
    ? getContentErrorMessage(query.error, 'NCERT books could not be loaded.')
    : null;
  const refreshDisabled = query.isFetching || clock < refreshCooldownUntil;
  const refresh = () => {
    const now = Date.now();
    if (query.isFetching || now < refreshCooldownUntil) return;
    setRefreshCooldownUntil(now + 60_000);
    setClock(now);
    setRefreshNonce(now);
  };

  useEffect(() => {
    if (clock >= refreshCooldownUntil) return undefined;
    const timer = setTimeout(() => setClock(Date.now()), refreshCooldownUntil - clock);
    return () => clearTimeout(timer);
  }, [clock, refreshCooldownUntil]);

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow="STUDY LIBRARY"
          title="NCERT Books"
          subtitle="Choose a subject to explore its books and exercises."
        />

        <View style={styles.subjectSection}>
          <Text style={styles.sectionTitle}>Subjects</Text>
          <View style={styles.subjects}>
            {subjects.map((item) => {
              const selected = item.id === subject;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                  accessibilityState={{ selected }}
                  onPress={() => setSubject(item.id)}
                  style={({ pressed }) => [
                    styles.subjectButton,
                    selected && { borderColor: getSubjectTheme(item.id).color, backgroundColor: getSubjectTheme(item.id).tint },
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.subjectIcon, { backgroundColor: getSubjectTheme(item.id).tint }]}>
                    <Ionicons name={getSubjectTheme(item.id).icon} size={20} color={getSubjectTheme(item.id).color} />
                  </View>
                  <Text style={[styles.subjectName, selected && { color: getSubjectTheme(item.id).color }]}>
                    {item.shortName}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {query.isLoading ? (
          <StatePanel state="loading" message={`Loading ${selectedSubject.name} books…`} />
        ) : error ? (
          <StatePanel state="error" message={error} onRetry={() => void query.refetch()} />
        ) : hasChapters ? (
          <View style={styles.classList}>
            {classes.filter((item) => item.chapters.length > 0).map((bookClass) => (
              <View key={bookClass.classLevel} style={styles.classSection}>
                <View style={styles.classHeading}>
                  <View style={styles.classBadge}>
                    <Text style={styles.classBadgeText}>CLASS {bookClass.classLevel}</Text>
                  </View>
                  <Text style={styles.chapterCount}>
                    {bookClass.chapters.length} {bookClass.chapters.length === 1 ? 'chapter' : 'chapters'}
                  </Text>
                </View>
                {bookClass.chapters.map((chapter) => (
                  <View key={chapter.jsonFile} style={styles.chapterRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${chapter.code}, ${chapter.title}, open PDF`}
                      disabled={!chapter.pdfAvailable}
                      onPress={() => router.push({
                        pathname: '/(tabs)/formulas/ncert-books-pdf',
                        params: {
                          subject,
                          classLevel: bookClass.classLevel,
                          file: chapter.pdfFile,
                          title: chapter.title,
                        },
                      })}
                      style={({ pressed }) => [
                        styles.chapterTitleButton,
                        !chapter.pdfAvailable && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.chapterIcon}>
                        <Ionicons name="document-text-outline" size={20} color={selectedTheme.color} />
                      </View>
                      <View style={styles.chapterCopy}>
                        <Text style={styles.chapterName}>
                          <Text style={styles.chapterCode}>{chapter.code} </Text>
                          {chapter.title}
                        </Text>
                        <Text style={styles.questionCount}>
                          {chapter.questionCount} {chapter.questionCount === 1 ? 'question' : 'questions'}
                        </Text>
                      </View>
                      {chapter.pdfAvailable ? (
                        <Ionicons name="open-outline" size={18} color={colors.textSecondary} />
                      ) : null}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Exercises for ${chapter.title}`}
                      onPress={() => router.push({
                        pathname: '/(tabs)/formulas/ncert-exercise',
                        params: {
                          subject,
                          classLevel: bookClass.classLevel,
                          file: chapter.jsonFile,
                          title: chapter.title,
                        },
                      })}
                      style={({ pressed }) => [styles.exerciseButton, pressed && styles.pressed]}
                    >
                      <Text style={styles.exerciseLabel}>Exercises</Text>
                      <Ionicons name="arrow-forward" size={15} color={colors.white} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ) : (
          <View style={[styles.comingSoon, { borderColor: `${selectedTheme.color}40` }]}>
            <View style={[styles.comingSoonIcon, { backgroundColor: selectedTheme.tint }]}>
              <Ionicons name={selectedTheme.icon} size={25} color={selectedTheme.color} />
            </View>
            <Text style={styles.comingSoonTitle}>Books are loading</Text>
            <Text style={styles.comingSoonText}>
              Tap Refresh to load all available {selectedSubject.name} books and exercises.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Refresh ${selectedSubject.name} books`}
              onPress={refresh}
              disabled={refreshDisabled}
              style={({ pressed }) => [
                styles.comingSoonRefresh,
                refreshDisabled && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="refresh" size={16} color={colors.primary} />
              <Text style={styles.comingSoonRefreshText}>Refresh</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, gap: spacing.lg, paddingBottom: spacing.xl },
  subjectSection: { gap: spacing.sm },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  subjects: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xs },
  subjectButton: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 36, backgroundColor: colors.surface },
  subjectIcon: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  subjectName: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  classList: { gap: spacing.md },
  classSection: { gap: spacing.sm },
  classHeading: { minHeight: 35, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  classBadge: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, backgroundColor: colors.primaryTint },
  classBadgeText: { color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  chapterCount: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chapterRow: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: theme.radius.md, backgroundColor: colors.surface },
  chapterTitleButton: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chapterIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.markedTint },
  chapterCopy: { flex: 1, minWidth: 0, gap: 4 },
  chapterName: { color: colors.text, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  chapterCode: { color: colors.primary, fontWeight: '800' },
  questionCount: { color: colors.textSecondary, fontSize: 11 },
  exerciseButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.primary },
  exerciseLabel: { color: colors.white, fontSize: 12, fontWeight: '700' },
  comingSoon: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, padding: spacing.xl, borderWidth: 1, borderRadius: theme.radius.lg, backgroundColor: colors.surface },
  comingSoonIcon: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  comingSoonTitle: { color: colors.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  comingSoonText: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  comingSoonRefresh: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 17, backgroundColor: colors.primaryTint },
  comingSoonRefreshText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
});
