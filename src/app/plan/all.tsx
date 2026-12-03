import { router, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import Map from '@/components/Map';
import SpotCard from '@/components/SpotCard';
import { EmptyState, Screen } from '@/components/ui';
import { useProfile } from '@/lib/auth';
import { time } from '@/lib/format';
import type { PlanResult } from '@/lib/planner';
import { useApp } from '@/lib/store';

/** Every nearby spot open at drop-off with free slots, including ones that close too early (warned on open). */
export default function AllNearby() {
  const { t } = useTranslation();
  const plan = useApp((s) => s.draft.plan) as PlanResult | null;
  const mode = useApp((s) => s.draft.mode) ?? 'near_departure';
  const profile = useProfile();
  if (!plan) return <EmptyState text={t('results.none')} />;
  const ctx = { departure: plan.parsed.departure.name, lastStop: plan.last_stop?.name ?? null };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('results.allTitle') }} />
      <Map
        height={260}
        points={[
          ...plan.all.map((c) => ({ id: c.id, lat: c.lat_approx, lng: c.lng_approx, label: c.name, kind: 'spot' as const })),
          { id: 'departure', lat: plan.parsed.departure.lat, lng: plan.parsed.departure.lng, label: plan.parsed.departure.name, kind: 'departure' as const },
        ]}
        onSelect={(id) => id !== 'departure' && router.push(`/spot/${id}`)}
      />
      {plan.all.length ? (
        plan.all.map((c) => (
          <SpotCard
            key={c.id}
            c={c}
            mode={mode}
            ctx={ctx}
            currency={plan.market.currency}
            display={profile.data?.display_currency}
            onOpen={() => router.push(`/spot/${c.id}`)}
          />
        ))
      ) : (
        <EmptyState
          text={
            plan.empty_reason === 'too_late'
              ? t('results.tooLate', { time: time(plan.parsed.departure_at, plan.market.timezone), place: ctx.departure })
              : t('results.none')
          }
        />
      )}
    </Screen>
  );
}
