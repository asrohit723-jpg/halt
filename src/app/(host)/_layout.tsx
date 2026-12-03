import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

export default function HostTabs() {
  const { t } = useTranslation();
  const { session, ready } = useAuth();
  if (ready && !session) return <Redirect href="/sign-in" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
      }}>
      <Tabs.Screen
        name="today"
        options={{ title: t('tabs.today'), tabBarIcon: ({ color, size }) => <Ionicons name="today" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="scan"
        options={{ title: t('tabs.scan'), tabBarIcon: ({ color }) => <Ionicons name="qr-code" color={color as string} size={30} /> }}
      />
      <Tabs.Screen
        name="earnings"
        options={{ title: t('tabs.earnings'), tabBarIcon: ({ color, size }) => <Ionicons name="wallet" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="spot"
        options={{ title: t('tabs.mySpot'), tabBarIcon: ({ color, size }) => <Ionicons name="storefront" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
