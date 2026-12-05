import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import Map, { type MapPoint } from '@/components/Map';
import PlanChips from '@/components/PlanChips';
import SpotCard, { pillPrice } from '@/components/SpotCard';
import Glass, { hasLiquidGlass } from '@/components/Glass';
import { Banner, EmptyState, ErrorState, IconButton, LinkText, ProgressLine, Row, Screen } from '@/components/ui';
import { useProfile } from '@/lib/auth';
import { time } from '@/lib/format';
import { usePlanner, type PlanResult, type SpotCardData } from '@/lib/planner';
import { useApp } from '@/lib/store';
import { colors, radius, shadowSm, space, type } from '@/lib/theme';

export default function Results() {
  const { t } = useTranslation();
  const { draft, setDraft } = useApp();
  const plan = draft.plan as PlanResult | null;
  const planner = usePlanner();
  const profile = useProfile();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const display = profile.data?.display_currency ?? useApp.getState().displayCurrency;

  const mode = draft.mode ?? plan?.mode ?? 'near_departure';
  const cards = useMemo<SpotCardData[]>(() => (plan ? plan.results[mode] : []), [plan, mode]);
  const ctx = { departure: plan?.parsed.departure.name ?? '', lastStop: plan?.last_stop?.name ?? null };

  const points = useMemo<MapPoint[]>(() => {
    if (!plan) return [];
    return [
      { id: 'departure', lat: plan.parsed.departure.lat, lng: plan.parsed.departure.lng, label: plan.parsed.departure.name, kind: 'departure' as const },
      ...plan.parsed.stops.map((s, i) => ({ id: `stop-${i}`, lat: s.lat, lng: s.lng, label: s.name, kind: 'stop' as const })),
      ...cards.map((c, i) => ({ id: c.id, lat: c.lat_approx, lng: c.lng_approx, label: c.name, kind: 'spot' as const, rank: i + 1, pill: pillPrice(c, plan.market.currency) })),
    ];
  }, [plan, cards]);

  const header = (
    <Row style={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm, gap: space.md }}>
      <IconButton icon="chevron-back" label={t('common.back')} onPress={() => router.back()} />
      {plan ? (
        <Pressable onPress={() => setEditing(!editing)} accessibilityRole="button" style={[{ flex: 1, borderRadius: radius.pill }, !hasLiquidGlass && shadowSm]}>
          <Glass interactive style={{ borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }} numberOfLines={1}>
              {plan.parsed.departure.name}
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
              {plan.parsed.transport === 'other' // a place-and-time search: show the pick-up time, not a departure
                ? `${t('explore.pickupBy')} ${time(plan.breakdown.collect_by, plan.market.timezone)}`
                : `${time(plan.parsed.departure_at, plan.market.timezone)} · ${t(`transport.${plan.parsed.transport}`)}`}{' '}
              · {t('common.bags', { count: plan.parsed.bags })}
            </Text>
          </Glass>
        </Pressable>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <IconButton icon={editing ? 'close' : 'options-outline'} label={t('results.edit')} onPress={() => setEditing(!editing)} />
    </Row>
  );

  if (!plan) {
    return (
      <Screen edges={['top']} header={header}>
        <Stack.Screen options={{ headerShown: false }} />
        <EmptyState text={t('results.none')} />
      </Screen>
    );
  }

  const tooLate = plan.empty_reason === 'too_late';
  const explanation =
    mode === plan.mode && plan.explanation ? plan.explanation : t(`results.${mode}`, { departure: ctx.departure, stop: ctx.lastStop ?? ctx.departure });
  const noneText = tooLate
    ? t('results.tooLate', { time: time(plan.parsed.departure_at, plan.market.timezone), place: ctx.departure })
    : t('results.none');

  function reserve(c: SpotCardData) {
    setDraft({ selected: c, collectOverride: null });
    router.push(`/reserve/${c.id}`);
  }

  return (
    <Screen edges={['top']} header={header}>
      <Stack.Screen options={{ headerShown: false }} />
      {editing ? (
        <View style={{ marginBottom: space.lg }}>
          <PlanChips plan={plan} onReplan={(f) => planner.run(undefined, f)} />
        </View>
      ) : null}
      {planner.busy ? <ProgressLine text={t('home.finding')} /> : null}
      {planner.error ? <ErrorState error={planner.error} /> : null}

      {tooLate ? (
        <Banner text={noneText} tone="warning" />
      ) : (
        <Row style={{ alignItems: 'flex-start', gap: space.md, marginBottom: space.lg }}>
          <Ionicons name="sparkles" size={20} color={colors.accent} style={{ marginTop: 2 }} />
          <Text style={[type.body, { flex: 1, fontWeight: '500' }]}>{explanation}</Text>
        </Row>
      )}

      {plan.last_stop && !tooLate ? (
        <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: 4, marginBottom: space.lg }}>
          {(['near_last_stop', 'near_departure'] as const).map((m) => {
            const on = m === mode;
            return (
              <Pressable
                key={m}
                onPress={() => setDraft({ mode: m })}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[{ flex: 1, minHeight: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.bg : 'transparent' }, on && shadowSm]}>
                <Text style={{ fontSize: 14, fontWeight: on ? '700' : '500', color: on ? colors.text : colors.muted }} numberOfLines={1}>
                  {m === 'near_last_stop' ? t('results.tabLastStop', { place: ctx.lastStop }) : t('results.tabDeparture', { place: ctx.departure })}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {plan.relaxed ? <Banner text={t('results.relaxed')} tone="warning" /> : null}
      <Map points={points} height={240} selectedId={selected} onSelect={(id) => (cards.some((c) => c.id === id) ? setSelected(id) : null)} />
      <Text style={[type.tiny, { marginTop: -8, marginBottom: space.lg }]}>{t('results.approxPin')}</Text>

      {tooLate ? null : <Text style={[type.h2, { marginBottom: space.lg }]}>{t('results.countTitle', { count: cards.length })}</Text>}
      {cards.length ? (
        cards.map((c, i) => (
          <View key={c.id} style={selected === c.id ? { borderLeftWidth: 3, borderLeftColor: colors.ink, paddingLeft: space.md, marginLeft: -space.md - 3 } : undefined}>
            <SpotCard
              c={c}
              rank={i + 1}
              mode={mode}
              ctx={ctx}
              currency={plan.market.currency}
              display={display}
              onOpen={() => router.push(`/spot/${c.id}`)}
              onReserve={() => reserve(c)}
            />
          </View>
        ))
      ) : tooLate ? null : (
        <EmptyState text={noneText} />
      )}
      <LinkText title={t('results.seeAll')} onPress={() => router.push('/plan/all')} />
    </Screen>
  );
}
