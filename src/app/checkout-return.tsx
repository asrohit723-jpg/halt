// Stripe needs an https success URL. This page (on the web build) immediately sends the traveller back:
// into the app (exp:// in Expo Go, halt:// in the installed build) or, on web, to the booking.
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Body, ProgressLine, Screen } from '@/components/ui';

export default function CheckoutReturn() {
  const { t } = useTranslation();
  const { booking, app, credits } = useLocalSearchParams<{ booking?: string; app?: string; credits?: string }>();
  useEffect(() => {
    const base = typeof app === 'string' ? app : '';
    const target = credits ? base : `${base}${booking ?? ''}`;
    const isDeepLink = /^(halt|exp|exps):\/\//.test(base);
    if (Platform.OS === 'web' && isDeepLink) {
      window.location.replace(target);
      return;
    }
    if (credits) router.replace('/credits?from=checkout');
    else if (booking) router.replace(`/booking/${booking}?from=checkout`);
    else router.replace('/');
  }, [booking, app, credits]);
  return (
    <Screen edges={['top', 'bottom']}>
      <ProgressLine text={t('booking.returnPolling')} />
      <Body muted>Halt</Body>
    </Screen>
  );
}
