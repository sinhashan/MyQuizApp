import { colors } from './colors';
import { spacing } from './spacing';
import { typography, fonts } from './typography';
import {
  defaultExamTheme,
  defaultSubjectTheme,
  examThemes,
  getExamTheme,
  getSubjectTheme,
  subjectThemes,
  type ExamTheme,
  type SubjectTheme,
} from './subjects';

export { colors, spacing, typography, fonts };
export {
  defaultExamTheme,
  defaultSubjectTheme,
  examThemes,
  getExamTheme,
  getSubjectTheme,
  subjectThemes,
};
export type { ExamTheme, SubjectTheme };

// Convenience bundle for screens that want a single import.
export const theme = {
  colors,
  spacing,
  typography,
  fonts,
  radius: { sm: 8, md: 14, lg: 18, xl: 24, full: 999 },
  shadow: {
    sm: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
    md: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  },
} as const;

export type Theme = typeof theme;
