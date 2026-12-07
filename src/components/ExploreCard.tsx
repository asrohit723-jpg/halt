// Spot cards for browsing: a big photo card for the Explore list (Airbnb style) and a compact card
// for the map's carousel. Both show rating, an estimated walk/drive time, whether it's open now and the
// price per bag. With Home's filters set, a store that can't take the bags is greyed out with the reason.
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { money, time } from '@/lib/format';
import type { NearbySpot } from '@/lib/nearby';
import { useMarkets } from '@/lib/queries';
import { stockPhoto } from '@/lib/stockPhotos';
import { colors, radius, shadow, space, TYPE_TINT } from '@/lib/theme';

export function spotStatus(s: NearbySpot, t: TFunction) {
  const why = fitReason(s, t);
  if (why) return why;
  if (s.open) return s.is24h || s.closesAt == null ? t('explore.open24') : t('explore.openUntil', { time: time(s.closesAt, s.timezone) });
  return s.opensAt ? t('explore.opensAt', { time: time(s.opensAt, s.timezone) }) : t('explore.closedToday');
}

/** Why a store doesn't fit the traveller's bags and pick-up time ("Closes 8 PM", "Full until 9 PM"), or null. */
export function fitReason(s: NearbySpot, t: TFunction): string | null {
  if (s.fits !== false) return null;
  const at = s.reasonAt ? time(s.reasonAt, s.timezone) : null;
  if (s.reason === 'closes_before_pickup') return at ? t('explore.closesAt', { time: at }) : t('explore.closesEarly');
  if (s.reason === 'full') return at ? t('explore.fullUntil', { time: at }) : t('explore.fullToday');
  return s.opensAt ? t('explore.opensAt', { time: time(s.opensAt, s.timezone) }) : t('explore.closedNow');
}

/** "about 12 min walk" / "about 10 min drive": an estimate, never a straight-line distance shown as exact. */
export const travelLabel = (s: NearbySpot, t: TFunction) =>
  s.travel ? t(s.travel.mode === 'walk' ? 'explore.walkMin' : 'explore.driveMin', { min: s.travel.minutes }) : null;

/** "₹49 for 2 h" for a market, from its first-block price. */
export function usePriceLabel() {
  const { t } = useTranslation();
  const markets = useMarkets();
  // The host's own price when they set one, else the city standard.
  return (code: string, own?: number | null) => {
    const m = (markets.data ?? []).find((x) => x.code === code);
    return m ? t('explore.from', { price: money(own ?? m.first_block_price, m.currency), hours: m.first_block_hours ?? 2 }) : null;
  };
}

const where = (s: NearbySpot, t: TFunction) =>
  [t(`spotType.${s.type}`), travelLabel(s, t), s.landmark].filter(Boolean).join(' · ');

const favourite = (s: NearbySpot) => s.rating >= 4.6 && s.reviews >= 15;

/** Explore list card: photo with badges, then name, rating, place and price. */
export default function ExploreCard({ s, price, onPress }: { s: NearbySpot; price: string | null; onPress: () => void }) {
  const { t } = useTranslation();
  const tint = TYPE_TINT[s.type] ?? TYPE_TINT.other;
  const ok = s.open && s.fits !== false;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${s.name}, ${spotStatus(s, t)}`}
      style={({ pressed }) => [styles.card, s.fits === false && styles.noFit, pressed && { transform: [{ scale: 0.985 }] }]}>
      <View style={[styles.photo, { backgroundColor: tint.bg }]}>
        <Image source={{ uri: stockPhoto(s.id, s.type) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} cachePolicy="memory-disk" />
        {s.featured || favourite(s) ? (
          <View style={styles.badge}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>{favourite(s) ? t('explore.guestFav') : t('explore.featured')}</Text>
          </View>
        ) : null}
        <View style={styles.status}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: ok ? '#34C759' : '#FF6B6B' }} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#fff' }} numberOfLines={1}>
            {ok ? t('explore.openNow') : spotStatus(s, t)}
          </Text>
        </View>
      </View>
      <View style={{ paddingTop: space.md, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: colors.text }} numberOfLines={1}>
            {s.name}
          </Text>
          {s.reviews ? (
            <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>
              ★ {s.rating.toFixed(1)} <Text style={{ color: colors.muted, fontWeight: '400' }}>({s.reviews})</Text>
            </Text>
          ) : null}
        </View>
        <Text style={{ fontSize: 15, color: colors.muted }} numberOfLines={1}>
          {where(s, t)}
        </Text>
        <Text style={{ fontSize: 14, color: ok ? colors.success : s.fits === false ? colors.danger : colors.muted, fontWeight: '600' }} numberOfLines={1}>
          {spotStatus(s, t)}
        </Text>
        {price ? (
          <Text style={{ fontSize: 16, color: colors.text, marginTop: 4 }}>
            <Text style={{ fontWeight: '700', textDecorationLine: 'underline' }}>{price}</Text> · {t('explore.perBag')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Map carousel card: small photo on the left, the essentials on the right. */
export function MapCard({ s, price, onPress, width }: { s: NearbySpot; price: string | null; onPress: () => void; width: number }) {
  const { t } = useTranslation();
  const tint = TYPE_TINT[s.type] ?? TYPE_TINT.other;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.mapCard, shadow, { width }, s.fits === false && styles.noFit]}>
      <View style={[styles.mapPhoto, { backgroundColor: tint.bg }]}>
        <Image source={{ uri: stockPhoto(s.id, s.type) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} cachePolicy="memory-disk" />
      </View>
      <View style={{ flex: 1, paddingVertical: space.md, paddingRight: space.md, gap: 2, justifyContent: 'center' }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={1}>
          {s.name}
        </Text>
        {s.reviews ? (
          <Text style={{ fontSize: 13, color: colors.text }}>
            ★ {s.rating.toFixed(1)} <Text style={{ color: colors.muted }}>({s.reviews})</Text>
          </Text>
        ) : null}
        <Text style={{ fontSize: 13, color: s.open && s.fits !== false ? colors.success : s.fits === false ? colors.danger : colors.muted, fontWeight: '600' }} numberOfLines={1}>
          {[spotStatus(s, t), travelLabel(s, t)].filter(Boolean).join(' · ')}
        </Text>
        {price ? (
          <Text style={{ fontSize: 14, color: colors.text, marginTop: 2 }} numberOfLines={1}>
            <Text style={{ fontWeight: '700' }}>{price}</Text> · {t('explore.perBag')}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} style={{ alignSelf: 'center', marginRight: space.sm }} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: space.xl },
  // Doesn't fit the traveller's bags or pick-up time: still tappable, but clearly second choice.
  noFit: { opacity: 0.5 },
  photo: { height: 210, borderRadius: 22, overflow: 'hidden' },
  badge: { position: 'absolute', top: 12, left: 12, backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  status: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '80%',
  },
  // No overflow clipping on the card itself: iOS would drop its shadow. The photo rounds its own corners.
  mapCard: { flexDirection: 'row', gap: space.md, backgroundColor: colors.bg, borderRadius: 20, height: 120 },
  mapPhoto: { width: 112, height: '100%', overflow: 'hidden', borderTopLeftRadius: 20, borderBottomLeftRadius: 20 },
});
