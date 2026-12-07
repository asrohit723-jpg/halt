// Explore (Home), Airbnb style: a search pill (with a separate Ask-AI button), two optional filters
// (bags, pick-up time), category chips, a map preview that opens the full map, and photo cards for the
// spots near you. Location off: a row of city chips (the last pick is remembered; never guessed).
// Location on but nothing within 40 km: the nearest Halt city. Guests can use all of it; signing in is
// only needed to book.
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BookingCard from '@/components/BookingCard';
import ExploreCard, { usePriceLabel } from '@/components/ExploreCard';
import Glass from '@/components/Glass';
import Map, { type MapPoint } from '@/components/Map';
import PreviewBanner from '@/components/PreviewBanner';
import HaltLogo from '@/components/HaltLogo';
import { CoinIcon, EmptyState, ErrorState, Screen, SkeletonList } from '@/components/ui';
import { useAuth, useProfile } from '@/lib/auth';
import { CATS, type Cat } from '@/lib/categories';
import { time } from '@/lib/format';
import TimePicker from '@/components/TimePicker';
import HomeWide from '@/components/web/HomeWide';
import { useWide } from '@/lib/layout';
import { useNearbySpots } from '@/lib/nearby';
import { useMyBookings, useWallet } from '@/lib/queries';
import { colors, radius, shadow, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed', 'rejected'];

export default function Home() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const bookings = useMyBookings();
  const wallet = useWallet();
  const profile = useProfile();
  const nearby = useNearbySpots();
  const priceOf = usePriceLabel();
  const now = useNow();
  const [cat, setCat] = useState<Cat>('all');
  const [untilOpen, setUntilOpen] = useState(false);
  const wide = useWide(); // website on a computer: hero, card grid and a map beside the list

  // The booking that matters most right now: bags in storage first, then the next drop-off.
  const STORED = ['checked_in', 'partially_released', 'overstay', 'payment_failed'];
  const active = (bookings.data ?? [])
    .filter((b) => ACTIVE.includes(b.status) && (b.status !== 'rejected' || now - Date.parse(b.drop_at) < 6 * 3_600_000))
    .sort((a, b) => Number(STORED.includes(b.status)) - Number(STORED.includes(a.status)) || Date.parse(a.drop_at) - Date.parse(b.drop_at))[0];
  const list = nearby.spots.filter((s) => cat === 'all' || s.type === cat);
  const points: MapPoint[] = [
    ...list.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: 'spot' as const, pill: s.reviews ? `★ ${s.rating.toFixed(1)}` : s.name })),
    ...(nearby.origin ? [{ id: 'me', lat: nearby.origin.lat, lng: nearby.origin.lng, label: t('explore.you'), kind: 'me' as const }] : []),
  ];
  const openSpot = (id: string) => router.push({ pathname: '/spot/[id]', params: { id, browse: '1' } });
  const openMap = () => router.push({ pathname: '/explore-map', params: { cat } });
  const title = nearby.city ? t('explore.cityTitle', { city: nearby.city }) : t('explore.nearTitle');
  // City chips: always when location is off; when it's on, only while browsing a picked city (with "Near me").
  const showCities = nearby.cities.length > 0 && (!nearby.located || !!nearby.city);
  const until = nearby.until && nearby.until > now ? nearby.until : null;
  const defaultUntil = new Date(Math.ceil((now + 3 * 3_600_000) / 900_000) * 900_000);

  const searchEl = (
    // Search pill: tap to plan by place and time; the sparkle opens Ask Halt AI.
    <View style={[styles.search, shadow]}>
      <Pressable
        onPress={() => router.push('/plan/new')}
        style={styles.searchMain}
        accessibilityRole="search"
        accessibilityLabel={t('explore.searchTitle')}
        testID="open-planner">
        <Ionicons name="search" size={22} color={colors.text} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{t('explore.searchTitle')}</Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 1 }} numberOfLines={1}>
            {t('explore.searchHint')}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={() => router.push({ pathname: '/plan/new', params: { mode: 'ai' } })}
        style={styles.aiBtn}
        accessibilityRole="button"
        accessibilityLabel={t('explore.tabAi')}
        testID="open-ai">
        <Ionicons name="sparkles" size={18} color="#fff" />
      </Pressable>
    </View>
  );
  const filtersEl = (
    // Optional filters: with neither set, cards show open/closed only.
    <View style={styles.filters}>
      {nearby.bags ? (
        <View style={[styles.filter, styles.filterOn]}>
          <Pressable
            onPress={() => nearby.setFilters({ bags: nearby.bags! > 1 ? nearby.bags! - 1 : null })}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('explore.fewerBags')}>
            <Ionicons name="remove" size={18} color="#fff" />
          </Pressable>
          <Text style={styles.filterTextOn}>{t('explore.filterBags', { count: nearby.bags })}</Text>
          <Pressable
            onPress={() => nearby.setFilters({ bags: Math.min(20, nearby.bags! + 1) })}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('explore.moreBags')}>
            <Ionicons name="add" size={18} color="#fff" />
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => nearby.setFilters({ bags: 1 })} style={styles.filter} accessibilityRole="button" testID="filter-bags">
          <Ionicons name="bag-handle-outline" size={16} color={colors.text} />
          <Text style={styles.filterText}>{t('explore.filterBagsAny')}</Text>
        </Pressable>
      )}
      <Pressable onPress={() => setUntilOpen(true)} style={[styles.filter, until ? styles.filterOn : null]} accessibilityRole="button" testID="filter-until">
        <Ionicons name="time-outline" size={16} color={until ? '#fff' : colors.text} />
        <Text style={until ? styles.filterTextOn : styles.filterText}>{until ? t('explore.filterUntil', { time: time(until) }) : t('explore.filterUntilAny')}</Text>
      </Pressable>
      {nearby.bags || until ? (
        <Pressable onPress={() => nearby.setFilters({ bags: null, until: null })} hitSlop={8} accessibilityRole="button" style={{ paddingHorizontal: space.xs }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.muted, textDecorationLine: 'underline' }}>{t('explore.clearFilters')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
  const activeEl = active ? (
    <View style={{ marginTop: space.xl }}>
      <Text style={styles.kicker}>{t('home.activeBooking')}</Text>
      <BookingCard b={active} style={{ marginBottom: 0 }} />
    </View>
  ) : null;
  const catsEl = (
    // Category chips
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: space.xl, marginHorizontal: -space.xl }}
      contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl }}>
      {CATS.map((c) => {
        const on = c.key === cat;
        return (
          <Pressable key={c.key} onPress={() => setCat(c.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
            <Ionicons name={c.icon} size={18} color={on ? '#fff' : colors.text} />
            <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : colors.text }}>{t(`explore.${c.key}`)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
  const citiesEl = (
    <>
      {/* Location off: which city? Remembered once picked; never guessed. */}
      {showCities ? (
        <View style={{ marginTop: space.lg }}>
          {nearby.needsCity ? (
            <>
              <Text style={type.h2}>{t('explore.pickCityTitle')}</Text>
              <Text style={[type.small, { marginTop: 2, marginBottom: space.sm }]}>{t('explore.pickCityText')}</Text>
            </>
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -space.xl }}
            contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl }}>
            {nearby.located ? (
              <Pressable onPress={() => nearby.chooseCity(null)} accessibilityRole="button" style={styles.chip}>
                <Ionicons name="navigate" size={16} color={colors.text} />
                <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{t('explore.nearMe')}</Text>
              </Pressable>
            ) : null}
            {nearby.cities.map((c) => {
              const on = c.city === nearby.city;
              return (
                <Pressable
                  key={c.city}
                  onPress={() => nearby.chooseCity(c.city)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, on && styles.chipOn]}
                  testID={`city-${c.city}`}>
                  <Ionicons name="location-outline" size={16} color={on ? '#fff' : colors.text} />
                  <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : colors.text }}>{c.city}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </>
  );
  const listEl = (
    <>
      {list.length || nearby.spots.length ? (
        <View style={styles.listHead}>
          <Text style={type.h2}>{title}</Text>
          <Text style={type.small}>{t('explore.count', { count: list.length })}</Text>
        </View>
      ) : null}
      {list.length ? (
        <View style={wide ? styles.grid : null}>
          {list.map((s) => (
            <View key={s.id} style={wide ? styles.cell : null}>
              <ExploreCard s={s} price={priceOf(s.market, s.price)} onPress={() => openSpot(s.id)} />
            </View>
          ))}
        </View>
      ) : nearby.spots.length ? (
        <EmptyState icon="search-outline" text={t('explore.none')} />
      ) : nearby.needsCity ? null : nearby.nearestCity ? (
        // Location on, but no store within 40 km: say how far the nearest Halt city is, and offer it.
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Ionicons name="navigate" size={32} color={colors.accent} />
          </View>
          <Text style={[type.h2, { textAlign: 'center' }]}>{t('explore.noneNearTitle')}</Text>
          <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>
            {t('explore.nearestCity', { city: nearby.nearestCity.city, km: nearby.nearestCity.km })}
          </Text>
          <Pressable onPress={() => nearby.chooseCity(nearby.nearestCity!.city)} accessibilityRole="button" style={styles.emptyBtn} testID="browse-nearest-city">
            <Ionicons name="location-outline" size={18} color={colors.text} />
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{t('explore.browseCity', { city: nearby.nearestCity.city })}</Text>
          </Pressable>
        </View>
      ) : (
        // No Halt spots in this city yet: say so plainly and invite local businesses to list.
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Ionicons name="storefront" size={34} color={colors.accent} />
          </View>
          <Text style={[type.h2, { textAlign: 'center' }]}>{t('explore.emptyTitle')}</Text>
          <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>{t('explore.emptyText')}</Text>
          {/* Only guests are invited to list a place; signed-in travellers aren't shown hosting. */}
          {!session ? (
            <Pressable onPress={() => router.push({ pathname: '/sign-in', params: { next: '/host/onboarding' } })} accessibilityRole="button" style={styles.emptyBtn}>
              <Ionicons name="add-circle-outline" size={18} color={colors.text} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{t('explore.listSpot')}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </>
  );
  const pickerEl = (
    <TimePicker
      visible={untilOpen}
      value={until ? new Date(until) : defaultUntil}
      min={new Date(now + 30 * 60_000)}
      onPick={(d) => {
        setUntilOpen(false);
        nearby.setFilters({ until: d.getTime() });
      }}
      onClose={() => setUntilOpen(false)}
    />
  );

  if (wide) return <HomeWide {...{ t, session, profile, nearby, list, points, title, searchEl, filtersEl, activeEl, catsEl, citiesEl, listEl, pickerEl, openSpot }} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen aboveTabs>
        <PreviewBanner />
        <View style={styles.topRow}>
          {profile.data?.name ? (
            // One calm line: the first name, bold. Avatar and profile live on the Profile tab.
            <Text style={styles.greetName} numberOfLines={1}>
              {t('home.hi', { name: profile.data.name.split(' ')[0] })}
            </Text>
          ) : (
            <View style={styles.greet}>
              <HaltLogo size={34} />
              <Text style={styles.wordmark}>halt</Text>
            </View>
          )}
          {session ? (
            wallet.data ? (
              <Pressable onPress={() => router.push('/credits')} style={styles.coins} accessibilityRole="button">
                <CoinIcon size={16} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{t('wallet.coins', { count: wallet.data.coins ?? 0 })}</Text>
              </Pressable>
            ) : null
          ) : (
            <Pressable onPress={() => router.push('/sign-in')} style={styles.signIn} accessibilityRole="button" testID="home-sign-in">
              <Ionicons name="person-circle-outline" size={18} color="#fff" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#fff' }}>{t('explore.signIn')}</Text>
            </Pressable>
          )}
        </View>

        {searchEl}
        {filtersEl}
        {activeEl}
        {catsEl}
        {citiesEl}

        {nearby.isLoading ? (
          <View style={{ marginTop: space.lg }}>
            <SkeletonList count={2} height={240} />
          </View>
        ) : nearby.error ? (
          <ErrorState error={nearby.error} onRetry={() => nearby.refetch()} />
        ) : (
          <>
            {/* Map preview: tap anywhere to open the full map. */}
            {points.length ? (
              <Pressable onPress={openMap} accessibilityRole="button" accessibilityLabel={t('explore.openMap')} style={{ marginTop: space.lg }}>
                <View pointerEvents="none">
                  <Map points={points} height={300} focus />
                </View>
                <Glass style={styles.expand}>
                  <Ionicons name="expand" size={18} color={colors.text} />
                </Glass>
              </Pressable>
            ) : null}
            {listEl}
            <View style={{ height: 60 }} />
          </>
        )}
      </Screen>

      {pickerEl}

      {/* Floating Map button, Airbnb style */}
      {list.length ? (
        <View pointerEvents="box-none" style={[styles.floatWrap, { bottom: Platform.OS === 'ios' ? insets.bottom + 10 : space.lg }]}>
          <Pressable onPress={openMap} accessibilityRole="button" style={({ pressed }) => [styles.mapBtn, shadow, pressed && { transform: [{ scale: 0.96 }] }]} testID="open-map">
            <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>{t('explore.openMap')}</Text>
            <Ionicons name="map" size={18} color="#fff" />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, marginBottom: space.md, minHeight: 40 },
  greet: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexShrink: 1 },
  greetName: { flexShrink: 1, fontSize: 24, lineHeight: 30, color: colors.text, fontWeight: '800', letterSpacing: -0.4 },
  wordmark: { fontSize: 26, lineHeight: 30, color: colors.text, fontWeight: '800', letterSpacing: -0.8 },
  coins: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  signIn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 66,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingRight: space.sm,
  },
  searchMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.xl, paddingVertical: space.md },
  aiBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 13, fontWeight: '700', color: colors.accent, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  filters: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  filterOn: { backgroundColor: colors.ink, borderColor: colors.ink, gap: 10 },
  filterText: { fontSize: 13, fontWeight: '600', color: colors.text },
  filterTextOn: { fontSize: 13, fontWeight: '700', color: '#fff' },
  expand: { position: 'absolute', right: 12, bottom: 28, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  listHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.sm, marginBottom: space.lg },
  empty: { alignItems: 'center', gap: space.md, marginTop: space.xxl, paddingHorizontal: space.lg },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: space.sm,
    paddingHorizontal: 20,
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.text,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.md },
  cell: { width: '50%', paddingHorizontal: space.md },
  floatWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  mapBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 20, minHeight: 48 },
});
