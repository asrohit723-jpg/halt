import { Platform, View } from 'react-native';
import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

import MessageFab from '@/components/MessageFab';
import { tabIcon, tabScreenOptions } from '@/components/tabOptions';
import { useWide } from '@/lib/layout';
import { colors } from '@/lib/theme';

export default function TravellerTabs() {
  const { t } = useTranslation();
  const wide = useWide(); // website on a computer: the top navigation bar replaces the tab bar
  const fab = <MessageFab />; // the floating Messages button (signed-in only)
  // iPhone: the system tab bar, which iOS 26 draws as floating Liquid Glass and shrinks on scroll.
  if (Platform.OS === 'ios') {
    return (
      <View style={{ flex: 1 }}>
      <NativeTabs tintColor={colors.accentBright} minimizeBehavior="onScrollDown">
        <NativeTabs.Trigger name="home">
          <NativeTabs.Trigger.Icon sf="magnifyingglass" />
          <NativeTabs.Trigger.Label>{t('tabs.home')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="bookings">
          <NativeTabs.Trigger.Icon sf={{ default: 'suitcase', selected: 'suitcase.fill' }} />
          <NativeTabs.Trigger.Label>{t('tabs.bookings')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile">
          <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
          <NativeTabs.Trigger.Label>{t('tabs.profile')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      {fab}
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
    <Tabs screenOptions={tabScreenOptions} tabBar={wide ? () => null : undefined}>
      <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: tabIcon('search-outline', 'search') }} />
      <Tabs.Screen name="bookings" options={{ title: t('tabs.bookings'), tabBarIcon: tabIcon('briefcase-outline', 'briefcase') }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: tabIcon('person-circle-outline', 'person-circle') }} />
    </Tabs>
    {fab}
    </View>
  );
}
