// A spot opened from Home's map or list, before any plan: its details plus a booking bar (bags and a
// pick-up time). "Book here" asks the planner for this spot at that time, then opens checkout.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Map from '@/components/Map';
import TimePicker from '@/components/TimePicker';
import { Avatar, Banner, Button, EmptyState, ErrorState, Feature, IconButton, ProgressLine, Rating, Row, Screen, Section, SkeletonList, SpotPhoto, Stepper } from '@/components/ui';
import { dateTime, money, time } from '@/lib/format';
import { openDirections } from '@/lib/maps';
import { useBrowseSpot } from '@/lib/nearby';
import { usePlanner } from '@/lib/planner';
import { useMarkets } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { colors, NARROW, radius, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

const H = 3_600_000;
const quarter = (t: number) => Math.ceil(t / (15 * 60_000)) * 15 * 60_000;

export default function BrowseSpot({ id, reviews, reviewsLoading }: { id: string; reviews: any[]; reviewsLoading: boolean }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const markets = useMarkets();
  const planner = usePlanner();
  const setDraft = useApp((s) => s.setDraft);
  const now = useNow();
  const { spot: s, isLoading } = useBrowseSpot(id);
  // Start from Home's filters when the traveller set them.
  const homeBags = useApp((x) => x.nearbyBags);
  const homeUntil = useApp((x) => x.nearbyUntil);
  // Drop-off is now, or when the spot opens; pick-up defaults to four hours later.
  const dropAt = s && !s.open && s.opensAt ? s.opensAt : now;
  const [bags, setBags] = useState(homeBags ?? 1);
  const [pickup, setPickup] = useState<number | null>(homeUntil && homeUntil > now ? homeUntil : null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [notThen, setNotThen] = useState(false);
  const pick = pickup ?? quarter(dropAt + 4 * H);

  if (isLoading || !s) {
    return (
      <Screen>
        <IconButton icon="chevron-back" label={t('common.back')} onPress={() => router.back()} />
        {isLoading ? <SkeletonList count={3} /> : <EmptyState icon="storefront-outline" text={t('explore.unavailable')} />}
      </Screen>
    );
  }
  const tz = s.timezone;
  const m = (markets.data ?? []).find((x) => x.code === s.market);
  const status = s.open
    ? s.is24h || s.closesAt == null
      ? t('explore.open24')
      : t('explore.openUntil', { time: time(s.closesAt, tz) })
    : s.opensAt
      ? t('explore.opensAt', { time: time(s.opensAt, tz) })
      : t('explore.closedToday');

  async function book() {
    setNotThen(false);
    const res = await planner.run(undefined, {
      departure: { name: s!.name, lat: s!.lat, lng: s!.lng },
      departure_at: new Date(pick + 30 * 60_000).toISOString(),
      collect_by: new Date(pick).toISOString(),
      drop_at: dropAt > now + 60_000 ? new Date(dropAt).toISOString() : undefined,
      transport: 'other',
      bags,
    });
    if (!res) return;
    const card = [...res.results.near_departure, ...res.results.near_last_stop, ...res.all].find((c) => c.id === id);
    if (!card || card.closes_too_early) {
      setNotThen(true);
      return;
    }
    setDraft({ selected: { ...card, collect_by: pick, relaxed: card.relaxed }, collectOverride: pick });
    router.push(`/reserve/${id}`);
  }

  const footer = (
    <View style={{ gap: space.md }}>
      {notThen ? <Banner tone="warning" text={t('explore.notThen')} /> : null}
      {planner.error ? <ErrorState error={planner.error} /> : null}
      {planner.busy ? <ProgressLine text={t('explore.checking')} /> : null}
      {/* Drop off → pick up, and how many bags. Pick-up is the latest time the traveller comes back. */}
      <View style={styles.times}>
        <View style={styles.timeCell}>
          <Text style={styles.timeLabel} numberOfLines={1}>{t('explore.dropAt')}</Text>
          <Text style={styles.timeValue} numberOfLines={1}>{dropAt > now + 60_000 ? time(dropAt, tz) : t('explore.now')}</Text>
        </View>
        {/* Narrow Android phones: no arrow and smaller bag buttons, so the pick-up time fits on one line. */}
        {NARROW ? null : <Ionicons name="arrow-forward" size={16} color={colors.faint} />}
        <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityHint={t('explore.pickupHelp')} style={[styles.timeCell, styles.timeEdit]}>
          <Text style={styles.timeLabel} numberOfLines={1}>{t('explore.pickupShort')}</Text>
          <Row style={{ gap: 4 }}>
            <Text style={[styles.timeValue, { flexShrink: 1 }]}>{time(pick, tz)}</Text>
            <Ionicons name="chevron-down" size={14} color={colors.muted} />
          </Row>
        </Pressable>
        <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: colors.border }} />
        <Stepper value={bags} min={1} max={20} onChange={setBags} compact={NARROW} />
      </View>
      <Text style={{ fontSize: 12, color: colors.muted, marginTop: -4 }}>{t('explore.pickupHelp')}</Text>
      <Button title={t('explore.bookHere')} icon="bag-check-outline" loading={planner.busy} onPress={book} testID="book-here" />
    </View>
  );

  return (
    <Screen edges={[]} padded={false} footer={footer} bleed={insets.top + 240}>
      <Stack.Screen options={{ headerShown: false }} />
      <View>
        <SpotPhoto seed={s.id} spotType={s.type} height={insets.top + 240} rounded={false} style={{ paddingTop: insets.top }} />
        <IconButton icon="chevron-back" label={t('common.back')} onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + space.sm, left: space.lg }} />
      </View>

      <View style={{ paddingHorizontal: space.xl, paddingTop: space.xl }}>
        <Text style={type.title}>{s.name}</Text>
        <Text style={[type.body, { marginTop: 4 }]}>{[t(`spotType.${s.type}`), s.landmark].filter(Boolean).join(' · ')}</Text>
        <Row style={{ marginTop: 6, gap: space.md }}>
          <Rating avg={s.rating} count={s.reviews} />
          <Text style={{ fontSize: 14, fontWeight: '600', color: s.open ? colors.success : colors.danger }}>{status}</Text>
        </Row>

        <Section title={t('spot.offers')}>
          {m ? (
            <Feature
              icon="pricetag-outline"
              title={`${t('explore.from', { price: money(s.price ?? m.first_block_price, m.currency), hours: m.first_block_hours ?? 2 })} ${t('explore.perBag')}`}
              subtitle={s.price ? t('explore.hostPrice') : t('home.how3')}
            />
          ) : null}
          <Feature icon="time-outline" title={status} />
          <Feature icon="shield-checkmark-outline" title={t('spot.custodyTitle')} subtitle={t('spot.custody')} />
          {s.offer ? <Feature icon="gift-outline" title={s.offer} subtitle={t('spot.offerSub')} /> : null}
        </Section>

        <Section title={s.reviews ? `★ ${s.rating.toFixed(2)} · ${t('results.reviewsCount', { count: s.reviews })}` : t('spot.reviews')}>
          {s.summary ? (
            <Row style={{ alignItems: 'flex-start', marginBottom: space.lg }}>
              <Ionicons name="sparkles" size={18} color={colors.accent} />
              <Text style={[type.body, { flex: 1 }]}>{s.summary}</Text>
            </Row>
          ) : null}
          {reviewsLoading ? <SkeletonList count={1} height={120} /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
            {reviews.map((r: any, i: number) => (
              <View key={r.id} style={styles.review}>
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
              </View>
            ))}
          </ScrollView>
        </Section>

        <Section title={t('spot.location')} subtitle={t('results.approxPin')}>
          <Map height={200} points={[{ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: 'spot' }]} />
          <Button title={t('explore.openInMaps')} icon="navigate-outline" variant="secondary" onPress={() => openDirections(s.lat, s.lng, s.name)} testID="open-in-maps" />
        </Section>
      </View>

      <TimePicker
        visible={pickerOpen}
        value={new Date(pick)}
        min={new Date(dropAt + H)}
        onClose={() => setPickerOpen(false)}
        onPick={(d) => {
          setPickup(d.getTime());
          setNotThen(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  times: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.sm },
  timeCell: { paddingHorizontal: space.sm, paddingVertical: 4 },
  timeEdit: { flex: 1, borderRadius: radius.md, backgroundColor: colors.surface },
  timeLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  timeValue: { fontSize: 15, fontWeight: '700', color: colors.text },
  review: { width: 280, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.lg, gap: space.sm },
});
