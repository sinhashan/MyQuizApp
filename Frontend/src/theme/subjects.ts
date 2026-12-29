import type { Ionicons } from '@expo/vector-icons';

import { colors } from './colors';

// Canonical subject identity (icon + color + tint) used by every screen.
export interface SubjectTheme {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  tint: string;
}

export const subjectThemes: Record<string, SubjectTheme> = {
  PHYSICS: { icon: 'flash-outline', color: colors.infoDark, tint: colors.infoTint },
  CHEMISTRY: { icon: 'flask-outline', color: colors.marked, tint: colors.markedTint },
  MATHEMATICS: { icon: 'calculator-outline', color: colors.warningDark, tint: colors.warningSoft },
  BIOLOGY: { icon: 'leaf-outline', color: colors.successDark, tint: colors.successSoft },
  ENGLISH_PROFICIENCY: { icon: 'chatbubble-ellipses-outline', color: colors.primary, tint: colors.primaryTint },
  LOGICAL_REASONING: { icon: 'bulb-outline', color: colors.warningDark, tint: colors.warningSoft },
};

export const defaultSubjectTheme: SubjectTheme = {
  icon: 'book-outline',
  color: colors.primary,
  tint: colors.primaryTint,
};

export function getSubjectTheme(subject: string | undefined | null): SubjectTheme {
  if (!subject) return defaultSubjectTheme;
  return subjectThemes[subject] ?? defaultSubjectTheme;
}

// Canonical exam identity (icon + color) used by every screen.
export interface ExamTheme {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}

export const examThemes: Record<string, ExamTheme> = {
  'jee-mains': { icon: 'calculator-outline', color: colors.infoDark },
  'jee-advance': { icon: 'construct-outline', color: colors.warningDark },
  neet: { icon: 'heart-outline', color: colors.success },
  bitsat: { icon: 'hardware-chip-outline', color: colors.marked },
  comedk: { icon: 'school-outline', color: colors.infoDark },
  aiims: { icon: 'medkit-outline', color: colors.error },
  cbse: { icon: 'school-outline', color: colors.marked },
};

export const defaultExamTheme: ExamTheme = {
  icon: 'school-outline',
  color: colors.primary,
};

export function getExamTheme(exam: string | undefined | null): ExamTheme {
  if (!exam) return defaultExamTheme;
  return examThemes[exam] ?? defaultExamTheme;
}