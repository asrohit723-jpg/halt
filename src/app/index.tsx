import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth, useProfile } from '@/lib/auth';
import { useApp } from '@/lib/store';
import { colors } from '@/lib/theme';

/** Opens in the mode last used. New users start as travellers. */
export default function Index() {
  const { session, ready } = useAuth();
  const mode = useApp((s) => s.mode);
  const profile = useProfile();
  if (!ready || (session && profile.isLoading)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  // Guests browse and search first; they sign in when they book.
  if (!session) return <Redirect href="/(traveller)/home" />;
  const m = profile.data?.last_mode ?? mode;
  return <Redirect href={m === 'host' ? '/(host)/today' : '/(traveller)/home'} />;
}
