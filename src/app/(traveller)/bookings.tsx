import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Body, Card, EmptyState, ErrorState, H2, Row, SkeletonList, Small, StatusChip, Title } from '@/components/ui';
import { dateTime, money } from '@/lib/format';
import { useMyBookings, type Booking } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed'];

function Item({ b }: { b: Booking }) {
  const { t } = useTranslation();
  return (
    <Pressable onPress={() => router.push(`/booking/${b.id}`)} accessibilityRole="button">
      <Card>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Body style={{ fontWeight: '700', fontSize: 18 }}>{b.spots.name}</Body>
          <StatusChip status={b.status} flagged={b.flagged} />
        </Row>
        <Small>
          {dateTime(b.drop_at, b.spots.timezone)} · {t('common.bags', { count: b.bag_count })}
          {b.final_amount != null ? ` · ${money(b.final_amount, b.currency)}` : ''}
        </Small>
      </Card>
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
        contentContainerStyle={{ padding: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
        <Title>{t('tabs.bookings')}</Title>
        {q.isLoading ? <SkeletonList /> : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
        {!q.isLoading && !all.length ? <EmptyState text={t('bookings.empty')} /> : null}
        {active.length ? <H2>{t('bookings.active')}</H2> : null}
        {active.map((b) => (
          <Item key={b.id} b={b} />
        ))}
        {past.length ? <H2>{t('bookings.past')}</H2> : null}
        {past.map((b) => (
          <Item key={b.id} b={b} />
        ))}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}
