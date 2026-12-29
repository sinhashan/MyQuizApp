// Central color palette. Import from `theme/index.ts` in screens.
export const colors = {
  // Brand
  primary: '#4F46E5',
  primaryDark: '#4338CA',
  primaryLight: '#818CF8',
  primaryTint: '#EEF2FF',

  // Neutrals
  white: '#FFFFFF',
  black: '#000000',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  border: '#E2E8F0',

  // Text
  text: '#0F172A',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textOnPrimary: '#FFFFFF',

  // Status
  success: '#16A34A',
  successDark: '#15803D',
  successDeep: '#166534',
  successTint: '#DCFCE7',
  successSoft: '#F0FDF4',
  error: '#DC2626',
  errorDeep: '#991B1B',
  errorTint: '#FEE2E2',
  errorSoft: '#FEF2F2',
  errorBorder: '#FECACA',
  warning: '#F59E0B',
  warningDark: '#B45309',
  warningDeep: '#A45307',
  warningNote: '#71520A',
  warningTint: '#FEF3C7',
  warningSoft: '#FFFBEB',
  warningBorder: '#FDE68A',
  info: '#3B82F6',
  infoDark: '#2563EB',
  infoTint: '#EFF6FF',
  marked: '#7C3AED',
  markedTint: '#F5F3FF',

  // Neutrals (soft fills)
  neutralTint: '#F1F5F9',
  neutralSoft: '#F3F4F6',
  neutralBorder: '#CBD5E1',

  // Misc
  overlay: 'rgba(0, 0, 0, 0.5)',
  backdrop: '#050608',
  divider: '#E2E8F0',
  google: '#4285F4',
} as const;

export type Color = keyof typeof colors;
