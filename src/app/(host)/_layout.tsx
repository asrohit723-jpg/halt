import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { tabIcon, tabScreenOptions } from '@/components/tabOptions';
import { useAuth } from '@/lib/auth';

export default function HostTabs() {
  const { t } = useTranslation();
  const { session, ready } = useAuth();
  if (ready && !session) return <Redirect href="/sign-in" />;
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="today" options={{ title: t('tabs.today'), tabBarIcon: tabIcon('calendar-clear-outline', 'calendar-clear') }} />
      <Tabs.Screen name="scan" options={{ title: t('tabs.scan'), tabBarIcon: tabIcon('scan-outline', 'scan') }} />
      <Tabs.Screen name="earnings" options={{ title: t('tabs.earnings'), tabBarIcon: tabIcon('bar-chart-outline', 'bar-chart') }} />
      <Tabs.Screen name="spot" options={{ title: t('tabs.mySpot'), tabBarIcon: tabIcon('storefront-outline', 'storefront') }} />
    </Tabs>
  );
}
