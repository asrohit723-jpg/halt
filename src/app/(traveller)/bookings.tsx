import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import PreviewBanner from '@/components/PreviewBanner';
import { Button, EmptyState, ErrorState, Hero, Row, SkeletonList, Small, SpotPhoto, StatusChip } from '@/components/ui';
import { dateTime, money } from '@/lib/format';
import { useMyBookings, type Booking } from '@/lib/queries';
import { colors, radius, shadow, space, type } from '@/lib/theme';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed'];

function Upcoming({ b }: { b: Booking }) {
  const { t } = useTranslation();
  return (
    <Pressable onPress={() => router.push(`/booking/${b.id}`)} accessibilityRole="button" style={[{ borderRadius: radius.lg, backgroundColor: colors.bg, marginBottom: space.xl, overflow: 'hidden' }, shadow]}>
      <SpotPhoto spotType={b.spots.type} height={160} rounded={false} />
      <View style={{ padding: space.lg, gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>
            {b.spots.name}
          </Text>
          <StatusChip status={b.status} flagged={b.flagged} />
        </Row>
        <Small>
          {dateTime(b.drop_at, b.spots.timezone)} → {dateTime(b.collect_by, b.spots.timezone)}
        </Small>
        <Small>{t('common.bags', { count: b.bag_count })}</Small>
      </View>
    </Pressable>
  );
}

function Past({ b }: { b: Booking }) {
  const { t } = useTranslation();
  return (
    <Pressable onPress={() => router.push(`/booking/${b.id}`)} accessibilityRole="button" style={{ flexDirection: 'row', gap: space.lg, alignItems: 'center', marginBottom: space.lg }}>
      <SpotPhoto spotType={b.spots.type} height={64} style={{ width: 64 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h3} numberOfLines={1}>
          {b.spots.name}
        </Text>
        <Small>
          {dateTime(b.drop_at, b.spots.timezone)}
          {b.final_amount != null ? ` · ${money(b.final_amount, b.currency)}` : ''}
        </Small>
        <Small>{t(`status.${b.status}`)}</Small>
      </View>
    </Pressable>
  );
}

export default function Bookings() {
  const { t } = useTranslation();
  const q = useMyBookings();
  const all = q.data ?? [];
  const active = all.filter((b) => ACTIVE.includes(b.status));
  const past = all.filter((b) => !ACTIVE.includes(b.status));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
        <PreviewBanner />
        <Hero>{t('tabs.bookings')}</Hero>
        {q.isLoading ? <SkeletonList count={2} height={200} /> : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
        {!q.isLoading && !all.length ? (
          <EmptyState
            icon="briefcase-outline"
            title={t('bookings.emptyTitle')}
            text={t('bookings.empty')}
            action={<Button title={t('bookings.startSearching')} variant="secondary" onPress={() => router.push('/(traveller)/home')} />}
          />
        ) : null}
        {active.length ? <Text style={[type.h2, { marginVertical: space.lg }]}>{t('bookings.active')}</Text> : null}
        {active.map((b) => (
          <Upcoming key={b.id} b={b} />
        ))}
        {past.length ? <Text style={[type.h2, { marginVertical: space.lg }]}>{t('bookings.past')}</Text> : null}
        {past.map((b) => (
          <Past key={b.id} b={b} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
