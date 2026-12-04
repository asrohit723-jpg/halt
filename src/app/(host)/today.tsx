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
import { isNewRequest, STORED_STATUSES, untilLine } from '@/lib/hostBooking';
import { useHostBookings, useHostSpot, type Booking } from '@/lib/queries';
import { isPreview } from '@/lib/preview';
import { localDateString } from '@shared/ranking.ts';
import { colors, radius, shadowSm, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

type Tab = 'requests' | 'late' | 'arriving' | 'storing';

/** What an empty tab says, so "Running late" doesn't talk about new requests. */
const EMPTY = {
  requests: { icon: 'calendar-clear-outline', text: 'host.nothing' },
  late: { icon: 'time-outline', text: 'host.emptyLate' },
  arriving: { icon: 'walk-outline', text: 'host.emptyArriving' },
  storing: { icon: 'briefcase-outline', text: 'host.emptyStoring' },
} as const;

/** A guest on the Today list. The whole card opens the booking; the chat bubble and any action buttons keep their own taps. */
function GuestCard({ b, tz, now, children }: { b: Booking; tz?: string; now: number; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const bagsLeft = b.bags.length ? b.bags.filter((g) => !g.released_at).length : b.bag_count;
  const line = untilLine(b, now, t);
  const lineColor = line?.tone === 'danger' ? colors.danger : line?.tone === 'warning' ? colors.warning : colors.muted;
  return (
    <Pressable
      onPress={() => router.push(`/host/booking/${b.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${b.traveller_first_name ?? t('spot.traveller')}. ${t('hostToday.openDetails')}`}
      style={({ pressed }) => [
        {
          borderRadius: radius.lg,
          backgroundColor: pressed ? colors.surface : colors.bg,
          borderWidth: 1,
          borderColor: pressed ? colors.borderStrong : colors.border,
          padding: space.lg,
          marginBottom: space.lg,
          gap: space.md,
        },
        shadowSm,
      ]}>
      <Row style={{ gap: space.md }}>
        <Avatar name={b.traveller_first_name} size={46} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3} numberOfLines={1}>
            {b.traveller_first_name ?? t('spot.traveller')}
          </Text>
          <Small>
            {t('common.bags', { count: bagsLeft })} · {time(b.drop_at, tz)} – {time(b.collect_by, tz)}
          </Small>
        </View>
        <Pressable
          onPress={() => router.push(`/chat/${b.id}`)}
          accessibilityRole="button"
          accessibilityLabel={t('booking.messageGuest')}
          hitSlop={6}
          style={({ pressed }) => ({
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: colors.accentSoft,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.accent} />
        </Pressable>
        <Ionicons name="chevron-forward" size={20} color={colors.faint} />
      </Row>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <StatusChip status={b.status} flagged={b.flagged} />
        {line ? (
          <Row style={{ gap: 4 }}>
            <Ionicons name="time-outline" size={15} color={lineColor} />
            <Text style={{ fontSize: 14, fontWeight: '600', color: lineColor }}>{line.text}</Text>
          </Row>
        ) : null}
      </Row>
      {b.collector_name ? <Small>{t('host.collectorIs', { name: b.collector_name })}</Small> : null}
      {b.handover_until ? <Small>{t('host.stayOpen', { time: time(b.handover_until, tz) })}</Small> : null}
      {children}
    </Pressable>
  );
}

export default function Today() {
  const { t } = useTranslation();
  const spotQ = useHostSpot();
  const spot = spotQ.data?.spot;
  const bookingsQ = useHostBookings(spot?.id);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const tz = spot?.timezone;
  const now = useNow();
  const today = spot ? localDateString(now, spot.timezone) : '';
  // What the host just tapped, shown at once while the server catches up (null = show the saved value).
  const [outside, setOutside] = useState<number | null>(null);
  const [fullOpt, setFullOpt] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  // Saves run one after another so the last tap always wins; a newer tap on the same control skips the older one.
  const chain = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef({ full: 0, held: 0 });
  const unsaved = useRef(0);
  const heldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Switching store starts from a clean slate (own tab, own capacity values).
  const [seenSpot, setSeenSpot] = useState(spot?.id);
  if (spot?.id !== seenSpot) {
    setSeenSpot(spot?.id);
    setOutside(null);
    setFullOpt(null);
    setTab(null);
    setErr(null);
  }

  /** Booking actions (accept, reject, wait reply): a fresh request id per tap, one at a time. */
  async function act(name: string, body: Record<string, unknown>) {
    const k = `${name}:${JSON.stringify(body)}`;
    if (busy) return;
    setBusy(k);
    setErr(null);
    try {
      await callFn(name, body, { requestId: newRequestId() });
      qc.invalidateQueries({
        queryKey: ['host'],
        predicate: (q) => q.queryKey[1] !== 'bookings',
      });
      await bookingsQ.refetch();
    } catch (e: any) {
      if (e?.code === 'in_progress') qc.invalidateQueries({ queryKey: ['host'] });
      else setErr(e.message);
    } finally {
      setBusy(null);
    }
  }

  /** "We're full" and "walk-in bags": the screen already shows the new value, this saves it quietly. */
  function saveCapacity(sid: string, day: string, field: 'full' | 'held', value: boolean | number) {
    const token = ++latest.current[field];
    unsaved.current += 1;
    setSaving(true);
    setErr(null);
    const spotKey = { queryKey: ['host', 'spot'] };
    const settle = () => (token === latest.current[field] ? (field === 'full' ? setFullOpt(null) : setOutside(null)) : undefined);
    chain.current = chain.current
      .then(async () => {
        if (token !== latest.current[field]) return; // a newer tap replaces this one
        const body = field === 'full' ? { spot_id: sid, full: value } : { spot_id: sid, held_outside: value };
        try {
          await callFn('set_capacity_today', body, {
            requestId: newRequestId(),
          });
          const patch = field === 'full' ? { full_today_date: value ? day : null } : { held_outside_halt: value, held_outside_date: day };
          qc.setQueriesData<{ spot: any; urls: any }>(spotKey, (old) => (old?.spot?.id === sid ? { ...old, spot: { ...old.spot, ...patch } } : old));
          settle();
          if (!isPreview()) qc.invalidateQueries(spotKey); // refresh in the background, nothing waits on it
        } catch (e: any) {
          if (token !== latest.current[field]) return; // a newer tap decides what the screen shows
          if (e?.code === 'in_progress') {
            // Still saving on the server: keep what the host sees, check back once it is done.
            await qc.invalidateQueries(spotKey);
            settle();
          } else {
            settle(); // back to the saved value
            setErr(e?.message || t('hostToday.saveFailed'));
          }
        }
      })
      .finally(() => {
        unsaved.current -= 1;
        if (unsaved.current === 0) setSaving(false);
      });
  }

  const all = bookingsQ.data ?? [];
  const requests = all.filter((b) => isNewRequest(b));
  const late = all.filter((b) => b.late_eta && !b.host_wait_reply);
  const arriving = all.filter((b) => ['reserved', 'confirmed'].includes(b.status) && !requests.includes(b) && !late.includes(b));
  const inside = [...all.filter((b) => STORED_STATUSES.includes(b.status))].sort((a, b) => Date.parse(a.collect_by) - Date.parse(b.collect_by));
  const bagsHeld = inside.reduce((a, b) => a + b.bags.filter((g) => !g.released_at).length, 0);
  const live = spot?.status !== 'pending'; // a store under review has no guests or controls yet (a paused one still shows its open guests)
  const full = fullOpt ?? spot?.full_today_date === today;
  const heldOutside = outside ?? (spot?.held_outside_date === today ? spot.held_outside_halt : 0);
  const freeSlots = spot ? Math.max(0, spot.capacity - bagsHeld - heldOutside) : 0;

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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{
          padding: space.xl,
          width: '100%',
          maxWidth: 720,
          alignSelf: 'center',
        }}
        refreshControl={
          <RefreshControl
            refreshing={bookingsQ.isRefetching}
            onRefresh={() => {
              bookingsQ.refetch();
              spotQ.refetch();
            }}
          />
        }>
        <PreviewBanner />
        <Hero style={{ marginBottom: 4 }}>{t('host.welcome')}</Hero>
        <StoreSwitcher />
        {spotQ.isLoading ? <SkeletonList /> : null}
        {spotQ.error ? <ErrorState error={spotQ.error} onRetry={() => spotQ.refetch()} /> : null}
        {!spotQ.isLoading && !spot ? (
          <EmptyState
            icon="storefront-outline"
            title={t('host.onboardTitle')}
            text={t('host.onboardPitch')}
            action={<Button title={t('host.onboardTitle')} onPress={() => router.push('/host/onboarding')} />}
          />
        ) : null}
        {spot?.status === 'pending' ? <Banner tone="warning" text={t('hostStores.pendingBanner')} /> : null}
        {spot?.status === 'suspended' ? <Banner tone="danger" text={t('hostStores.pausedBanner')} /> : null}
        {err ? <Banner tone="danger" text={err} /> : null}

        {spot && live ? (
          <Row
            style={{
              gap: space.sm,
              marginBottom: space.xl,
              alignItems: 'stretch',
            }}>
            {(
              [
                ['briefcase-outline', t('host.held'), bagsHeld, false],
                ['notifications-outline', t('host.requests'), requests.length, requests.length > 0],
                ['grid-outline', t('host.free'), freeSlots, false],
              ] as const
            ).map(([icon, k, v, hot]) => (
              <View
                key={k}
                style={{
                  flex: 1,
                  borderRadius: radius.lg,
                  padding: space.md,
                  gap: 2,
                  backgroundColor: hot ? colors.accent : colors.surface,
                }}>
                <Ionicons name={icon} size={18} color={hot ? '#fff' : colors.muted} />
                <Text
                  style={{
                    fontSize: 26,
                    fontWeight: '800',
                    color: hot ? '#fff' : colors.text,
                    marginTop: 4,
                  }}>
                  {v}
                </Text>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: hot ? 'rgba(255,255,255,0.9)' : colors.muted,
                  }}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {k}
                </Text>
              </View>
            ))}
          </Row>
        ) : null}

        {spot && live ? (
          <View
            style={[
              {
                backgroundColor: colors.bg,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: radius.xl,
                padding: space.xl,
                gap: space.lg,
                marginBottom: space.xl,
              },
              shadowSm,
            ]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={type.h2}>{t('hostToday.spaceTitle')}</Text>
              {saving ? <Small>{t('hostToday.saving')}</Small> : null}
            </Row>

            <View style={{ gap: space.sm }}>
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: '800',
                  color: freeSlots > 0 ? colors.accent : colors.danger,
                }}>
                {freeSlots === 0 ? t('hostToday.slotsNone') : t(freeSlots === 1 ? 'hostToday.slotsFreeOne' : 'hostToday.slotsFree', { free: freeSlots, total: spot.capacity })}
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  height: 10,
                  borderRadius: 5,
                  overflow: 'hidden',
                  backgroundColor: colors.surfaceAlt,
                }}>
                <View
                  style={{
                    flex: Math.min(bagsHeld, spot.capacity),
                    backgroundColor: colors.accent,
                  }}
                />
                <View
                  style={{
                    flex: Math.min(heldOutside, Math.max(0, spot.capacity - bagsHeld)),
                    backgroundColor: colors.faint,
                  }}
                />
                <View style={{ flex: freeSlots }} />
              </View>
              <Row style={{ gap: space.lg, flexWrap: 'wrap' }}>
                {(
                  [
                    [colors.accent, t('hostToday.legendHalt'), bagsHeld],
                    [colors.faint, t('hostToday.legendWalkIn'), heldOutside],
                    [colors.surfaceAlt, t('hostToday.legendFree'), freeSlots],
                  ] as const
                ).map(([c, label, n]) => (
                  <Row key={label} style={{ gap: 6 }}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: c,
                      }}
                    />
                    <Small>
                      {label} {n}
                    </Small>
                  </Row>
                ))}
              </Row>
            </View>

            <View style={{ height: 1, backgroundColor: colors.border }} />
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={type.h3}>{t('host.full')}</Text>
                <Small>{t('host.fullHint')}</Small>
              </View>
              <Toggle
                value={full}
                onValueChange={(v) => {
                  setFullOpt(v); // flips at once
                  saveCapacity(spot.id, today, 'full', v);
                }}
                label={t('host.full')}
              />
            </Row>
            {full ? (
              <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
                <Ionicons name="lock-closed-outline" size={16} color={colors.accent} style={{ marginTop: 2 }} />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 14,
                    lineHeight: 19,
                    color: colors.accent,
                    fontWeight: '500',
                  }}>
                  {t('hostToday.fullToday')}
                </Text>
              </Row>
            ) : null}

            <View style={{ height: 1, backgroundColor: colors.border }} />
            <Stepper
              label={t('hostToday.walkInTitle')}
              sub={t('hostToday.walkInSub')}
              value={heldOutside}
              min={0}
              max={spot.capacity}
              onChange={(v) => {
                setOutside(v);
                if (heldTimer.current) clearTimeout(heldTimer.current);
                const sid = spot.id;
                const day = today;
                heldTimer.current = setTimeout(() => saveCapacity(sid, day, 'held', v), 600); // wait until the taps settle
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
              <GuestCard key={b.id} b={b} tz={tz} now={now}>
                <Row>
                  <Button
                    title={t('host.reject')}
                    variant="secondary"
                    style={{ flex: 1 }}
                    disabled={!!busy}
                    onPress={async () =>
                      (await confirmAsync(t('host.rejectConfirm'))) &&
                      act('host_respond', {
                        booking_id: b.id,
                        action: 'reject',
                      })
                    }
                  />
                  <Button
                    title={t('host.accept')}
                    style={{ flex: 1 }}
                    disabled={!!busy}
                    loading={busy === `host_respond:${JSON.stringify({ booking_id: b.id, action: 'accept' })}`}
                    onPress={() =>
                      act('host_respond', {
                        booking_id: b.id,
                        action: 'accept',
                      })
                    }
                  />
                </Row>
              </GuestCard>
            ))
          : null}

        {current === 'late'
          ? late.map((b) => {
              const until = new Date(Date.parse(b.late_eta!) + 15 * 60_000);
              return (
                <GuestCard key={b.id} b={b} tz={tz} now={now}>
                  <Banner tone="warning" icon="walk-outline" text={t('host.eta', { time: time(b.late_eta, tz) })} />
                  <Button
                    title={t('host.wait', { time: time(until, tz) })}
                    variant="dark"
                    disabled={!!busy}
                    onPress={() =>
                      act('host_wait_reply', {
                        booking_id: b.id,
                        reply: 'wait',
                        until: until.toISOString(),
                      })
                    }
                  />
                  <Button
                    title={t('host.cantWait')}
                    variant="secondary"
                    disabled={!!busy}
                    onPress={() =>
                      act('host_wait_reply', {
                        booking_id: b.id,
                        reply: 'cant_wait',
                      })
                    }
                  />
                </GuestCard>
              );
            })
          : null}

        {current === 'arriving' ? arriving.map((b) => <GuestCard key={b.id} b={b} tz={tz} now={now} />) : null}
        {current === 'storing' ? inside.map((b) => <GuestCard key={b.id} b={b} tz={tz} now={now} />) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
