// Full-screen Explore map: rating pins, zoom and "show my location" buttons, category chips and a
// card carousel. Swiping the cards moves the map; tapping a pin brings its card up.
import { useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapCard, usePriceLabel } from '@/components/ExploreCard';
import ExploreMapView, { type ExploreMapHandle } from '@/components/ExploreMapView';
import Glass from '@/components/Glass';
import { IconButton } from '@/components/ui';
import { useNearbySpots, type NearbySpot } from '@/lib/nearby';
import { colors, radius, space } from '@/lib/theme';
import { CATS, type Cat } from '@/lib/categories';

export default function ExploreMap() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ cat?: Cat }>();
  const nearby = useNearbySpots();
  const priceOf = usePriceLabel();
  const [cat, setCat] = useState<Cat>(params.cat ?? 'all');
  const [selected, setSelected] = useState<string | null>(null);
  const [located, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const me = located ?? nearby.here; // the GPS fix usually arrives after this screen opens
  const map = useRef<ExploreMapHandle>(null);
  const list = useRef<FlatList<NearbySpot>>(null);
  const spots = nearby.spots.filter((s) => cat === 'all' || s.type === cat);
  const cardW = Math.min(width - space.xl * 2, 440); // website: cards stay card-sized on a wide screen
  const step = cardW + space.md;

  function pick(id: string, from: 'pin' | 'card') {
    setSelected(id);
    const i = spots.findIndex((s) => s.id === id);
    const s = spots[i];
    if (!s) return;
    if (from === 'pin') list.current?.scrollToOffset({ offset: i * step, animated: true });
    else map.current?.goTo(s.lat, s.lng);
  }

  async function locate() {
    try {
      let perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return;
      const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setMe(p);
      map.current?.goTo(p.lat, p.lng, true);
    } catch {
      /* location unavailable: stay where we are */
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <ExploreMapView
        ref={map}
        pins={spots.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.reviews ? `★ ${s.rating.toFixed(1)}` : s.name }))}
        selectedId={selected}
        onSelect={(id) => pick(id, 'pin')}
        me={me}
      />

      {/* Top: back, search pill, categories */}
      <View style={[styles.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg }}>
          <IconButton icon="chevron-back" label={t('common.back')} onPress={() => router.back()} />
          <Pressable onPress={() => router.push('/plan/new')} style={{ flex: 1, borderRadius: radius.pill }} accessibilityRole="search">
            <Glass interactive style={styles.pill}>
              <Ionicons name="search" size={18} color={colors.text} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                  {t('explore.searchTitle')}
                </Text>
                <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
                  {t('explore.count', { count: spots.length })}
                </Text>
              </View>
            </Glass>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm }}>
          {CATS.map((c) => {
            const on = c.key === cat;
            return (
              <Pressable key={c.key} onPress={() => (setCat(c.key), setSelected(null))} style={{ borderRadius: radius.pill }} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Glass interactive tint={on ? colors.ink : undefined} style={[styles.chip, on && { backgroundColor: colors.ink }]}>
                  <Ionicons name={c.icon} size={16} color={on ? '#fff' : colors.text} />
                  <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : colors.text }}>{t(`explore.${c.key}`)}</Text>
                </Glass>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Right: show me, zoom in, zoom out */}
      <View style={[styles.controls, { top: insets.top + 130 }]}>
        <Glass interactive style={styles.controlGroup}>
          <ControlBtn icon="navigate" label={t('explore.locateMe')} onPress={locate} tint={colors.info} />
          <View style={styles.sep} />
          <ControlBtn icon="add" label={t('explore.zoomIn')} onPress={() => map.current?.zoomIn()} />
          <View style={styles.sep} />
          <ControlBtn icon="remove" label={t('explore.zoomOut')} onPress={() => map.current?.zoomOut()} />
        </Glass>
      </View>

      {/* Bottom: card carousel */}
      <FlatList
        ref={list}
        style={[styles.carousel, { bottom: insets.bottom + space.md }]}
        data={spots}
        horizontal
        keyExtractor={(s) => s.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: space.xl, gap: space.md, paddingVertical: space.md }}
        onMomentumScrollEnd={(e) => {
          const s = spots[Math.round(e.nativeEvent.contentOffset.x / step)];
          if (s && s.id !== selected) pick(s.id, 'card');
        }}
        renderItem={({ item }) => (
          <MapCard s={item} price={priceOf(item.market, item.price)} width={cardW} onPress={() => router.push({ pathname: '/spot/[id]', params: { id: item.id, browse: '1' } })} />
        )}
      />
    </View>
  );
}

function ControlBtn({ icon, label, onPress, tint }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; tint?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={({ pressed }) => [styles.control, pressed && { opacity: 0.5 }]}>
      <Ionicons name={icon} size={20} color={tint ?? colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // zIndex: on the web, Leaflet's map layers (z-index 400–1000) would otherwise cover these.
  top: { position: 'absolute', left: 0, right: 0, top: 0, zIndex: 1100 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 50, paddingHorizontal: space.lg, borderRadius: radius.pill },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 38, borderRadius: radius.pill },
  controls: { position: 'absolute', right: space.lg, zIndex: 1100 },
  controlGroup: { borderRadius: 24, overflow: 'hidden' },
  control: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.15)', marginHorizontal: 10 },
  carousel: { position: 'absolute', left: 0, right: 0, flexGrow: 0, zIndex: 1100 },
});
