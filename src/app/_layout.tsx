import '@/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import WebNav from '@/components/web/WebNav';
import { AuthProvider } from '@/lib/auth';
import { useWide } from '@/lib/layout';
import { NotificationsBridge } from '@/lib/notifications';
import { colors } from '@/lib/theme';
import { UpdateWatcher } from '@/lib/updates';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15_000 } },
});

export default function RootLayout() {
  const { t } = useTranslation();
  const pathname = usePathname();
  // Website in a desktop-sized window: a top navigation bar instead of the phone tab bar (not on sign-in).
  const wide = useWide();
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <AuthProvider>
          <NotificationsBridge />
          {/* White clock on the maroon sign-in header, dark everywhere else. */}
          <StatusBar style={pathname === '/sign-in' ? 'light' : 'dark'} />
          <View style={{ flex: 1 }}>
          {wide && pathname !== '/sign-in' ? <WebNav /> : null}
          <Stack
            screenOptions={{
              headerTintColor: colors.text,
              headerShadowVisible: false,
              headerTitleStyle: { color: colors.text },
              headerBackTitle: t('common.back'),
              contentStyle: { backgroundColor: colors.bg },
              statusBarStyle: 'dark',
              // Solid bar: on iOS 26 the default bar is see-through and pages started underneath it.
              headerTransparent: false,
              headerStyle: { backgroundColor: colors.bg },
              headerTitleAlign: 'center',
              title: '', // never show a raw route name like host/checkin/[id] while a screen loads
            }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="sign-in" options={{ headerShown: false, statusBarStyle: 'light' }} />
            <Stack.Screen name="(traveller)" options={{ headerShown: false }} />
            <Stack.Screen name="(host)" options={{ headerShown: false }} />
            <Stack.Screen name="pickup/[id]" options={{ presentation: 'modal', title: t('booking.pickupTitle') }} />
            <Stack.Screen name="plan/new" options={{ presentation: 'modal', headerShown: false }} />
            {/* These draw their own header; set here too so it's hidden while they load. */}
            <Stack.Screen name="plan/results" options={{ headerShown: false }} />
            <Stack.Screen name="spot/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="explore-map" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="reserve/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="booking/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="chat/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="host/booking/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="host/earning/[id]" options={{ headerShown: false }} />
          </Stack>
          </View>
          <UpdateWatcher />
        </AuthProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
