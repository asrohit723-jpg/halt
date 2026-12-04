import { useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import PreviewBanner from '@/components/PreviewBanner';
import StoreSwitcher from '@/components/StoreSwitcher';
import { Toggle, Avatar, Banner, Button, EmptyState, ErrorState, Hero, PillTabs, Row, SkeletonList, Small, StatusChip, Stepper } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { confirmAsync } from '@/lib/confirm';
import { time } from '@/lib/format';
import { useHostBookings, useHostSpot, type Booking } from '@/lib/queries';
import { localDateString } from '@shared/ranking.ts';
import { colors, radius, shadow, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

type Tab = 'requests' | 'late' | 'arriving' | 'storing';

/** What an empty tab says, so "Running late" doesn't talk about new requests. */
const EMPTY = {
  requests: { icon: 'calendar-clear-outline', text: 'host.nothing' },
  late: { icon: 'time-outline', text: 'host.emptyLate' },
  arriving: { icon: 'walk-outline', text: 'host.emptyArriving' },
  storing: { icon: 'briefcase-outline', text: 'host.emptyStoring' },
} as const;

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
  const now = useNow();
  const today = spot ? localDateString(now, spot.timezone) : '';
  const [outside, setOutside] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  // Switching store starts from a clean slate (own tab, own "held outside" value).
  const [seenSpot, setSeenSpot] = useState(spot?.id);
  if (spot?.id !== seenSpot) {
    setSeenSpot(spot?.id);
    setOutside(null);
    setTab(null);
    setErr(null);
  }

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
  const arriving = all.filter((b) => ['reserved', 'confirmed'].includes(b.status) && !requests.includes(b) && !late.includes(b));
  const inside = [...all.filter((b) => ['checked_in', 'partially_released', 'overstay'].includes(b.status))].sort((a, b) => Date.parse(a.collect_by) - Date.parse(b.collect_by));
  const bagsHeld = inside.reduce((a, b) => a + b.bags.filter((g) => !g.released_at).length, 0);
  const live = spot?.status !== 'pending'; // a store under review has no guests or controls yet (a paused one still shows its open guests)
  const full = spot?.full_today_date === today;
  const heldOutside = outside ?? (spot?.held_outside_date === today ? spot.held_outside_halt : 0);

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'requests', label: t('host.requests'), count: requests.length },
    { key: 'late', label: t('host.late'), count: late.length },
    { key: 'arriving', label: t('host.arrivals'), count: arriving.length },
    { key: 'storing', label: t('host.storing'), count: inside.length },
  ];
  // Open on the first tab that needs attention, once bookings have loaded.
  if (!tab && !bookingsQ.isLoading) setTab((tabs.find((x) => x.count > 0)?.key ?? 'requests') as Tab);
  const current = tab ?? 'requests';
  const list = { requests, late, arriving, storing: inside }[current];

  function GuestCard({ b, children }: { b: Booking; children?: React.ReactNode }) {
    const bagsLeft = b.bags.length ? b.bags.filter((g) => !g.released_at).length : b.bag_count;
    return (
      <View style={[{ borderRadius: radius.lg, backgroundColor: colors.bg, padding: space.xl, marginBottom: space.lg, gap: space.md }, shadow]}>
        <Row style={{ gap: space.md }}>
          <Avatar name={b.traveller_first_name} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>{b.traveller_first_name ?? t('spot.traveller')}</Text>
            <Small>
              {t('common.bags', { count: bagsLeft })} · {time(b.drop_at, tz)} – {time(b.collect_by, tz)}
            </Small>
          </View>
          <StatusChip status={b.status} flagged={b.flagged} />
          <Pressable
            onPress={() => router.push(`/chat/${b.id}`)}
            accessibilityRole="button"
            accessibilityLabel={t('booking.messageGuest')}
            hitSlop={6}
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.text} />
          </Pressable>
        </Row>
        {b.collector_name ? <Small>{t('host.collectorIs', { name: b.collector_name })}</Small> : null}
        {b.handover_until ? <Small>{t('host.stayOpen', { time: time(b.handover_until, tz) })}</Small> : null}
        {children}
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={bookingsQ.isRefetching} onRefresh={() => { bookingsQ.refetch(); spotQ.refetch(); }} />}>
        <PreviewBanner />
        <Hero style={{ marginBottom: 4 }}>{t('host.welcome')}</Hero>
        <StoreSwitcher />
        {spotQ.isLoading ? <SkeletonList /> : null}
        {spotQ.error ? <ErrorState error={spotQ.error} onRetry={() => spotQ.refetch()} /> : null}
        {!spotQ.isLoading && !spot ? (
          <EmptyState icon="storefront-outline" title={t('host.onboardTitle')} text={t('host.onboardPitch')} action={<Button title={t('host.onboardTitle')} onPress={() => router.push('/host/onboarding')} />} />
        ) : null}
        {spot?.status === 'pending' ? <Banner tone="warning" text={t('hostStores.pendingBanner')} /> : null}
        {spot?.status === 'suspended' ? <Banner tone="danger" text={t('hostStores.pausedBanner')} /> : null}
        {err ? <Banner tone="danger" text={err} /> : null}

        {spot && live ? (
          <Row style={{ gap: space.sm, marginBottom: space.xl, alignItems: 'stretch' }}>
            {(
              [
                ['briefcase-outline', t('host.held'), bagsHeld, false],
                ['notifications-outline', t('host.requests'), requests.length, requests.length > 0],
                ['grid-outline', t('host.free'), Math.max(0, spot.capacity - bagsHeld - heldOutside), false],
              ] as const
            ).map(([icon, k, v, hot]) => (
              <View
                key={k}
                style={{
                  flex: 1,
                  borderRadius: radius.md,
                  padding: space.md,
                  gap: 2,
                  backgroundColor: hot ? colors.accent : colors.surface,
                }}>
                <Ionicons name={icon} size={18} color={hot ? '#fff' : colors.muted} />
                <Text style={{ fontSize: 26, fontWeight: '800', color: hot ? '#fff' : colors.text, marginTop: 4 }}>{v}</Text>
                <Text style={{ fontSize: 13, fontWeight: '600', color: hot ? 'rgba(255,255,255,0.9)' : colors.muted }} numberOfLines={1} adjustsFontSizeToFit>
                  {k}
                </Text>
              </View>
            ))}
          </Row>
        ) : null}

        {spot && live ? (
          <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.xl, gap: space.lg, marginBottom: space.xl }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={type.h3}>{t('host.full')}</Text>
                <Small>{t('host.fullHint')}</Small>
              </View>
              <Toggle
                value={full}
                onValueChange={(v) => act('set_capacity_today', { spot_id: spot.id, full: v })}
                label={t('host.full')}
              />
            </Row>
            <View style={{ height: 1, backgroundColor: colors.border }} />
            <Stepper
              label={t('host.outside')}
              sub={t('host.outsideSub')}
              value={heldOutside}
              min={0}
              max={spot.capacity}
              onChange={(v) => {
                setOutside(v);
                act('set_capacity_today', { spot_id: spot.id, held_outside: v });
              }}
            />
          </View>
        ) : null}

        {spot && live ? (
          <>
            <Text style={[type.h2, { marginBottom: space.sm }]}>{t('host.reservations')}</Text>
            <PillTabs items={tabs} value={current} onChange={setTab} />
            <View style={{ height: space.lg }} />
            {bookingsQ.isLoading ? <SkeletonList count={2} height={120} /> : null}
            {!bookingsQ.isLoading && !list.length ? <EmptyState icon={EMPTY[current].icon} text={t(EMPTY[current].text)} /> : null}
          </>
        ) : null}

        {current === 'requests'
          ? requests.map((b) => (
              <GuestCard key={b.id} b={b}>
                <Row>
                  <Button
                    title={t('host.reject')}
                    variant="secondary"
                    style={{ flex: 1 }}
                    onPress={async () => (await confirmAsync(t('host.rejectConfirm'))) && act('host_respond', { booking_id: b.id, action: 'reject' })}
                  />
                  <Button
                    title={t('host.accept')}
                    style={{ flex: 1 }}
                    loading={busy === `host_respond:${JSON.stringify({ booking_id: b.id, action: 'accept' })}`}
                    onPress={() => act('host_respond', { booking_id: b.id, action: 'accept' })}
                  />
                </Row>
              </GuestCard>
            ))
          : null}

        {current === 'late'
          ? late.map((b) => {
              const until = new Date(Date.parse(b.late_eta!) + 15 * 60_000);
              return (
                <GuestCard key={b.id} b={b}>
                  <Banner tone="warning" icon="walk-outline" text={t('host.eta', { time: time(b.late_eta, tz) })} />
                  <Button title={t('host.wait', { time: time(until, tz) })} variant="dark" onPress={() => act('host_wait_reply', { booking_id: b.id, reply: 'wait', until: until.toISOString() })} />
                  <Button title={t('host.cantWait')} variant="secondary" onPress={() => act('host_wait_reply', { booking_id: b.id, reply: 'cant_wait' })} />
                </GuestCard>
              );
            })
          : null}

        {current === 'arriving' ? arriving.map((b) => <GuestCard key={b.id} b={b} />) : null}
        {current === 'storing' ? inside.map((b) => <GuestCard key={b.id} b={b} />) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
