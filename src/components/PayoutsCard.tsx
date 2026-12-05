// Host payouts through Stripe Connect, on the Earnings screen. Before set-up: "Get paid with Stripe"
// opens Stripe's own onboarding (bank account and identity checks happen on Stripe's page). After:
// the Stripe balance, the last payouts to the bank and a button to the host's Stripe Express dashboard.
import { useRef, useState } from 'react';
import { Linking as RNLinking, Platform, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Card, Row, Small } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { money as fmt } from '@/lib/format';
import { Text } from '@/lib/text';
import { colors, radius, space } from '@/lib/theme';

interface Status {
  connected: boolean;
  details_submitted?: boolean;
  payouts_enabled?: boolean;
  needs?: string[];
  waiting: number;
  currency?: string | null;
  balance?: { available: { amount: number; currency: string }[]; pending: { amount: number; currency: string }[] } | null;
  payouts?: { id: string; amount: number; currency: string; status: string; arrival_date: number }[];
  payout_schedule?: string | null;
  dashboard_url?: string | null;
}

const sum = (xs?: { amount: number; currency: string }[]) => (xs ?? []).reduce((a, x) => a + x.amount, 0);
// Stripe sends currencies in lower case.
const money = (minor: number, currency: string) => fmt(minor, currency.toUpperCase());

export default function PayoutsCard({ currency }: { currency: string }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['host', 'payouts'], queryFn: () => callFn<Status>('connect_status', {}, { mutating: false }) });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const rid = useRef(newRequestId());
  const s = q.data;

  async function setUp() {
    setBusy(true);
    setErr(null);
    try {
      const back = Platform.OS === 'web' ? `${window.location.origin}/earnings` : Linking.createURL('earnings');
      const r = await callFn<{ url: string }>('connect_onboard', { return_url: back }, { requestId: rid.current });
      rid.current = newRequestId();
      if (Platform.OS === 'web') return window.location.assign(r.url);
      await WebBrowser.openAuthSessionAsync(r.url, back, { preferEphemeralSession: true });
      q.refetch();
    } catch (e: any) {
      setErr(e.message);
      rid.current = newRequestId();
    } finally {
      setBusy(false);
    }
  }

  async function dashboard() {
    // A fresh one-time login link each time (they expire after a few minutes).
    const fresh = await q.refetch();
    const url = fresh.data?.dashboard_url;
    if (!url) return;
    if (Platform.OS === 'web') window.open(url, '_blank');
    else await WebBrowser.openBrowserAsync(url).catch(() => RNLinking.openURL(url));
  }

  if (q.isLoading || q.error || !s) return null;
  const ready = s.connected && s.payouts_enabled;
  const cur = s.balance?.available[0]?.currency ?? s.currency ?? currency;

  return (
    <Card style={{ marginTop: space.lg, gap: space.md }}>
      <Row style={{ gap: space.md }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: ready ? colors.successSoft : colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={ready ? 'checkmark-circle' : 'card-outline'} size={20} color={ready ? colors.success : colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{t('payouts.title')}</Text>
          <Small>{ready ? t('payouts.readySub', { schedule: t(`payouts.schedule_${s.payout_schedule ?? 'daily'}`, { defaultValue: s.payout_schedule ?? '' }) }) : t('payouts.setupSub')}</Small>
        </View>
      </Row>

      {!s.connected || !s.details_submitted ? (
        <>
          {s.waiting > 0 ? <Banner tone="info" text={t('payouts.waiting', { amount: money(s.waiting, cur) })} /> : null}
          <Body muted>{t('payouts.how')}</Body>
          <Button title={s.connected ? t('payouts.finish') : t('payouts.setup')} icon="logo-usd" onPress={setUp} loading={busy} testID="payouts-setup" />
        </>
      ) : !s.payouts_enabled ? (
        <>
          <Banner tone="warning" text={t('payouts.needsMore')} />
          <Button title={t('payouts.finish')} onPress={setUp} loading={busy} />
        </>
      ) : (
        <>
          <Row style={{ gap: space.md }}>
            <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md }}>
              <Small>{t('payouts.available')}</Small>
              <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>{money(sum(s.balance?.available), cur)}</Text>
            </View>
            <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md }}>
              <Small>{t('payouts.pending')}</Small>
              <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>{money(sum(s.balance?.pending), cur)}</Text>
            </View>
          </Row>
          {s.waiting > 0 ? <Small>{t('payouts.onTheWay', { amount: money(s.waiting, cur) })}</Small> : null}
          {s.payouts?.length ? (
            <View style={{ gap: 6 }}>
              <Small style={{ fontWeight: '700', color: colors.text }}>{t('payouts.recent')}</Small>
              {s.payouts.map((p) => (
                <Row key={p.id} style={{ justifyContent: 'space-between' }}>
                  <Small>{new Date(p.arrival_date * 1000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</Small>
                  <Small style={{ color: colors.text, fontWeight: '600' }}>
                    {money(p.amount, p.currency)} · {t(`payouts.status_${p.status}`, { defaultValue: p.status })}
                  </Small>
                </Row>
              ))}
            </View>
          ) : (
            <Small>{t('payouts.noneYet')}</Small>
          )}
          {s.dashboard_url ? <Button title={t('payouts.dashboard')} variant="secondary" icon="open-outline" onPress={dashboard} /> : null}
        </>
      )}
      {err ? <Banner tone="danger" text={err} /> : null}
    </Card>
  );
}
