import { useRef, useState } from 'react';
import { RefreshControl, ScrollView, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Card, EmptyState, ErrorState, H2, Row, SkeletonList, Small, StatusChip, Stepper, Title } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { confirmAsync } from '@/lib/confirm';
import { time } from '@/lib/format';
import { useHostBookings, useHostSpot, type Booking } from '@/lib/queries';
import { localDateString } from '@shared/ranking.ts';
import { colors, space } from '@/lib/theme';

export default function Today() {
  const { t } = useTranslation();
  const spotQ = useHostSpot();
  const spot = spotQ.data?.spot;
  const bookingsQ = useHostBookings(spot?.id);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rids = useRef<Record<string, string>>({});
  const tz = spot?.timezone;
  const today = spot ? localDateString(Date.now(), spot.timezone) : '';
  const [outside, setOutside] = useState<number | null>(null);

  async function act(name: string, body: Record<string, unknown>) {
    const k = `${name}:${JSON.stringify(body)}`;
    setBusy(k);
    setErr(null);
    try {
      await callFn(name, body, { requestId: (rids.current[k] ??= newRequestId()) });
      await Promise.all([bookingsQ.refetch(), spotQ.refetch()]);
      qc.invalidateQueries({ queryKey: ['host'] });
    } catch (e: any) {
      setErr(e.message);
    } finally {
      delete rids.current[k];
      setBusy(null);
    }
  }

  const all = bookingsQ.data ?? [];
  const requests = all.filter((b) => b.status === 'reserved' && b.host_response === 'none');
  const late = all.filter((b) => b.late_eta && !b.host_wait_reply);
  const arriving = all.filter((b) => ['reserved', 'confirmed'].includes(b.status) && !requests.includes(b));
  const inside = all.filter((b) => ['checked_in', 'partially_released', 'overstay'].includes(b.status));
  const bagsHeld = inside.reduce((a, b) => a + b.bags.filter((g) => !g.released_at).length, 0);
  const pickups = [...inside].sort((a, b) => Date.parse(a.collect_by) - Date.parse(b.collect_by));
  const full = spot?.full_today_date === today;
  const heldOutside = outside ?? (spot?.held_outside_date === today ? spot.held_outside_halt : 0);

  const line = (b: Booking) => `${b.traveller_first_name ?? ''} · ${t('common.bags', { count: b.bag_count })} · ${time(b.drop_at, tz)}–${time(b.collect_by, tz)}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={bookingsQ.isRefetching} onRefresh={() => { bookingsQ.refetch(); spotQ.refetch(); }} />}>
        <Title>{spot?.name ?? t('tabs.today')}</Title>
        {spotQ.isLoading ? <SkeletonList /> : null}
        {spotQ.error ? <ErrorState error={spotQ.error} onRetry={() => spotQ.refetch()} /> : null}
        {!spotQ.isLoading && !spot ? (
          <EmptyState text={t('host.onboardTitle')} action={<Button title={t('host.onboardTitle')} onPress={() => router.push('/host/onboarding')} />} />
        ) : null}
        {spot?.status === 'pending' ? <Banner tone="warning" text={t('host.pending')} /> : null}
        {err ? <Banner tone="danger" text={err} /> : null}

        {spot ? (
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: '700' }}>{t('host.full')}</Body>
                <Small>{t('host.fullHint')}</Small>
              </View>
              <Switch value={full} onValueChange={(v) => act('set_capacity_today', { spot_id: spot.id, full: v })} accessibilityLabel={t('host.full')} />
            </Row>
            <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
              <Body style={{ flex: 1 }}>{t('host.outside')}</Body>
              <Stepper
                value={heldOutside}
                min={0}
                max={spot.capacity}
                onChange={(v) => {
                  setOutside(v);
                  act('set_capacity_today', { spot_id: spot.id, held_outside: v });
                }}
              />
            </Row>
          </Card>
        ) : null}

        {bookingsQ.isLoading && spot ? <SkeletonList count={2} /> : null}
        {spot && !bookingsQ.isLoading && !all.length ? <EmptyState text={t('host.nothing')} /> : null}

        {requests.length ? <H2>{t('host.requests')}</H2> : null}
        {requests.map((b) => (
          <Card key={b.id} style={{ borderColor: colors.accent, borderWidth: 2 }}>
            <Body style={{ fontWeight: '700' }}>{line(b)}</Body>
            {b.collector_name ? <Small>{t('host.collectorIs', { name: b.collector_name })}</Small> : null}
            <Row>
              <Button title={t('host.accept')} style={{ flex: 1 }} loading={busy === `host_respond:${JSON.stringify({ booking_id: b.id, action: 'accept' })}`} onPress={() => act('host_respond', { booking_id: b.id, action: 'accept' })} />
              <Button
                title={t('host.reject')}
                variant="danger"
                style={{ flex: 1 }}
                onPress={async () => (await confirmAsync(t('host.rejectConfirm'))) && act('host_respond', { booking_id: b.id, action: 'reject' })}
              />
            </Row>
          </Card>
        ))}

        {late.length ? <H2>{t('host.late')}</H2> : null}
        {late.map((b) => {
          const until = new Date(Date.parse(b.late_eta!) + 15 * 60_000);
          return (
            <Card key={b.id}>
              <Body style={{ fontWeight: '700' }}>
                {b.traveller_first_name} · {t('host.eta', { time: time(b.late_eta, tz) })}
              </Body>
              <Button title={t('host.wait', { time: time(until, tz) })} onPress={() => act('host_wait_reply', { booking_id: b.id, reply: 'wait', until: until.toISOString() })} />
              <Button title={t('host.cantWait')} variant="secondary" onPress={() => act('host_wait_reply', { booking_id: b.id, reply: 'cant_wait' })} />
            </Card>
          );
        })}

        {arriving.length ? <H2>{t('host.arrivals')}</H2> : null}
        {arriving.map((b) => (
          <Card key={b.id}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <Body style={{ fontWeight: '600', flex: 1 }}>{line(b)}</Body>
              <StatusChip status={b.status} />
            </Row>
          </Card>
        ))}

        {inside.length ? (
          <H2>
            {t('host.held')}: {bagsHeld}
          </H2>
        ) : null}
        {pickups.length ? <Small>{t('host.pickups')}</Small> : null}
        {pickups.map((b) => (
          <Card key={b.id}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <Body style={{ fontWeight: '600', flex: 1 }}>
                {b.traveller_first_name} · {b.bags.filter((g) => !g.released_at).length} 🧳 · {time(b.collect_by, tz)}
              </Body>
              <StatusChip status={b.status} flagged={b.flagged} />
            </Row>
            {b.collector_name ? <Small>{t('host.collectorIs', { name: b.collector_name })}</Small> : null}
            {b.handover_until ? <Small>{t('host.stayOpen', { time: time(b.handover_until, tz) })}</Small> : null}
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
