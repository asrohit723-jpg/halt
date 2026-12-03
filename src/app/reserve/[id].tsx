import { useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router, Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Card, EmptyState, KV, LinkText, Screen, Small, Title } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { useProfile } from '@/lib/auth';
import { money, moneyWithApprox, time } from '@/lib/format';
import type { PlanResult, SpotCardData } from '@/lib/planner';
import { useApp } from '@/lib/store';
import { space } from '@/lib/theme';

export default function Reserve() {
  const { t } = useTranslation();
  const { draft } = useApp();
  const plan = draft.plan as PlanResult | null;
  const card = draft.selected as SpotCardData | null;
  const profile = useProfile();
  const qc = useQueryClient();
  const requestId = useRef(newRequestId()); // same id for retries and double taps => one booking
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!plan || !card) return <EmptyState text={t('results.none')} />;
  const tz = card.timezone;
  const cur = plan.market.currency;
  const bags = plan.parsed.bags;
  const dropAt = Math.max(Date.now(), Date.parse(plan.parsed.drop_at));

  async function pay() {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const returnBase = Platform.OS === 'web' ? `${window.location.origin}/booking/` : Linking.createURL('booking/');
      const res = await callFn<{ booking_id: string; url: string }>(
        'start_checkout',
        {
          spot_id: card!.id,
          bags,
          drop_at: new Date(dropAt).toISOString(),
          collect_by: new Date(card!.collect_by).toISOString(),
          relaxed: !!card!.relaxed,
          return_base: returnBase,
          plan: {
            departure: plan!.parsed.departure,
            departure_at: plan!.parsed.departure_at,
            transport: plan!.parsed.transport as any,
            stops: plan!.parsed.stops,
            language: plan!.parsed.language,
          },
        },
        { requestId: requestId.current },
      );
      if (Platform.OS === 'web') {
        window.location.assign(res.url);
        return;
      }
      await WebBrowser.openAuthSessionAsync(res.url, returnBase);
      qc.invalidateQueries({ queryKey: ['bookings'] });
      router.replace(`/booking/${res.booking_id}?from=checkout`);
    } catch (e: any) {
      setErr(e.code === 'blocked' ? t('reserve.blocked') : e.message);
      requestId.current = newRequestId(); // a failed attempt may be retried as a new request
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      edges={[]}
      footer={
        <>
          <Small>{t('reserve.rules', { limit: money(plan.market.valuables_limit ?? 1000000, cur) })}</Small>
          <LinkText title={t('reserve.fullTerms')} onPress={() => router.push('/legal/terms')} />
          <Button title={t('reserve.pay')} onPress={pay} loading={busy} testID="pay" />
        </>
      }>
      <Stack.Screen options={{ title: t('reserve.title') }} />
      <Title>{card.name}</Title>
      <Card>
        <KV k={t('home.bags')} v={String(bags)} />
        <KV k={t('reserve.dropOff')} v={time(dropAt, tz)} />
        <KV k={t('reserve.collect')} v={time(card.collect_by, tz)} />
        <KV k={t('reserve.estimate')} v={moneyWithApprox(card.price, cur, profile.data?.display_currency)} />
      </Card>
      <Body style={{ marginTop: space.sm, lineHeight: 24 }}>
        {t('reserve.hold', {
          hold: money(card.hold, cur),
          from: money(plan.market.first_block_price * bags, cur),
          bags: t('common.bags', { count: bags }),
        })}
      </Body>
      {busy ? <Small style={{ marginTop: space.md }}>{t('reserve.opening')}</Small> : null}
      {err ? <Banner text={err} tone="danger" /> : null}
    </Screen>
  );
}
