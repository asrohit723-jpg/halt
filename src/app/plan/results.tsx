import { useMemo } from 'react';
import { router, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import Map, { type MapPoint } from '@/components/Map';
import PlanChips from '@/components/PlanChips';
import SpotCard from '@/components/SpotCard';
import { Banner, Body, EmptyState, ErrorState, LinkText, ProgressLine, Screen } from '@/components/ui';
import { useProfile } from '@/lib/auth';
import { usePlanner, type PlanResult, type SpotCardData } from '@/lib/planner';
import { useApp } from '@/lib/store';
import { space } from '@/lib/theme';

export default function Results() {
  const { t } = useTranslation();
  const { draft, setDraft } = useApp();
  const plan = draft.plan as PlanResult | null;
  const planner = usePlanner();
  const profile = useProfile();
  const display = profile.data?.display_currency ?? useApp.getState().displayCurrency;

  const mode = draft.mode ?? plan?.mode ?? 'near_departure';
  const cards: SpotCardData[] = plan ? plan.results[mode] : [];
  const ctx = { departure: plan?.parsed.departure.name ?? '', lastStop: plan?.last_stop?.name ?? null };

  const points = useMemo<MapPoint[]>(() => {
    if (!plan) return [];
    return [
      ...cards.map((c, i) => ({ id: c.id, lat: c.lat_approx, lng: c.lng_approx, label: c.name, kind: 'spot' as const, rank: i + 1 })),
      { id: 'departure', lat: plan.parsed.departure.lat, lng: plan.parsed.departure.lng, label: plan.parsed.departure.name, kind: 'departure' as const },
      ...plan.parsed.stops.map((s, i) => ({ id: `stop-${i}`, lat: s.lat, lng: s.lng, label: s.name, kind: 'stop' as const })),
    ];
  }, [plan, cards]);

  if (!plan) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: t('results.title') }} />
        <EmptyState text={t('results.none')} />
      </Screen>
    );
  }

  const explanation =
    mode === plan.mode && plan.explanation
      ? plan.explanation
      : t(`results.${mode}`, { departure: ctx.departure, stop: ctx.lastStop ?? ctx.departure });

  function reserve(c: SpotCardData) {
    setDraft({ selected: c, collectOverride: null });
    router.push(`/reserve/${c.id}`);
  }

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('results.title') }} />
      <PlanChips plan={plan} onReplan={(f) => planner.run(undefined, f)} />
      {planner.busy ? <ProgressLine text={t('home.finding')} /> : null}
      {planner.error ? <ErrorState error={planner.error} /> : null}
      <Body style={{ fontSize: 18, fontWeight: '600', marginTop: space.md }}>{explanation}</Body>
      {plan.last_stop ? (
        <LinkText
          title={mode === 'near_last_stop' ? t('results.toggleToDeparture') : t('results.toggleToLastStop')}
          onPress={() => setDraft({ mode: mode === 'near_last_stop' ? 'near_departure' : 'near_last_stop' })}
        />
      ) : null}
      {plan.relaxed ? <Banner text={t('results.relaxed')} tone="warning" /> : null}
      <Map points={points} onSelect={(id) => cards.some((c) => c.id === id) && router.push(`/spot/${id}`)} />
      <Body muted style={{ fontSize: 14, marginBottom: space.sm }}>{t('results.approxPin')}</Body>
      {cards.length ? (
        cards.map((c, i) => (
          <SpotCard
            key={c.id}
            c={c}
            rank={i + 1}
            mode={mode}
            ctx={ctx}
            currency={plan.market.currency}
            display={display}
            onOpen={() => router.push(`/spot/${c.id}`)}
            onReserve={() => reserve(c)}
          />
        ))
      ) : (
        <EmptyState text={t('results.none')} />
      )}
      <LinkText title={t('results.seeAll')} onPress={() => router.push('/plan/all')} />
    </Screen>
  );
}
