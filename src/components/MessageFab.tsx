// The floating Messages button on the main screens (Home, Bookings, Profile, and the host's Today,
// Earnings, My spot): one tap to every conversation with a store or a guest, with the unread count on it.
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { useInbox, useInboxLive } from '@/lib/chat';
import { useWide } from '@/lib/layout';
import { Text } from '@/lib/text';
import { colors, shadow } from '@/lib/theme';

/** Height of the bottom tab bar the button floats above (none on the website's desktop layout). */
const TAB_BAR = Platform.OS === 'web' ? 64 : 49;

export default function MessageFab({ hidden }: { hidden?: boolean }) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const inbox = useInbox();
  useInboxLive();
  if (!session || hidden) return null;
  const unread = (inbox.data ?? []).reduce((n, c) => n + c.unread, 0);
  // Same height as Home's floating Map button, at the right edge.
  const bottom = wide ? 28 : TAB_BAR + insets.bottom + (Platform.OS === 'ios' ? 10 : 16);
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom, right: wide ? 32 : 16 }]}>
      <Pressable
        onPress={() => router.push('/messages')}
        accessibilityRole="button"
        accessibilityLabel={unread ? `${t('chat.title')}, ${t('chat.unread', { count: unread })}` : t('chat.title')}
        style={({ pressed }) => [styles.btn, shadow, pressed && { transform: [{ scale: 0.94 }] }]}
        testID="open-messages">
        <Ionicons name="chatbubble-ellipses" size={26} color="#fff" />
        {unread ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', zIndex: 20 },
  btn: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: colors.danger,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
