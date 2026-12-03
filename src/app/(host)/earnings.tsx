import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Body, Card, Chip, EmptyState, ErrorState, H2, Row, SkeletonList, Small, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { dateTime, money } from '@/lib/format';
import { useHostSpot } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { colors, space } from '@/lib/theme';

export default function Earnings() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const spot = useHostSpot().data?.spot;
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const q = useQuery({
    queryKey: ['host', 'earnings', spot?.id],
    enabled: !!spot && !!session,
    queryFn: async () => {
      const [ledger, bookings] = await Promise.all([
        supabase.from('ledger_entries').select('id, amount, currency, status, available_at, created_at, booking_id').eq('party', 'host').order('created_at', { ascending: false }).limit(50),
        supabase.from('bookings').select('id, traveller_id, bag_count, released_at, status').eq('spot_id', spot!.id).gte('released_at', start.toISOString()),
      ]);
      if (ledger.error) throw ledger.error;
      return { ledger: ledger.data ?? [], bookings: bookings.data ?? [] };
    },
  });
  const month = (q.data?.ledger ?? []).filter((e) => Date.parse(e.created_at) >= start.getTime());
  const currency = month[0]?.currency ?? (spot?.market_code === 'GB' ? 'GBP' : 'INR');
  const earned = month.reduce((a, e) => a + e.amount, 0);
  const bags = (q.data?.bookings ?? []).reduce((a, b) => a + b.bag_count, 0);
  const visitors = new Set((q.data?.bookings ?? []).map((b) => b.traveller_id).filter(Boolean)).size;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
        <Title>{t('earnings.title')}</Title>
        {q.isLoading ? <SkeletonList count={2} /> : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
        <Row style={{ gap: space.md }}>
          {[
            [t('earnings.bags'), String(bags)],
            [t('earnings.earned'), money(earned, currency)],
            [t('earnings.visitors'), String(visitors)],
          ].map(([k, v]) => (
            <Card key={k} style={{ flex: 1, alignItems: 'center' }}>
              <Body style={{ fontSize: 22, fontWeight: '800' }}>{v}</Body>
              <Small>{k}</Small>
            </Card>
          ))}
        </Row>
        <H2>{t('earnings.payouts')}</H2>
        {!q.isLoading && !(q.data?.ledger ?? []).length ? <EmptyState text={t('earnings.empty')} /> : null}
        {(q.data?.ledger ?? []).map((e) => (
          <Card key={e.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Body style={{ fontWeight: '700' }}>{money(e.amount, e.currency)}</Body>
              <Chip label={t(`earnings.${e.status}`)} tone={e.status === 'available' ? 'success' : e.status === 'paid' ? 'info' : 'warning'} />
            </Row>
            <Small>
              {dateTime(e.created_at)}
            </Small>
          </Card>
        ))}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}
