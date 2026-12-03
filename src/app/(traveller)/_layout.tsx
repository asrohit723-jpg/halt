import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { tabIcon, tabScreenOptions } from '@/components/tabOptions';
import { useAuth } from '@/lib/auth';

export default function TravellerTabs() {
  const { t } = useTranslation();
  const { session, ready } = useAuth();
  if (ready && !session) return <Redirect href="/sign-in" />;
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: tabIcon('search-outline', 'search') }} />
      <Tabs.Screen name="bookings" options={{ title: t('tabs.bookings'), tabBarIcon: tabIcon('briefcase-outline', 'briefcase') }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: tabIcon('person-circle-outline', 'person-circle') }} />
    </Tabs>
  );
}
