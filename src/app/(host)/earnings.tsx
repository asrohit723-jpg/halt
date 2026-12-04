import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import PreviewBanner from '@/components/PreviewBanner';
import { Chip, EmptyState, ErrorState, H2, Hero, ListRow, Row, SkeletonList } from '@/components/ui';
import { isPreview, PREVIEW_LEDGER } from '@/lib/preview';
import { useAuth } from '@/lib/auth';
import { dateTime, money } from '@/lib/format';
import { useHostSpot } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { colors, radius, space } from '@/lib/theme';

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
      if (isPreview()) return { ledger: PREVIEW_LEDGER, bookings: [{ id: 'x', traveller_id: 'a', bag_count: 2, released_at: '', status: 'released' }, { id: 'y', traveller_id: 'b', bag_count: 3, released_at: '', status: 'released' }, { id: 'z', traveller_id: 'c', bag_count: 1, released_at: '', status: 'released' }] };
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
        contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
        <PreviewBanner />
        <Hero>{t('tabs.earnings')}</Hero>
        {q.isLoading ? <SkeletonList count={2} /> : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
        <View style={{ backgroundColor: colors.ink, borderRadius: radius.lg, padding: space.xl, gap: 2 }}>
          <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14, fontWeight: '600' }}>{t('earnings.title')}</Text>
          <Text style={{ color: '#fff', fontSize: 38, fontWeight: '800', letterSpacing: -0.6 }}>{money(earned, currency)}</Text>
          <Row style={{ gap: space.xl, marginTop: space.md }}>
            {[
              [t('earnings.bags'), String(bags)],
              [t('earnings.visitors'), String(visitors)],
            ].map(([k, v]) => (
              <View key={k}>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{v}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13 }}>{k}</Text>
              </View>
            ))}
          </Row>
        </View>
        <H2>{t('earnings.payouts')}</H2>
        {!q.isLoading && !(q.data?.ledger ?? []).length ? <EmptyState text={t('earnings.empty')} /> : null}
        {(q.data?.ledger ?? []).map((e) => (
          <ListRow
            key={e.id}
            icon="cash-outline"
            title={money(e.amount, e.currency)}
            subtitle={dateTime(e.created_at)}
            right={<Chip label={t(`earnings.${e.status}`)} tone={e.status === 'available' ? 'success' : e.status === 'paid' ? 'info' : 'warning'} />}
          />
        ))}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}
