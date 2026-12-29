import { Platform } from 'react-native';

// Font family + type scale.
export const fonts = {
  regular: Platform.OS === 'ios' ? 'System' : 'Roboto',
  medium: Platform.OS === 'ios' ? 'System' : 'Roboto',
  bold: Platform.OS === 'ios' ? 'System' : 'Roboto',
} as const;

export const typography = {
  h1: { fontSize: 32, fontWeight: '700' as const, lineHeight: 38 },
  h2: { fontSize: 26, fontWeight: '700' as const, lineHeight: 32 },
  h3: { fontSize: 22, fontWeight: '600' as const, lineHeight: 28 },
  title: { fontSize: 18, fontWeight: '600' as const, lineHeight: 24 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 26 },
  bodyBold: { fontSize: 16, fontWeight: '600' as const, lineHeight: 26 },
  label: { fontSize: 14, fontWeight: '500' as const, lineHeight: 20 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 20 },
} as const;

export type Typography = keyof typeof typography;
