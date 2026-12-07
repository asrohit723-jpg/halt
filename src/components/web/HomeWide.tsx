// Home on the website in a desktop-sized window: a welcome section (guests) or greeting, how it works,
// then the stores as a card grid with the map beside them, like Airbnb. Reuses Home's own pieces
// (search, filters, chips, list) so phone and desktop always show the same thing.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { TFunction } from 'i18next';

import Map, { type MapPoint } from '@/components/Map';
import PreviewBanner from '@/components/PreviewBanner';
import { ErrorState, Screen, SkeletonList } from '@/components/ui';
import type { useNearbySpots, NearbySpot } from '@/lib/nearby';
import { stockPhoto } from '@/lib/stockPhotos';
import { Text } from '@/lib/text';
import { colors, radius, space } from '@/lib/theme';

interface Props {
  t: TFunction;
  session: unknown;
  profile: { data?: { name?: string | null } | null };
  nearby: ReturnType<typeof useNearbySpots>;
  list: NearbySpot[];
  points: MapPoint[];
  searchEl: ReactNode;
  filtersEl: ReactNode;
  activeEl: ReactNode;
  catsEl: ReactNode;
  citiesEl: ReactNode;
  listEl: ReactNode;
  pickerEl: ReactNode;
  openSpot: (id: string) => void;
}

const HOW: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }[] = [
  { icon: 'search', title: 'web.how1Title', text: 'web.how1Text' },
  { icon: 'camera-outline', title: 'web.how2Title', text: 'web.how2Text' },
  { icon: 'card-outline', title: 'web.how3Title', text: 'web.how3Text' },
];

export default function HomeWide({ t, session, profile, nearby, list, points, searchEl, filtersEl, activeEl, catsEl, citiesEl, listEl, pickerEl, openSpot }: Props) {
  const name = profile.data?.name?.split(' ')[0];
  const photos = [list[0] ?? { id: 'hero-a', type: 'cafe' }, list[1] ?? { id: 'hero-b', type: 'hotel' }, list[2] ?? { id: 'hero-c', type: 'shop' }];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen width="wide">
        <PreviewBanner />
        {!session ? (
          <>
            {/* Welcome: what Halt is, and the search right there. */}
            <View style={styles.hero}>
              <View style={{ flex: 1.1, justifyContent: 'center', gap: space.lg }}>
                <Text style={styles.kicker}>{t('web.heroKicker')}</Text>
                <Text style={styles.heroTitle}>{t('web.heroTitle')}</Text>
                <Text style={styles.heroSub}>{t('web.heroSub')}</Text>
                <View style={{ maxWidth: 560, marginTop: space.sm }}>{searchEl}</View>
              </View>
              <View style={styles.collage}>
                <Image source={{ uri: stockPhoto(photos[0].id, photos[0].type) }} style={[styles.photo, { top: 0, left: 40, width: 300, height: 360 }]} contentFit="cover" />
                <Image source={{ uri: stockPhoto(photos[1].id, photos[1].type) }} style={[styles.photo, { top: 120, right: 0, width: 220, height: 260 }]} contentFit="cover" />
                <Image source={{ uri: stockPhoto(photos[2].id, photos[2].type) }} style={[styles.photo, { bottom: 0, left: 0, width: 200, height: 150 }]} contentFit="cover" />
              </View>
            </View>
            <View style={styles.how}>
              {HOW.map((h, i) => (
                <View key={h.title} style={styles.howItem}>
                  <View style={styles.howIcon}>
                    <Ionicons name={h.icon} size={22} color={colors.accent} />
                  </View>
                  <Text style={styles.howStep}>{i + 1}</Text>
                  <Text style={styles.howTitle}>{t(h.title)}</Text>
                  <Text style={styles.howText}>{t(h.text)}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <View style={styles.greetRow}>
            <Text style={styles.greet}>{name ? t('home.hi', { name }) : t('web.explore')}</Text>
            <View style={{ width: 560 }}>{searchEl}</View>
          </View>
        )}

        {activeEl ? <View style={{ maxWidth: 720 }}>{activeEl}</View> : null}

        <View style={styles.main}>
          <View style={{ flex: 1.3, minWidth: 0 }}>
            <View style={styles.controls}>
              {filtersEl}
              <View style={{ flex: 1, minWidth: 0 }}>{catsEl}</View>
            </View>
            {citiesEl}
            {nearby.isLoading ? (
              <View style={{ marginTop: space.lg }}>
                <SkeletonList count={2} height={240} />
              </View>
            ) : nearby.error ? (
              <ErrorState error={nearby.error} onRetry={() => nearby.refetch()} />
            ) : (
              <View style={{ marginTop: space.lg }}>{listEl}</View>
            )}
          </View>
          {points.length ? (
            // The map stays beside the list while it scrolls; a pin opens its store.
            <View style={styles.mapCol}>
              <Map points={points} height={640} onSelect={(id) => id !== 'me' && openSpot(id)} />
            </View>
          ) : null}
        </View>
      </Screen>
      {pickerEl}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: 48, backgroundColor: colors.accentSoft, borderRadius: 32, paddingHorizontal: 56, paddingVertical: 56, marginTop: space.sm },
  kicker: { fontSize: 14, fontWeight: '800', color: colors.accentBright, textTransform: 'uppercase', letterSpacing: 1.2 },
  heroTitle: { fontSize: 56, lineHeight: 62, fontWeight: '800', color: colors.text, letterSpacing: -1.6 },
  heroSub: { fontSize: 19, lineHeight: 28, color: colors.muted, maxWidth: 540 },
  collage: { flex: 1, minHeight: 420, position: 'relative' },
  photo: { position: 'absolute', borderRadius: 24, borderWidth: 6, borderColor: '#fff' },
  how: { flexDirection: 'row', gap: space.xl, marginTop: space.xxl },
  howItem: { flex: 1, gap: 6, padding: space.xl, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  howIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  howStep: { position: 'absolute', top: space.xl, right: space.xl, fontSize: 32, fontWeight: '800', color: colors.surfaceAlt },
  howTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  howText: { fontSize: 15, lineHeight: 22, color: colors.muted },
  greetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.xl, marginTop: space.sm },
  greet: { fontSize: 34, lineHeight: 40, fontWeight: '800', color: colors.text, letterSpacing: -0.8, flexShrink: 1 },
  main: { flexDirection: 'row', gap: 40, marginTop: space.xxl, alignItems: 'flex-start' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  // Web only: CSS sticky keeps the map in view beside the scrolling list.
  mapCol: { flex: 1, position: 'sticky' as 'relative', top: space.lg },
});
