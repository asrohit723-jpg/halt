// "Your money" on the Earnings screen: where the host's share of every stay is, in their own currency
// (on hold for 24 h after pickup → being sent → sent to their Stripe account), and the Stripe side
// (balance, payouts to the bank, dashboard). Before Stripe is set up: one clear "Get paid with Stripe".
import { useRef, useState } from 'react';
import { Linking as RNLinking, Platform, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Small } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { money as fmt } from '@/lib/format';
import { Text } from '@/lib/text';
import { colors, radius, space } from '@/lib/theme';
import { webUrl } from '@/lib/web';

interface Status {
  connected: boolean;
  details_submitted?: boolean;
  payouts_enabled?: boolean;
  waiting: number;
  currency?: string | null;
  balance?: { available: { amount: number; currency: string }[]; pending: { amount: number; currency: string }[] } | null;
  payouts?: { id: string; amount: number; currency: string; status: string; arrival_date: number }[];
  payout_schedule?: string | null;
  dashboard_url?: string | null;
}

// Stripe sends currencies in lower case.
const money = (minor: number, currency: string) => fmt(minor, currency.toUpperCase());
const sum = (xs?: { amount: number }[]) => (xs ?? []).reduce((a, x) => a + x.amount, 0);

/** One money line: coloured dot, label (with a short explanation under it), amount on the right. */
function Line({ dot, label, sub, amount }: { dot: string; label: string; sub: string; amount: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{label}</Text>
        <Small>{sub}</Small>
      </View>
      <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }} numberOfLines={1}>
        {amount}
      </Text>
    </View>
  );
}

export default function PayoutsCard({
  currency,
  onHold,
  ready,
  sent,
}: {
  currency: string;
  /** The host's shares in Halt's ledger, all time: held 24 h after pickup, ready to send, sent to Stripe. */
  onHold: number;
  ready: number;
  sent: number;
}) {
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
      const back = Platform.OS === 'web' ? webUrl('earnings') : Linking.createURL('earnings');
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
    const url = (await q.refetch()).data?.dashboard_url;
    if (!url) return;
    if (Platform.OS === 'web') window.open(url, '_blank');
    else await WebBrowser.openBrowserAsync(url).catch(() => RNLinking.openURL(url));
  }

  if (q.isLoading || !s) return null;
  const paidOut = !!(s.connected && s.payouts_enabled);
  const nothingYet = onHold + ready + sent === 0;
  const stripeCur = s.balance?.available[0]?.currency;
  const stripeTotal = sum(s.balance?.available) + sum(s.balance?.pending);

  return (
    <View style={{ marginTop: space.lg, backgroundColor: colors.bg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: paidOut ? colors.successSoft : colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={paidOut ? 'checkmark-circle' : 'card-outline'} size={20} color={paidOut ? colors.success : colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{t('payouts.yourMoney')}</Text>
          <Small>
            {paidOut
              ? t('payouts.readySub', { schedule: t(`payouts.schedule_${s.payout_schedule ?? 'daily'}`, { defaultValue: s.payout_schedule ?? '' }) })
              : t('payouts.setupSub')}
          </Small>
        </View>
      </View>

      {nothingYet ? (
        <Small style={{ marginVertical: space.xs }}>{t('payouts.firstEarnings')}</Small>
      ) : (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, marginTop: space.xs }}>
          <Line dot={colors.warning} label={t('payouts.onHold')} sub={t('payouts.onHoldSub')} amount={fmt(onHold, currency)} />
          <Line dot={colors.success} label={t('payouts.sending')} sub={paidOut ? t('payouts.sendingSub') : t('payouts.sendingSetup')} amount={fmt(ready, currency)} />
          <Line dot={colors.info} label={t('payouts.sent')} sub={t('payouts.sentSub')} amount={fmt(sent, currency)} />
        </View>
      )}

      {!s.connected || !s.details_submitted ? (
        <>
          <Small>{t('payouts.how')}</Small>
          <Button title={s.connected ? t('payouts.finish') : t('payouts.setup')} icon="card-outline" onPress={setUp} loading={busy} testID="payouts-setup" />
        </>
      ) : !s.payouts_enabled ? (
        <>
          <Banner tone="warning" text={t('payouts.needsMore')} />
          <Button title={t('payouts.finish')} onPress={setUp} loading={busy} />
        </>
      ) : (
        <>
          {/* The Stripe side, small: balance and bank payouts are in the Stripe account's own currency. */}
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
              <Small style={{ color: colors.text, fontWeight: '600' }}>{t('payouts.stripeBalance')}</Small>
              <Small style={{ color: colors.text, fontWeight: '700' }}>{stripeCur ? money(stripeTotal, stripeCur) : '—'}</Small>
            </View>
            {s.payouts?.length ? (
              s.payouts.slice(0, 3).map((p) => (
                <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                  <Small>
                    {t('payouts.toBank')} · {new Date(p.arrival_date * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                  </Small>
                  <Small>
                    {money(p.amount, p.currency)} · {t(`payouts.status_${p.status}`, { defaultValue: p.status })}
                  </Small>
                </View>
              ))
            ) : (
              <Small>{t('payouts.noneYet')}</Small>
            )}
          </View>
          {s.dashboard_url ? <Button title={t('payouts.dashboard')} variant="secondary" icon="open-outline" onPress={dashboard} /> : null}
        </>
      )}
      {err ? <Banner tone="danger" text={err} /> : null}
    </View>
  );
}
