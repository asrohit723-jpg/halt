// Home: Airbnb-style browsing. A search pill opens the planner (one sentence or the form); below it,
// spot categories, a map and the spots near you, each with its rating, distance and opening hours.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import BookingCard from '@/components/BookingCard';
import Map, { type MapPoint } from '@/components/Map';
import NearbyCard from '@/components/NearbyCard';
import PreviewBanner from '@/components/PreviewBanner';
import { CoinIcon, EmptyState, ErrorState, Row, Screen, SkeletonList } from '@/components/ui';
import { useProfile } from '@/lib/auth';
import { cityOfTz, money } from '@/lib/format';
import { useNearbySpots, type SpotType } from '@/lib/nearby';
import { useMarkets, useMyBookings, useWallet } from '@/lib/queries';
import { colors, radius, shadow, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed', 'rejected'];
type Cat = 'all' | Exclude<SpotType, 'other'>;
const CATS: { key: Cat; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'all', icon: 'apps-outline' },
  { key: 'cafe', icon: 'cafe-outline' },
  { key: 'restaurant', icon: 'restaurant-outline' },
  { key: 'hotel', icon: 'bed-outline' },
  { key: 'shop', icon: 'storefront-outline' },
];

export default function Home() {
  const { t } = useTranslation();
  const bookings = useMyBookings();
  const wallet = useWallet();
  const profile = useProfile();
  const markets = useMarkets();
  const nearby = useNearbySpots();
  const now = useNow();
  const [cat, setCat] = useState<Cat>('all');

  const active = (bookings.data ?? []).find(
    (b) => ACTIVE.includes(b.status) && (b.status !== 'rejected' || now - Date.parse(b.drop_at) < 6 * 3_600_000),
  );
  const coins = wallet.data?.coins ?? 0;
  const list = nearby.spots.filter((s) => cat === 'all' || s.type === cat);
  const priceOf = (code: string) => {
    const m = (markets.data ?? []).find((x) => x.code === code);
    return m ? t('explore.from', { price: money(m.first_block_price, m.currency), hours: m.first_block_hours ?? 2 }) : null;
  };
  const points: MapPoint[] = [
    ...list.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: 'spot' as const, pill: s.reviews ? `★ ${s.rating.toFixed(1)}` : s.name })),
    ...(nearby.origin ? [{ id: 'me', lat: nearby.origin.lat, lng: nearby.origin.lng, label: 'You', kind: 'me' as const }] : []),
  ];
  const open = (id: string) => id !== 'me' && router.push({ pathname: '/spot/[id]', params: { id, browse: '1' } });

  return (
    <Screen aboveTabs>
      <PreviewBanner />
      <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
        <Text style={[type.small, { fontWeight: '600', color: colors.text }]}>{profile.data?.name ? t('home.hi', { name: profile.data.name }) : 'Halt'}</Text>
        {wallet.data ? (
          <Pressable onPress={() => router.push('/credits')} style={styles.coins} accessibilityRole="button">
            <CoinIcon size={16} />
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{t('wallet.coins', { count: coins })}</Text>
          </Pressable>
        ) : null}
      </Row>

      {/* Search pill: opens the planner sheet (describe the day, or fill in the form). */}
      <Pressable
        onPress={() => router.push('/plan/new')}
        accessibilityRole="search"
        accessibilityLabel={t('explore.searchTitle')}
        testID="open-planner"
        style={({ pressed }) => [styles.search, shadow, pressed && { transform: [{ scale: 0.985 }] }]}>
        <View style={styles.searchIcon}>
          <Ionicons name="sparkles" size={18} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{t('explore.searchTitle')}</Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 1 }} numberOfLines={1}>
            {t('explore.searchSub')}
          </Text>
        </View>
        <Ionicons name="search" size={20} color={colors.text} />
      </Pressable>

      {active ? (
        <View style={{ marginTop: space.xl }}>
          <Text style={styles.kicker}>{t('home.activeBooking')}</Text>
          <BookingCard b={active} style={{ marginBottom: 0 }} />
        </View>
      ) : null}

      {/* Categories, Airbnb style: icon over label, a dark underline on the chosen one. */}
      <View style={styles.catBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', gap: space.md }}>
          {CATS.map((c) => {
            const on = c.key === cat;
            return (
              <Pressable key={c.key} onPress={() => setCat(c.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.cat, on && styles.catOn]}>
                <Ionicons name={c.icon} size={24} color={on ? colors.text : colors.muted} />
                <Text style={{ fontSize: 12, fontWeight: on ? '700' : '600', color: on ? colors.text : colors.muted }}>{t(`explore.${c.key}`)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {nearby.isLoading ? (
        <SkeletonList count={3} />
      ) : nearby.error ? (
        <ErrorState error={nearby.error} onRetry={() => nearby.refetch()} />
      ) : (
        <>
          {points.length ? <Map points={points} height={230} onSelect={open} focus /> : null}
          <Row style={{ justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.xs }}>
            <Text style={type.h2}>{nearby.origin || !list[0] ? t('explore.nearTitle') : t('explore.cityTitle', { city: cityOfTz(list[0].timezone) })}</Text>
            <Text style={type.small}>{t('explore.count', { count: list.length })}</Text>
          </Row>
          {list.length ? (
            <View>
              {list.map((s, i) => (
                <View key={s.id} style={i ? styles.divider : null}>
                  <NearbyCard s={s} price={priceOf(s.market)} onPress={() => open(s.id)} />
                </View>
              ))}
            </View>
          ) : (
            <EmptyState icon="search-outline" text={t('explore.none')} />
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  coins: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 66,
    paddingLeft: space.md,
    paddingRight: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  searchIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 13, fontWeight: '700', color: colors.accent, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: space.sm },
  catBar: { marginTop: space.xl, marginBottom: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  cat: { alignItems: 'center', gap: 4, paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: 'transparent', minWidth: 48 },
  catOn: { borderBottomColor: colors.ink },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
