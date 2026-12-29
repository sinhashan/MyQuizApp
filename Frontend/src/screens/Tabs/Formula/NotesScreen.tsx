import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card } from '../../../components/Card';
import { ScreenWrapper } from '../../../components/ScreenWrapper';
import { colors, getSubjectTheme, spacing, typography } from '../../../theme';
import type { NotesSubjectId } from '../../../types/exam.types';

const subjects: {
  id: NotesSubjectId;
  title: string;
  subtitle: string;
}[] = [
  { id: 'PHYSICS', title: 'Physics Notes', subtitle: 'Mechanics · Electricity · Optics' },
  { id: 'CHEMISTRY', title: 'Chemistry Notes', subtitle: 'Organic · Physical · Inorganic' },
  { id: 'MATHEMATICS', title: 'Mathematics Notes', subtitle: 'Algebra · Calculus · Geometry' },
  { id: 'BIOLOGY', title: 'Biology Notes', subtitle: 'Botany · Zoology · Genetics' },
];

export function NotesScreen() {
  const router = useRouter();

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>Notes & revision</Text>
          <Text style={styles.subtitle}>Choose a resource to continue studying.</Text>
        </View>

        <View style={styles.grid}>
          <Card
            title="All-Chapter Formulas"
            subtitle="Chapter-wise formulas for every topic"
            onPress={() => router.push('/(tabs)/formulas/1')}
            compact
            icon={<Ionicons name="calculator-outline" size={27} color={colors.primary} />}
          />
          <Card
            title="NCERT Exampler"
            subtitle="Class XI and XII practice questions"
            onPress={() => router.push('/(tabs)/formulas/exampler')}
            compact
            icon={<Ionicons name="document-text-outline" size={27} color={colors.primary} />}
          />
          <Card
            title="NCERT Books"
            subtitle="Class 11 & 12 books and chapter exercises"
            onPress={() => router.push('/(tabs)/formulas/ncert-books')}
            compact
            icon={<Ionicons name="book-outline" size={27} color={colors.successDeep} />}
          />
                    {subjects.map((subject) => {
                      const subjectTheme = getSubjectTheme(subject.id);
                      return (
                        <Card
                          key={subject.id}
                          title={subject.title}
                          subtitle={subject.subtitle}
                          compact
                          onPress={() =>
                            router.push({
                              pathname: '/(tabs)/formulas/5',
                              params: { subject: subject.id },
                            })
                          }
                          icon={<Ionicons name={subjectTheme.icon} size={30} color={subjectTheme.color} />}
                        />
                      );
                    })}
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingTop: 4, paddingBottom: spacing.xl },
  heading: { gap: 2, paddingTop: 0 },
  eyebrow: { color: colors.primary, fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.md },
});
