import { Platform, View } from 'react-native';
import { Redirect, Tabs, usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

import MessageFab from '@/components/MessageFab';
import { tabIcon, tabScreenOptions } from '@/components/tabOptions';
import { useAuth } from '@/lib/auth';
import { useWide } from '@/lib/layout';
import { colors } from '@/lib/theme';

export default function HostTabs() {
  const { t } = useTranslation();
  const wide = useWide(); // website on a computer: the top navigation bar replaces the tab bar
  const { session, ready } = useAuth();
  const pathname = usePathname();
  // The floating Messages button; not over the camera on Scan.
  const fab = <MessageFab hidden={pathname === '/scan'} />;
  if (ready && !session) return <Redirect href="/sign-in" />;
  // iPhone: the system tab bar, which iOS 26 draws as floating Liquid Glass and shrinks on scroll.
  if (Platform.OS === 'ios') {
    return (
      <View style={{ flex: 1 }}>
      <NativeTabs tintColor={colors.accentBright} minimizeBehavior="onScrollDown">
        <NativeTabs.Trigger name="today">
          <NativeTabs.Trigger.Icon sf="calendar" />
          <NativeTabs.Trigger.Label>{t('tabs.today')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="scan">
          <NativeTabs.Trigger.Icon sf="qrcode.viewfinder" />
          <NativeTabs.Trigger.Label>{t('tabs.scan')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="earnings">
          <NativeTabs.Trigger.Icon sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }} />
          <NativeTabs.Trigger.Label>{t('tabs.earnings')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="spot">
          <NativeTabs.Trigger.Icon sf={{ default: 'storefront', selected: 'storefront.fill' }} />
          <NativeTabs.Trigger.Label>{t('tabs.mySpot')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      {fab}
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
    <Tabs screenOptions={tabScreenOptions} tabBar={wide ? () => null : undefined}>
      <Tabs.Screen name="today" options={{ title: t('tabs.today'), tabBarIcon: tabIcon('calendar-clear-outline', 'calendar-clear') }} />
      <Tabs.Screen name="scan" options={{ title: t('tabs.scan'), tabBarIcon: tabIcon('scan-outline', 'scan') }} />
      <Tabs.Screen name="earnings" options={{ title: t('tabs.earnings'), tabBarIcon: tabIcon('bar-chart-outline', 'bar-chart') }} />
      <Tabs.Screen name="spot" options={{ title: t('tabs.mySpot'), tabBarIcon: tabIcon('storefront-outline', 'storefront') }} />
    </Tabs>
    {fab}
    </View>
  );
}
