import '@/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AuthProvider } from '@/lib/auth';
import { NotificationsBridge } from '@/lib/notifications';
import { colors } from '@/lib/theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15_000 } },
});

export default function RootLayout() {
  const { t } = useTranslation();
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <AuthProvider>
          <NotificationsBridge />
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerTintColor: colors.text,
              headerShadowVisible: false,
              headerTitleStyle: { color: colors.text },
              headerBackTitle: t('common.back'),
              contentStyle: { backgroundColor: colors.bg },
            }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            <Stack.Screen name="(traveller)" options={{ headerShown: false }} />
            <Stack.Screen name="(host)" options={{ headerShown: false }} />
            <Stack.Screen name="checkout-return" options={{ headerShown: false }} />
            <Stack.Screen name="pickup/[id]" options={{ presentation: 'modal', title: t('booking.pickupTitle') }} />
          </Stack>
        </AuthProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
