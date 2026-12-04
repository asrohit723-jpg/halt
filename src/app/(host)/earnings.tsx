import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import PreviewBanner from '@/components/PreviewBanner';
import { Chip, EmptyState, ErrorState, H2, Hero, ListGroup, ListRow, Row, SkeletonList, Small } from '@/components/ui';
import { isPreview, PREVIEW_LEDGER } from '@/lib/preview';
import { useAuth } from '@/lib/auth';
import { dateTime, money } from '@/lib/format';
import { useHostSpots } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { colors, radius, space, type } from '@/lib/theme';

export default function Earnings() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const spots = useHostSpots().data ?? [];
  const spotIds = spots.map((s) => s.id);
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  // Earnings are the host's, across all stores; each ledger entry is tied to a store through its booking.
  const q = useQuery({
    queryKey: ['host', 'earnings', session?.user.id, spotIds.join(',')],
    enabled: spotIds.length > 0 && !!session,
    queryFn: async () => {
      if (isPreview()) {
        const spotOf: Record<string, string> = { x1: 's-marina', x2: 's-marina', x3: 's-seaview', x4: 's-marina' };
        const rows = [
          { id: 'x', traveller_id: 'a', bag_count: 2, spot_id: 's-marina' },
          { id: 'y', traveller_id: 'b', bag_count: 3, spot_id: 's-marina' },
          { id: 'z', traveller_id: 'c', bag_count: 1, spot_id: 's-seaview' },
        ];
        return { ledger: PREVIEW_LEDGER, bookings: rows, spotOf };
      }
      const [ledger, bookings] = await Promise.all([
        supabase.from('ledger_entries').select('id, amount, currency, status, available_at, created_at, booking_id').eq('party', 'host').order('created_at', { ascending: false }).limit(50),
        supabase.from('bookings').select('id, traveller_id, bag_count, spot_id').in('spot_id', spotIds).gte('released_at', start.toISOString()),
      ]);
      if (ledger.error) throw ledger.error;
      const ids = (ledger.data ?? []).map((e) => e.booking_id).filter(Boolean) as string[];
      const links = ids.length ? await supabase.from('bookings').select('id, spot_id').in('id', ids) : { data: [] as { id: string; spot_id: string }[] };
      const spotOf: Record<string, string> = {};
      for (const r of links.data ?? []) spotOf[r.id] = r.spot_id;
      return { ledger: ledger.data ?? [], bookings: bookings.data ?? [], spotOf };
    },
  });
  const month = (q.data?.ledger ?? []).filter((e) => Date.parse(e.created_at) >= start.getTime());
  const monthBookings = q.data?.bookings ?? [];
  const fallbackCurrency = spots[0]?.market_code === 'GB' ? 'GBP' : 'INR';
  // One total per currency (stores in different countries are not added together).
  const totals = new Map<string, number>();
  for (const e of month) totals.set(e.currency, (totals.get(e.currency) ?? 0) + e.amount);
  if (!totals.size) totals.set(fallbackCurrency, 0);
  const bags = monthBookings.reduce((a, b) => a + b.bag_count, 0);
  const visitors = new Set(monthBookings.map((b) => b.traveller_id).filter(Boolean)).size;
  const perStore = spots.map((s) => {
    const mine = month.filter((e) => e.booking_id && q.data?.spotOf[e.booking_id] === s.id);
    const currency = mine[0]?.currency ?? (s.market_code === 'GB' ? 'GBP' : 'INR');
    return { spot: s, currency, earned: mine.reduce((a, e) => a + e.amount, 0), bags: monthBookings.filter((b) => b.spot_id === s.id).reduce((a, b) => a + b.bag_count, 0) };
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
        <PreviewBanner />
        <Hero>{t('tabs.earnings')}</Hero>
        {spots.length > 1 ? <Small style={{ marginBottom: space.lg }}>{t('hostStores.allStores', { count: spots.length })}</Small> : null}
        {q.isLoading ? <SkeletonList count={2} /> : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
        <View style={{ backgroundColor: colors.ink, borderRadius: radius.lg, padding: space.xl, gap: 2 }}>
          <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14, fontWeight: '600' }}>{t('earnings.title')}</Text>
          {[...totals].map(([cur, amount]) => (
            <Text key={cur} style={{ color: '#fff', fontSize: 38, fontWeight: '800', letterSpacing: -0.6 }}>{money(amount, cur)}</Text>
          ))}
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
        {spots.length > 1 ? (
          <ListGroup title={t('hostStores.byStore')}>
            {perStore.map((r) => (
              <ListRow
                key={r.spot.id}
                icon="storefront-outline"
                title={r.spot.name}
                subtitle={`${t('hostStores.bagsThisMonth', { count: r.bags })}`}
                right={<Text style={[type.body, { fontWeight: '700' }]}>{money(r.earned, r.currency)}</Text>}
              />
            ))}
          </ListGroup>
        ) : null}
        <H2>{t('earnings.payouts')}</H2>
        {!q.isLoading && !(q.data?.ledger ?? []).length ? <EmptyState text={t('earnings.empty')} /> : null}
        {(q.data?.ledger ?? []).map((e) => (
          <ListRow
            key={e.id}
            icon="cash-outline"
            title={money(e.amount, e.currency)}
            subtitle={[dateTime(e.created_at), spots.length > 1 ? spots.find((x) => x.id === (e.booking_id && q.data?.spotOf[e.booking_id]))?.name : null].filter(Boolean).join(' · ')}
            right={<Chip label={t(`earnings.${e.status}`)} tone={e.status === 'available' ? 'success' : e.status === 'paid' ? 'info' : 'warning'} />}
          />
        ))}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}
