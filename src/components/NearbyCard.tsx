import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';

import { time } from '@/lib/format';
import type { NearbySpot } from '@/lib/nearby';
import { colors, radius, space, TYPE_TINT, type } from '@/lib/theme';

/** A spot in Home's "near you" list: type tile, name and rating, distance, open now, price. */
export default function NearbyCard({ s, price, onPress }: { s: NearbySpot; price: string | null; onPress: () => void }) {
  const { t } = useTranslation();
  const tint = TYPE_TINT[s.type] ?? TYPE_TINT.other;
  const status = s.open
    ? s.is24h || s.closesAt == null
      ? t('explore.open24')
      : t('explore.openUntil', { time: time(s.closesAt, s.timezone) })
    : s.opensAt
      ? t('explore.opensAt', { time: time(s.opensAt, s.timezone) })
      : t('explore.closedToday');
  const where = [t(`spotType.${s.type}`), s.km != null ? t('explore.km', { km: s.km < 10 ? s.km.toFixed(1) : Math.round(s.km) }) : null, s.landmark]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${s.name}, ${status}`} style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.985 }], opacity: 0.85 }]}>
      <View style={[styles.thumb, { backgroundColor: tint.bg }]}>
        <Ionicons name={tint.icon as keyof typeof Ionicons.glyphMap} size={34} color="rgba(34,34,34,0.38)" />
        {s.featured ? (
          <View style={styles.badge}>
            <Ionicons name="ribbon" size={11} color={colors.accent} />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={[type.h3, { flex: 1, fontSize: 17 }]} numberOfLines={1}>
            {s.name}
          </Text>
          {s.reviews ? (
            <Text style={styles.rating}>
              ★ {s.rating.toFixed(1)} <Text style={{ color: colors.muted, fontWeight: '400' }}>({s.reviews})</Text>
            </Text>
          ) : null}
        </View>
        <Text style={[type.small, { fontSize: 13 }]} numberOfLines={1}>
          {where}
        </Text>
        <Text style={{ fontSize: 13, fontWeight: '600', color: s.open ? colors.success : colors.danger }} numberOfLines={1}>
          {status}
        </Text>
        {price ? (
          <Text style={{ fontSize: 14, color: colors.text, marginTop: 2 }} numberOfLines={1}>
            <Text style={{ fontWeight: '700' }}>{price}</Text> <Text style={{ color: colors.muted }}>{t('explore.perBag')}</Text>
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, alignItems: 'center' },
  thumb: { width: 92, height: 92, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rating: { fontSize: 14, fontWeight: '700', color: colors.text },
});
