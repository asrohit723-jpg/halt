// Halt design tokens. Marketplace-style visual language: white canvas, near-black type,
// soft greys, one deep maroon for primary actions, large rounded photos and soft shadows.
import { Dimensions, Platform, type ViewStyle } from 'react-native';

export const colors = {
  bg: '#FFFFFF',
  surface: '#F7F7F7',
  surfaceAlt: '#EBEBEB',
  border: '#DDDDDD',
  borderStrong: '#B0B0B0',
  text: '#222222',
  muted: '#6A6A6A',
  faint: '#929292',
  accent: '#5E1224', // Halt maroon: primary actions only
  accentPressed: '#4A0D1C',
  accentSoft: '#F3E6E9',
  // A brighter maroon for small selected things (the active tab), where the deep one reads as black.
  accentBright: '#9E1F45',
  onAccent: '#FFFFFF',
  ink: '#222222', // secondary buttons, selected chips
  success: '#008A05',
  successSoft: '#EAF6EA',
  warning: '#B4690E',
  warningSoft: '#FEF5E7',
  danger: '#C13515',
  dangerSoft: '#FFF0ED',
  info: '#1F5FBF',
  infoSoft: '#EEF4FD',
  star: '#222222',
};

/**
 * Android phones and phone-sized web windows narrower than an iPhone 17 Pro (402 pt): slightly smaller
 * side margins and headings so rows fit without cutting text. iPhone always uses the full sizes.
 */
export const NARROW = Platform.OS !== 'ios' && Dimensions.get('window').width < 400; // Android phones and phone-sized web windows

export const space = NARROW
  ? { xs: 4, sm: 8, md: 12, lg: 14, xl: 18, xxl: 26, xxxl: 40 }
  : { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 };

export const type = {
  hero: { fontSize: NARROW ? 28 : 32, lineHeight: NARROW ? 34 : 38, fontWeight: '800' as const, color: colors.text, letterSpacing: -0.5 },
  title: { fontSize: NARROW ? 23 : 26, lineHeight: NARROW ? 29 : 32, fontWeight: '700' as const, color: colors.text, letterSpacing: -0.3 },
  h2: { fontSize: NARROW ? 20 : 22, lineHeight: NARROW ? 26 : 28, fontWeight: '700' as const, color: colors.text, letterSpacing: -0.2 },
  h3: { fontSize: 18, lineHeight: 24, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 16, lineHeight: 22, color: colors.text },
  small: { fontSize: 14, lineHeight: 19, color: colors.muted },
  tiny: { fontSize: 12, lineHeight: 16, color: colors.muted },
  big: { fontSize: NARROW ? 38 : 44, fontWeight: '800' as const, color: colors.text, letterSpacing: 6 },
};

export const MIN_TAP = 48;

/** Soft card shadow. */
export const shadow: ViewStyle = Platform.select({
  web: { boxShadow: '0 6px 16px rgba(0,0,0,0.12)' } as ViewStyle,
  android: { elevation: 4 },
  default: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
})!;

/** Lighter shadow for floating bars and pills. */
export const shadowSm: ViewStyle = Platform.select({
  web: { boxShadow: '0 2px 8px rgba(0,0,0,0.10)' } as ViewStyle,
  android: { elevation: 2 },
  default: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
})!;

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
      return { fg: colors.text, bg: colors.surface };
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

/** Soft tint per spot type, used behind the photo placeholder. */
export const TYPE_TINT: Record<string, { bg: string; icon: string }> = {
  cafe: { bg: '#F6E7DA', icon: 'cafe-outline' },
  restaurant: { bg: '#F9E2E2', icon: 'restaurant-outline' },
  hotel: { bg: '#E3ECF7', icon: 'bed-outline' },
  shop: { bg: '#E6F2E4', icon: 'storefront-outline' },
  other: { bg: '#ECE8F5', icon: 'location-outline' },
};
