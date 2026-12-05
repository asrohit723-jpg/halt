import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ScrollView, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BrowseSpot from '@/components/BrowseSpot';
import Map from '@/components/Map';
import { reasonLine } from '@/components/SpotCard';
import { Avatar, Banner, Button, Feature, IconButton, Rating, Row, Screen, Section, SkeletonList, SpotPhoto, StickyBar } from '@/components/ui';
import { useProfile } from '@/lib/auth';
import { approxOnly, dateTime, money, time } from '@/lib/format';
import type { PlanResult, SpotCardData } from '@/lib/planner';
import { isPreview, PREVIEW_REVIEWS } from '@/lib/preview';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

const WARN_MIN = 90; // see DECISIONS.md: warn when a spot closes less than 90 min after collect-by
const MIN_SLACK = 30;

export default function SpotDetail() {
  const { id, browse } = useLocalSearchParams<{ id: string; browse?: string }>();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { draft, setDraft } = useApp();
  const plan = draft.plan as PlanResult | null;
  const profile = useProfile();
  const now = useNow();
  const card: SpotCardData | undefined = plan
    ? [...plan.results.near_departure, ...plan.results.near_last_stop, ...plan.all].find((c) => c.id === id)
    : undefined;

  const reviews = useQuery({
    queryKey: ['reviews', id],
    enabled: !!id,
    queryFn: async () => {
      if (isPreview()) return PREVIEW_REVIEWS;
      const { data } = await supabase.from('reviews').select('id, stars, tags, comment, created_at').eq('spot_id', id!).order('created_at', { ascending: false }).limit(10);
      return data ?? [];
    },
  });

  // Opened from Home's map or list (or with no plan yet): browse the spot and book from there.
  if (browse === '1' || !plan || !card) return <BrowseSpot id={id!} reviews={reviews.data ?? []} reviewsLoading={reviews.isLoading} />;
  const tz = card.timezone;
  const ctx = { departure: plan.parsed.departure.name, lastStop: plan.last_stop?.name ?? null };
  const gapMin = card.closes_at ? (card.closes_at - card.collect_by) / 60_000 : Infinity;
  const tooEarly = gapMin < MIN_SLACK;
  const beware = !tooEarly && gapMin < WARN_MIN;
  const earlier = card.closes_at ? card.closes_at - MIN_SLACK * 60_000 : null;
  const price = money(card.price, plan.market.currency);
  const approx = approxOnly(card.price, plan.market.currency, profile.data?.display_currency);

  function reserve(collectBy?: number) {
    setDraft({ selected: { ...card!, collect_by: collectBy ?? card!.collect_by, relaxed: card!.relaxed || !!card!.closes_too_early }, collectOverride: collectBy ?? null });
    router.push(`/reserve/${card!.id}`);
  }

  const footer = tooEarly ? (
    <View style={{ gap: space.sm }}>
      {earlier && earlier > now + 30 * 60_000 ? <Button title={t('spot.collectInstead', { time: time(earlier, tz) })} onPress={() => reserve(earlier)} /> : null}
      <Button title={t('spot.chooseAnother')} variant="secondary" onPress={() => router.back()} />
    </View>
  ) : (
    <StickyBar
      left={
        <View>
          <Text style={{ fontSize: 17, color: colors.text }}>
            <Text style={{ fontWeight: '700' }}>{price}</Text> {t('results.totalSuffix')}
          </Text>
          {approx ? <Text style={type.tiny}>{approx}</Text> : null}
          <Text style={{ fontSize: 14, color: colors.text, textDecorationLine: 'underline' }}>{t('results.collectByShort', { time: time(card.collect_by, tz) })}</Text>
        </View>
      }
      action={<Button title={t('results.reserve')} onPress={() => reserve()} testID="reserve" />}
    />
  );

  const list = reviews.data ?? [];

  return (
    <Screen edges={[]} padded={false} footer={footer} bleed={insets.top + 260}>
      <Stack.Screen options={{ headerShown: false }} />
      <View>
        <SpotPhoto uri={card.storefront_url} seed={card.id} spotType={card.type} height={insets.top + 260} rounded={false} style={{ paddingTop: card.storefront_url ? 0 : insets.top }} />
        <IconButton icon="chevron-back" label={t('common.back')} onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + space.sm, left: space.lg }} />
      </View>

      <View style={{ paddingHorizontal: space.xl, paddingTop: space.xl }}>
        <Text style={type.title}>{card.name}</Text>
        <Text style={[type.body, { marginTop: 4 }]}>
          {t(`spotType.${card.type}`)} · {card.landmark ?? ctx.lastStop ?? ctx.departure}
        </Text>
        <View style={{ marginTop: 6 }}>
          <Rating avg={card.rating_avg} count={card.rating_count} />
        </View>

        {card.is_featured ? (
          <View style={{ marginTop: space.xl, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
            <Ionicons name="ribbon-outline" size={30} color={colors.text} />
            <View style={{ flex: 1 }}>
              <Text style={type.h3}>{t('results.featured')}</Text>
              <Text style={type.small}>{t('spot.featuredBody')}</Text>
            </View>
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>{Number(card.rating_avg).toFixed(2)}</Text>
              <Text style={type.tiny}>{t('results.reviewsCount', { count: card.rating_count })}</Text>
            </View>
          </View>
        ) : null}

        {tooEarly ? <Banner tone="danger" text={t('spot.tooEarly', { closes: time(card.closes_at, tz) })} /> : null}
        {beware ? <Banner tone="danger" text={t('spot.beware', { closes: time(card.closes_at, tz), collect: time(card.collect_by, tz) })} /> : null}

        <Section title={t('spot.offers')}>
          <Feature
            icon="time-outline"
            title={card.is_24h ? t('results.open247') : t('results.openUntil', { time: time(card.closes_at, tz) })}
            subtitle={t('results.collectByShort', { time: time(card.collect_by, tz) })}
          />
          <Feature
            icon="navigate-outline"
            title={t('reason.near_departure', { min: card.to_departure_min, place: ctx.departure })}
            subtitle={ctx.lastStop ? t('results.fromAnchor', { min: card.from_last_stop_min, place: ctx.lastStop }) : undefined}
          />
          <Feature icon="briefcase-outline" title={t('results.freeSlots', { count: card.free_slots })} subtitle={t('spot.slotRule')} />
          <Feature icon="shield-checkmark-outline" title={t('spot.custodyTitle')} subtitle={t('spot.custody')} />
          {card.offer_text ? <Feature icon="gift-outline" title={card.offer_text} subtitle={t('spot.offerSub')} /> : null}
          {card.reasons.length ? <Feature icon="sparkles-outline" title={t('spot.whyTitle')} subtitle={reasonLine(card, ctx)} /> : null}
        </Section>

        <Section title={card.rating_count ? `★ ${Number(card.rating_avg).toFixed(2)} · ${t('results.reviewsCount', { count: card.rating_count })}` : t('spot.reviews')}>
          {card.ai_summary ? (
            <Row style={{ alignItems: 'flex-start', marginBottom: space.lg }}>
              <Ionicons name="sparkles" size={18} color={colors.accent} />
              <Text style={[type.body, { flex: 1 }]}>{card.ai_summary}</Text>
            </Row>
          ) : null}
          {reviews.isLoading ? <SkeletonList count={1} height={120} /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
            {list.map((r: any, i: number) => (
              <View key={r.id} style={{ width: 280, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.lg, gap: space.sm }}>
                <Row>
                  <Avatar name={['A', 'R', 'S', 'M', 'P'][i % 5]} size={36} dark={false} />
                  <View>
                    <Text style={{ fontWeight: '600', color: colors.text }}>{t('spot.traveller')}</Text>
                    <Text style={type.tiny}>{dateTime(r.created_at, tz)}</Text>
                  </View>
                </Row>
                <Text style={{ fontSize: 12, color: colors.text }}>{'★'.repeat(r.stars)}</Text>
                {r.comment ? (
                  <Text style={type.body} numberOfLines={4}>
                    {r.comment}
                  </Text>
                ) : null}
                {r.tags?.length ? <Text style={type.small}>{r.tags.map((x: string) => t(`tags.${x}`)).join(' · ')}</Text> : null}
              </View>
            ))}
          </ScrollView>
        </Section>

        <Section title={t('spot.location')} subtitle={t('results.approxPin')}>
          <Map height={200} points={[{ id: card.id, lat: card.lat_approx, lng: card.lng_approx, label: card.name, kind: 'spot' }]} />
        </Section>
      </View>
    </Screen>
  );
}
