// Plain light theme, one accent colour, system font, large type.

export const colors = {
  bg: '#FFFFFF',
  surface: '#F5F6FA',
  border: '#E3E6EE',
  text: '#14161F',
  muted: '#5C6275',
  accent: '#2F49D1',
  accentSoft: '#E8ECFF',
  onAccent: '#FFFFFF',
  success: '#1B7F4B',
  successSoft: '#E3F5EA',
  warning: '#A15C00',
  warningSoft: '#FFF2DC',
  danger: '#C0262D',
  dangerSoft: '#FDE7E8',
  info: '#2F49D1',
  infoSoft: '#E8ECFF',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
export const type = {
  title: { fontSize: 28, fontWeight: '700' as const, color: colors.text },
  h2: { fontSize: 20, fontWeight: '700' as const, color: colors.text },
  body: { fontSize: 17, color: colors.text },
  small: { fontSize: 14, color: colors.muted },
  big: { fontSize: 44, fontWeight: '800' as const, color: colors.text, letterSpacing: 6 },
};
export const MIN_TAP = 48;

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export function toneColors(t: Tone) {
  switch (t) {
    case 'success':
      return { fg: colors.success, bg: colors.successSoft };
    case 'warning':
      return { fg: colors.warning, bg: colors.warningSoft };
    case 'danger':
      return { fg: colors.danger, bg: colors.dangerSoft };
    case 'info':
      return { fg: colors.info, bg: colors.infoSoft };
    default:
      return { fg: colors.muted, bg: colors.surface };
  }
}

export const STATUS_TONE: Record<string, Tone> = {
  pending_payment: 'neutral',
  reserved: 'warning',
  confirmed: 'success',
  checked_in: 'info',
  partially_released: 'info',
  overstay: 'danger',
  released: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
  expired: 'neutral',
  payment_failed: 'danger',
};
