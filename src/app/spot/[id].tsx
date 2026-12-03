import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { reasonLine } from '@/components/SpotCard';
import { Banner, Body, Button, Card, Chip, EmptyState, H2, Row, Screen, SkeletonList, Small, Title } from '@/components/ui';
import { useProfile } from '@/lib/auth';
import { moneyWithApprox, time } from '@/lib/format';
import type { PlanResult, SpotCardData } from '@/lib/planner';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { radius, space } from '@/lib/theme';

const WARN_MIN = 90; // see DECISIONS.md: warn when a spot closes less than 90 min after collect-by
const MIN_SLACK = 30;

export default function SpotDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { draft, setDraft } = useApp();
  const plan = draft.plan as PlanResult | null;
  const profile = useProfile();
  const card: SpotCardData | undefined = plan
    ? [...plan.results.near_departure, ...plan.results.near_last_stop, ...plan.all].find((c) => c.id === id)
    : undefined;

  const reviews = useQuery({
    queryKey: ['reviews', id],
    enabled: !!id,
    queryFn: async () => {
      const { data } = await supabase.from('reviews').select('id, stars, tags, comment, created_at').eq('spot_id', id!).order('created_at', { ascending: false }).limit(10);
      return data ?? [];
    },
  });

  if (!plan || !card) {
    return (
      <Screen edges={[]}>
        <EmptyState text={t('results.none')} />
      </Screen>
    );
  }
  const tz = card.timezone;
  const ctx = { departure: plan.parsed.departure.name, lastStop: plan.last_stop?.name ?? null };
  const gapMin = card.closes_at ? (card.closes_at - card.collect_by) / 60_000 : Infinity;
  const tooEarly = gapMin < MIN_SLACK;
  const beware = !tooEarly && gapMin < WARN_MIN;
  const earlier = card.closes_at ? card.closes_at - MIN_SLACK * 60_000 : null;

  function reserve(collectBy?: number) {
    setDraft({ selected: { ...card!, collect_by: collectBy ?? card!.collect_by, relaxed: card!.relaxed || !!card!.closes_too_early }, collectOverride: collectBy ?? null });
    router.push(`/reserve/${card!.id}`);
  }

  return (
    <Screen
      edges={[]}
      footer={
        tooEarly ? (
          <>
            {earlier && earlier > Date.now() + 30 * 60_000 ? (
              <Button title={t('spot.collectInstead', { time: time(earlier, tz) })} onPress={() => reserve(earlier)} />
            ) : null}
            <Button title={t('spot.chooseAnother')} variant="secondary" onPress={() => router.back()} />
          </>
        ) : (
          <Button title={t('results.reserve')} onPress={() => reserve()} />
        )
      }>
      <Stack.Screen options={{ title: card.name }} />
      {card.storefront_url ? <Image source={{ uri: card.storefront_url }} style={{ height: 180, borderRadius: radius.md, marginBottom: space.md }} /> : null}
      <Title>{card.name}</Title>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.sm }}>
        <Chip label={t(`spotType.${card.type}`)} />
        {card.is_featured ? <Chip label={t('results.featured')} tone="success" /> : null}
        <Chip label={card.is_24h ? t('results.open247') : t('results.openUntil', { time: time(card.closes_at, tz) })} />
      </Row>
      {tooEarly ? <Banner tone="danger" text={t('spot.tooEarly', { closes: time(card.closes_at, tz) })} /> : null}
      {beware ? <Banner tone="danger" text={t('spot.beware', { closes: time(card.closes_at, tz), collect: time(card.collect_by, tz) })} /> : null}
      <Card>
        <Body style={{ fontWeight: '700' }}>{t('results.price', { price: moneyWithApprox(card.price, plan.market.currency, profile.data?.display_currency) })}</Body>
        <Small>{t('results.freeSlots', { count: card.free_slots })}</Small>
        <Small>
          {t('home.collectBy')}: {time(card.collect_by, tz)}
        </Small>
        {card.reasons.length ? <Body style={{ fontWeight: '600' }}>{reasonLine(card, ctx)}</Body> : null}
        {card.landmark ? <Small>📍 {card.landmark}</Small> : null}
        {card.offer_text ? <Small>🎁 {t('spot.offer', { offer: card.offer_text })}</Small> : null}
        <Small>{t('results.approxPin')}</Small>
      </Card>
      <H2>{t('spot.reviews')}</H2>
      {card.ai_summary ? <Body style={{ fontStyle: 'italic', marginBottom: space.sm }}>“{card.ai_summary}”</Body> : null}
      {reviews.isLoading ? <SkeletonList count={2} height={60} /> : null}
      {(reviews.data ?? []).map((r: any) => (
        <View key={r.id} style={{ paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: '#eee' }}>
          <Body>{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</Body>
          {r.comment ? <Body>{r.comment}</Body> : null}
          {r.tags?.length ? <Small>{r.tags.map((x: string) => t(`tags.${x}`)).join(' · ')}</Small> : null}
        </View>
      ))}
    </Screen>
  );
}
