import { View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { PressCard, Row, Small, SpotPhoto, StatusChip } from '@/components/ui';
import { time } from '@/lib/format';
import type { Booking } from '@/lib/queries';
import { colors, space, type } from '@/lib/theme';

/**
 * Compact card for an active booking (Home and Bookings): a small spot thumbnail, the name and
 * status, and when to collect. Replaces the tall photo cards that were mostly empty placeholders.
 */
export default function BookingCard({ b, style }: { b: Booking; style?: object }) {
  const { t } = useTranslation();
  const tz = b.spots.timezone;
  return (
    <PressCard onPress={() => router.push(`/booking/${b.id}`)} style={[{ marginBottom: space.lg }, style]} testID="booking-card">
      <Row style={{ alignItems: 'stretch', gap: 0 }}>
        {/* Stretches to the card's full height, so no strip shows under the photo. */}
        <SpotPhoto seed={b.spot_id} spotType={b.spots.type} rounded={false} style={{ width: 96, height: undefined, minHeight: 104, alignSelf: 'stretch' }} />
        <View style={{ flex: 1, padding: space.md, paddingLeft: space.lg, gap: 4, justifyContent: 'center' }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>
              {b.spots.name}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.faint} style={{ marginTop: 3 }} />
          </Row>
          <Row style={{ gap: 6 }}>
            <Ionicons name="time-outline" size={14} color={colors.muted} />
            <Small numberOfLines={1} style={{ flex: 1 }}>
              {t('home.collectBy')} <Text style={{ fontWeight: '700', color: colors.text }}>{time(b.collect_by, tz)}</Text>
            </Small>
          </Row>
          <Row style={{ gap: space.sm, marginTop: 2 }}>
            <StatusChip status={b.status} flagged={b.flagged} />
            <Small numberOfLines={1}>{t('common.bags', { count: b.bag_count })}</Small>
          </Row>
        </View>
      </Row>
    </PressCard>
  );
}
