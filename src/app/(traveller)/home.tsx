// Explore (Home), Airbnb style: a search pill (with a separate Ask-AI button), category chips, a map
// preview that opens the full map, and photo cards for the spots near you. Guests can use all of it;
// signing in is only needed to book.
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
import { cityOfTz } from '@/lib/format';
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
  const title = nearby.origin || !list[0] ? t('explore.nearTitle') : t('explore.cityTitle', { city: cityOfTz(list[0].timezone) });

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

        {/* Search pill: tap to plan by place and time; the sparkle opens Ask Halt AI. */}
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

        {active ? (
          <View style={{ marginTop: space.xl }}>
            <Text style={styles.kicker}>{t('home.activeBooking')}</Text>
            <BookingCard b={active} style={{ marginBottom: 0 }} />
          </View>
        ) : null}

        {/* Category chips */}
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

            {list.length || nearby.spots.length ? (
              <View style={styles.listHead}>
                <Text style={type.h2}>{title}</Text>
                <Text style={type.small}>{t('explore.count', { count: list.length })}</Text>
              </View>
            ) : null}
            {list.length ? (
              list.map((s) => <ExploreCard key={s.id} s={s} price={priceOf(s.market, s.price)} onPress={() => openSpot(s.id)} />)
            ) : nearby.spots.length ? (
              <EmptyState icon="search-outline" text={t('explore.none')} />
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
            <View style={{ height: 60 }} />
          </>
        )}
      </Screen>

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
  floatWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  mapBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 20, minHeight: 48 },
});
