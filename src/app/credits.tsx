import { useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Card, EmptyState, H2, Row, Screen, Section, Small } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { dateTime, money } from '@/lib/format';
import { useMarkets, useWallet } from '@/lib/queries';
import { colors, radius, space, type } from '@/lib/theme';
import { packCoins } from '@shared/pricing.ts';

/**
 * Halt Wallet: Halt Coins are reward points (5 % back on card stays, 50 on sign-up) that can also be
 * bought through Stripe Checkout. A traveller may pay a booking with coins; card stays the default.
 */
export default function Wallet() {
  const { t } = useTranslation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const wallet = useWallet();
  const markets = useMarkets();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rid = useRef<Record<string, string>>({});
  const coins = wallet.data?.coins ?? 0;
  const inr = (markets.data ?? []).find((m) => m.currency === 'INR');
  const gbp = (markets.data ?? []).find((m) => m.currency === 'GBP');

  async function buy(market: string, amount: number) {
    const k = `${market}:${amount}`;
    setBusy(k);
    setErr(null);
    try {
      const returnBase = Platform.OS === 'web' ? `${window.location.origin}/credits` : Linking.createURL('credits');
      const r = await callFn<{ url: string }>('buy_credits', { market, amount, return_base: returnBase }, { requestId: (rid.current[k] ??= newRequestId()) });
      if (Platform.OS === 'web') return window.location.assign(r.url);
      await WebBrowser.openAuthSessionAsync(r.url, returnBase);
      // The webhook adds the coins; check a few times.
      for (const ms of [1500, 4000, 8000]) setTimeout(() => qc.invalidateQueries({ queryKey: ['wallet'] }), ms);
    } catch (e: any) {
      setErr(e.message);
      delete rid.current[k];
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('wallet.title') }} />
      {from === 'checkout' ? <Banner tone="success" text={t('wallet.bought')} /> : null}

      <Card style={{ backgroundColor: colors.ink, borderColor: colors.ink, gap: 6 }}>
        <Row style={{ gap: space.sm, alignItems: 'center' }}>
          <Ionicons name="logo-bitcoin" size={22} color="#FFD34D" />
          <Text style={{ color: '#fff', opacity: 0.8, fontSize: 14, fontWeight: '600' }}>{t('wallet.title')}</Text>
        </Row>
        <Text style={{ color: '#fff', fontSize: 34, fontWeight: '800', letterSpacing: -0.5 }} testID="coin-balance">
          {t('wallet.coins', { count: coins })}
        </Text>
        {inr && gbp ? (
          <Text style={{ color: '#fff', opacity: 0.75, fontSize: 13 }}>
            {t('wallet.worth', { inr: money(coins * inr.coin_value, 'INR'), gbp: money(coins * gbp.coin_value, 'GBP') })}
          </Text>
        ) : null}
      </Card>

      <Section title={t('wallet.howTitle')}>
        <Text style={[type.body, { lineHeight: 22, color: colors.muted }]}>{t('wallet.how')}</Text>
      </Section>

      <Section title={t('wallet.buyTitle')}>
        {(markets.data ?? []).map((m) => (
          <View key={m.code} style={{ gap: space.sm, marginBottom: space.md }}>
            <H2 style={{ marginTop: 0, fontSize: 15 }}>{m.currency}</H2>
            {(m.credit_packs as number[]).map((amt) => {
              const n = packCoins(amt, m.coin_value);
              const base = Math.floor(amt / m.coin_value);
              const pct = base ? Math.round(((n - base) / base) * 100) : 0;
              return (
                <Button
                  key={amt}
                  title={`${t('wallet.pack', { coins: n, price: money(amt, m.currency) })}${pct ? `  ·  ${t('wallet.bonus', { pct })}` : ''}`}
                  variant="secondary"
                  loading={busy === `${m.code}:${amt}`}
                  onPress={() => buy(m.code, amt)}
                />
              );
            })}
          </View>
        ))}
        {err ? <Banner tone="danger" text={err} /> : null}
      </Section>

      <Section title={t('wallet.history')}>
        {(wallet.data?.history ?? []).length === 0 ? <EmptyState icon="receipt-outline" text={t('wallet.noHistory')} /> : null}
        {(wallet.data?.history ?? []).map((h) => (
          <Row key={h.id} style={{ paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, gap: space.md }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: radius.pill,
                backgroundColor: h.amount >= 0 ? colors.successSoft : colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Ionicons name={h.amount >= 0 ? 'arrow-down' : 'arrow-up'} size={16} color={h.amount >= 0 ? colors.success : colors.text} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.body}>{t(`wallet.reason.${h.reason}`, { defaultValue: h.reason })}</Text>
              <Small>{dateTime(h.created_at)}</Small>
            </View>
            <Text style={{ fontWeight: '700', color: h.amount >= 0 ? colors.success : colors.text }}>
              {h.amount >= 0 ? '+' : '−'}
              {Math.abs(h.amount)}
            </Text>
          </Row>
        ))}
      </Section>
    </Screen>
  );
}
