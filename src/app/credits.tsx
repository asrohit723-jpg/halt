import { useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Card, H2, Screen, Small, Title } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { money } from '@/lib/format';
import { useCredits, useMarkets } from '@/lib/queries';
import { space } from '@/lib/theme';

/** Halt Credits: prepaid top-ups bought through Stripe Checkout, used before the card at pickup. */
export default function Credits() {
  const { t } = useTranslation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const credits = useCredits();
  const markets = useMarkets();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rid = useRef<Record<string, string>>({});

  async function buy(market: string, amount: number) {
    const k = `${market}:${amount}`;
    setBusy(k);
    setErr(null);
    try {
      const returnBase = Platform.OS === 'web' ? `${window.location.origin}/credits` : Linking.createURL('credits');
      const r = await callFn<{ url: string }>('buy_credits', { market, amount, return_base: returnBase }, { requestId: (rid.current[k] ??= newRequestId()) });
      if (Platform.OS === 'web') return window.location.assign(r.url);
      await WebBrowser.openAuthSessionAsync(r.url, returnBase);
      setTimeout(() => credits.refetch(), 1500);
    } catch (e: any) {
      setErr(e.message);
      delete rid.current[k];
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('profile.credits') }} />
      <Title>{t('profile.credits')}</Title>
      {from === 'checkout' ? <Banner tone="success" text={t('booking.returnPolling')} /> : null}
      <Card>
        {(credits.data ?? []).filter((c) => c.amount > 0).map((c) => (
          <Body key={c.currency} style={{ fontSize: 24, fontWeight: '800' }}>
            {money(c.amount, c.currency)}
          </Body>
        ))}
        {!(credits.data ?? []).some((c) => c.amount > 0) ? <Body muted>{money(0, 'INR')}</Body> : null}
        <Small>{t('profile.creditsNote')}</Small>
      </Card>
      {(markets.data ?? []).map((m) => (
        <Card key={m.code} style={{ gap: space.sm }}>
          <H2 style={{ marginTop: 0 }}>{m.currency}</H2>
          {(m.credit_packs as number[]).map((amt) => (
            <Button key={amt} title={t('profile.pack', { amount: money(amt, m.currency) })} variant="secondary" loading={busy === `${m.code}:${amt}`} onPress={() => buy(m.code, amt)} />
          ))}
        </Card>
      ))}
      {err ? <Banner tone="danger" text={err} /> : null}
    </Screen>
  );
}
