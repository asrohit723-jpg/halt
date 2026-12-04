import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform } from 'react-native';

import { colors } from '@/lib/theme';

export const tabScreenOptions = {
  headerShown: false,
  tabBarActiveTintColor: colors.accentBright,
  tabBarInactiveTintColor: colors.muted,
  tabBarLabelStyle: { fontSize: 11, fontWeight: '600' as const, marginBottom: Platform.OS === 'web' ? 6 : 0 },
  tabBarStyle: Platform.select({
    web: { borderTopColor: colors.border, borderTopWidth: 1, backgroundColor: '#fff', height: 64, paddingTop: 6 },
    default: { borderTopColor: colors.border, borderTopWidth: 1, backgroundColor: '#fff' },
  }),
};

/** Outline icon, filled when focused. */
export function tabIcon(name: keyof typeof Ionicons.glyphMap, filled?: keyof typeof Ionicons.glyphMap) {
  return function TabIcon({ color, focused }: { color: unknown; focused: boolean }) {
    return <Ionicons name={focused && filled ? filled : name} color={color as string} size={24} />;
  };
}
