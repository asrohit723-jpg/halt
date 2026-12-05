import { useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Button, EmptyState, IconButton, KV, LinkText, Rating, Row, Screen, Section, Small, SpotPhoto, Toggle } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { useAuth, useProfile } from '@/lib/auth';
import { durationMin, money, moneyWithApprox, time } from '@/lib/format';
import type { PlanResult, SpotCardData } from '@/lib/planner';
import { isPreview } from '@/lib/preview';
import { useMarkets, useTeam, useWallet } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { colors, radius, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';
import { webUrl } from '@/lib/web';
import { coinsFor, taxPortion } from '@shared/pricing.ts';
import GuestPrompt from '@/components/GuestPrompt';

function Reserve() {
  const { t } = useTranslation();
  const { draft } = useApp();
  const plan = draft.plan as PlanResult | null;
  const card = draft.selected as SpotCardData | null;
  const profile = useProfile();
  const qc = useQueryClient();
  const requestId = useRef(newRequestId()); // same id for retries and double taps => one booking
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const now = useNow();
  const wallet = useWallet();
  const markets = useMarkets();
  const [method, setMethod] = useState<'card' | 'coins'>('card');
  // Halt for Teams: members of an active company bill it by default (no card hold). Card, coins and
  // team billing are mutually exclusive.
  const team = useTeam();
  const [teamChoice, setTeamChoice] = useState<boolean | null>(null);
  const teamName = team.data?.status === 'active' ? team.data.name : null;
  const billTeam = !!teamName && (teamChoice ?? true);

  const header = (
    <Row style={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm }}>
      <IconButton icon="chevron-back" label={t('common.back')} onPress={() => router.back()} />
      <Text style={[type.h3, { flex: 1, textAlign: 'center', marginRight: 40 }]}>{t('reserve.title')}</Text>
    </Row>
  );

  if (!plan || !card) return <Screen header={header}><EmptyState text={t('results.none')} /></Screen>;
  const tz = card.timezone;
  const cur = plan.market.currency;
  const bags = plan.parsed.bags;
  const dropAt = Math.max(now, Date.parse(plan.parsed.drop_at));
  const stayMin = Math.max(60, Math.ceil((card.collect_by - dropAt) / 3_600_000) * 60);
  const coinValue = (markets.data ?? []).find((m) => m.code === plan.market.code)?.coin_value ?? 100;
  const have = wallet.data?.coins ?? 0;
  const need = coinsFor(card.hold, coinValue);
  const coinsCoverAll = !billTeam && method === 'coins' && have >= need;

  async function pay() {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const returnBase = Platform.OS === 'web' ? webUrl('booking/') : Linking.createURL('booking/');
      const res = await callFn<{ booking_id: string; url: string | null; paid_with: 'card' | 'coins' | 'team' }>(
        'start_checkout',
        {
          spot_id: card!.id,
          bags,
          drop_at: new Date(dropAt).toISOString(),
          collect_by: new Date(card!.collect_by).toISOString(),
          relaxed: !!card!.relaxed,
          return_base: returnBase,
          use_coins: !billTeam && method === 'coins',
          bill_team: billTeam,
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
      if (isPreview() || res.paid_with === 'coins' || res.paid_with === 'team' || !res.url) {
        qc.invalidateQueries({ queryKey: ['bookings'] });
        qc.invalidateQueries({ queryKey: ['wallet'] });
        router.replace(`/booking/${res.booking_id}`);
        return;
      }
      if (Platform.OS === 'web') {
        window.location.assign(res.url);
        return;
      }
      await WebBrowser.openAuthSessionAsync(res.url, returnBase, { preferEphemeralSession: true }); // no "wants to use stripe.com to Sign In" alert
      qc.invalidateQueries({ queryKey: ['bookings'] });
      router.replace(`/booking/${res.booking_id}?from=checkout`);
    } catch (e: any) {
      setErr(e.code === 'blocked' ? t('reserve.blocked') : e.code === 'network' ? t('common.offline') : e.message);
      if (e.code === 'team_cap' || e.code === 'team_not_active') {
        setTeamChoice(false); // fall back to card for this booking
        qc.invalidateQueries({ queryKey: ['team'] });
      }
      requestId.current = newRequestId(); // a failed attempt may be retried as a new request
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top']} header={header} footer={
        <Button
          title={billTeam ? t('teams.bookTeam', { name: teamName }) : coinsCoverAll ? t('wallet.payWithCoins') : t('reserve.pay')}
          onPress={pay}
          loading={busy}
          testID="pay"
          icon={billTeam ? 'briefcase' : coinsCoverAll ? 'wallet' : 'lock-closed'}
        />
      }>
      <Stack.Screen options={{ headerShown: false }} />
      <Row style={{ gap: space.lg, alignItems: 'center' }}>
        <SpotPhoto uri={card.storefront_url} seed={card.id} spotType={card.type} height={96} style={{ width: 110 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={type.h3} numberOfLines={2}>
            {card.name}
          </Text>
          <Small>{t(`spotType.${card.type}`)}</Small>
          <Rating avg={card.rating_avg} count={card.rating_count} size={13} />
        </View>
      </Row>

      <Section title={t('reserve.yourStay')}>
        <KV k={t('reserve.dropOff')} v={time(dropAt, tz)} />
        <KV k={t('reserve.collect')} v={time(card.collect_by, tz)} />
        <KV k={t('home.bags')} v={String(bags)} />
      </Section>

      <Section title={t('reserve.priceDetails')}>
        <KV k={t('reserve.estimateLine', { bags: t('common.bags', { count: bags }), duration: durationMin(stayMin) })} v={money(card.price, cur)} />
        <KV k={t('reserve.taxLine', { rate: Math.round(plan.market.tax_rate * 100) })} v={money(taxPortion(card.price, plan.market.tax_rate), cur)} />
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space.sm }} />
        <KV k={t('reserve.estimate')} v={moneyWithApprox(card.price, cur, profile.data?.display_currency)} strong />
      </Section>

      <Section title={t('wallet.payTitle')}>
        {teamName ? (
          <Row
            style={{ gap: space.md, alignItems: 'center', padding: space.lg, borderRadius: radius.md, borderWidth: billTeam ? 2 : 1, borderColor: billTeam ? colors.ink : colors.border, marginBottom: space.sm }}>
            <Ionicons name="briefcase-outline" size={22} color={colors.text} />
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '700' }]}>{t('teams.billTeam', { name: teamName })}</Text>
              <Small>{t('teams.billTeamSub')}</Small>
            </View>
            <Toggle value={billTeam} onValueChange={(v) => setTeamChoice(v)} label={t('teams.billTeam', { name: teamName })} />
          </Row>
        ) : null}
        <View style={{ gap: space.sm, opacity: billTeam ? 0.4 : 1 }} pointerEvents={billTeam ? 'none' : 'auto'}>
          <PayOption
            selected={method === 'card'}
            icon="card-outline"
            title={t('wallet.payCard')}
            sub={t('wallet.payCardSub')}
            onPress={() => setMethod('card')}
            testID="pay-card"
          />
          <PayOption
            selected={method === 'coins'}
            icon="wallet-outline"
            title={`${t('wallet.payCoins')} · ${t('wallet.coins', { count: have })}`}
            sub={have <= 0 ? t('wallet.payCoinsNone') : have >= need ? t('wallet.payCoinsFull', { have, need }) : t('wallet.payCoinsPart', { have })}
            onPress={() => setMethod('coins')}
            disabled={have <= 0}
            testID="pay-coins"
          />
        </View>
      </Section>

      <Section title={t('reserve.howHold')}>
        <Text style={[type.body, { lineHeight: 24 }]}>
          {billTeam
            ? t('teams.noHold', { name: teamName })
            : t('reserve.hold', { hold: money(card.hold, cur), from: money((card.first_block_price ?? plan.market.first_block_price) * bags, cur), bags: t('common.bags', { count: bags }) })}
        </Text>
      </Section>

      <Section title={t('reserve.groundRules')}>
        <Text style={[type.body, { lineHeight: 24 }]}>{t('reserve.rules', { limit: money(plan.market.valuables_limit ?? 1000000, cur) })}</Text>
        <LinkText title={t('reserve.fullTerms')} onPress={() => router.push('/legal/terms')} />
      </Section>

      <Small style={{ marginTop: space.lg }}>{t('reserve.agreeByPaying')}</Small>
      {busy ? <Small style={{ marginTop: space.md }}>{t('reserve.opening')}</Small> : null}
      {err ? <Banner text={err} tone="danger" /> : null}
    </Screen>
  );
}

function PayOption({
  selected,
  icon,
  title,
  sub,
  onPress,
  disabled,
  testID,
}: {
  selected: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.md,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.ink : colors.border,
        opacity: disabled ? 0.55 : 1,
      }}>
      <Ionicons name={icon} size={24} color={selected ? colors.ink : colors.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h3}>{title}</Text>
        <Text style={[type.small, { lineHeight: 18 }]}>{sub}</Text>
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? colors.ink : colors.borderStrong} />
    </Pressable>
  );
}

/** Guests see a sign-in prompt here; everything else needs an account. */
export default function ReserveScreen() {
  const { session } = useAuth();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!session)
    return (
      <Screen>
        <IconButton icon="chevron-back" label={t('common.back')} onPress={() => router.back()} />
        <GuestPrompt icon="lock-closed-outline" title={t('explore.guestBookTitle')} text={t('explore.guestBookText')} next={`/reserve/${id}`} />
      </Screen>
    );
  return <Reserve />;
}
