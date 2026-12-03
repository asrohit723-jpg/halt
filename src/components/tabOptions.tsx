import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform } from 'react-native';

import { colors } from '@/lib/theme';

export const tabScreenOptions = {
  headerShown: false,
  tabBarActiveTintColor: colors.accent,
  tabBarInactiveTintColor: colors.muted,
  tabBarLabelStyle: { fontSize: 11, fontWeight: '600' as const, marginBottom: Platform.OS === 'web' ? 6 : 0 },
  tabBarStyle: { borderTopColor: colors.border, borderTopWidth: 1, backgroundColor: '#fff', height: Platform.OS === 'web' ? 64 : undefined, paddingTop: 6 },
};

/** Outline icon, filled when focused. */
export function tabIcon(name: keyof typeof Ionicons.glyphMap, filled?: keyof typeof Ionicons.glyphMap) {
  return ({ color, focused }: { color: unknown; focused: boolean }) => <Ionicons name={focused && filled ? filled : name} color={color as string} size={24} />;
}
