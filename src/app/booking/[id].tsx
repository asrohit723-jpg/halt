import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking as RNLinking, View } from 'react-native';
import * as Location from 'expo-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import QRCode from 'react-native-qrcode-svg';
import { useTranslation } from 'react-i18next';

import Timeline from '@/components/Timeline';
import TimePicker from '@/components/TimePicker';
import { Banner, Body, Button, Card, ErrorState, Field, H2, KV, ProgressLine, Row, Screen, SkeletonList, Small, StatusChip, Title } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { confirmAsync } from '@/lib/confirm';
import { cityOfTz, dateTime, money, time } from '@/lib/format';
import { schedulePickupReminders } from '@/lib/notifications';
import { useOfflineQr } from '@/lib/offline';
import { useBooking, useBookingExtras, useMarkets } from '@/lib/queries';
import { getPickupCode, savePickupCode } from '@/lib/secure';
import { DEMO_MODE } from '@/lib/supabase';
import { colors, space } from '@/lib/theme';
import { fallbackTravelMin } from '@shared/geo.ts';
import { priceForBag, taxPortion } from '@shared/pricing.ts';

const BEFORE = ['reserved', 'confirmed'];
const STORED = ['checked_in', 'partially_released', 'overstay'];
const DONE = ['released', 'payment_failed'];

export default function BookingScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useBooking(id);
  const b = q.data;
  const extras = useBookingExtras(id, !!b);
  const markets = useMarkets();
  const market = markets.data?.find((m) => m.code === b?.market_code);
  const qr = useOfflineQr(id, !!b && [...BEFORE, ...STORED].includes(b.status));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [note, setNote] = useState<string | null>(null);
  const [extendOpen, setExtendOpen] = useState(false);
  const [collector, setCollector] = useState('');
  const [now, setNow] = useState(Date.now());
  const rid = useRef<Record<string, string>>({});
  const reqId = (k: string) => (rid.current[k] ??= newRequestId());
  const tz = b?.spots.timezone;

  // Poll once more on return from Checkout in case the webhook is slow.
  useEffect(() => {
    if (from !== 'checkout' || !b || b.status !== 'pending_payment') return;
    const h = setInterval(() => q.refetch(), 3000);
    const stop = setTimeout(() => clearInterval(h), 60_000);
    return () => {
      clearInterval(h);
      clearTimeout(stop);
    };
  }, [from, b?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Running price ticks every 30 s.
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(h);
  }, []);

  // After check-in: fetch the pickup code once and keep it in secure storage; schedule reminders.
  useEffect(() => {
    if (!b || !STORED.includes(b.status)) return;
    (async () => {
      const existing = await getPickupCode(b.id);
      if (!existing) {
        try {
          const r = await callFn<{ code: string }>('issue_pickup_code', { booking_id: b.id }, { mutating: false });
          await savePickupCode(b.id, r.code);
        } catch {
          /* retried on next open */
        }
      }
      let travel = 0;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.granted) {
          const pos = await Location.getLastKnownPositionAsync();
          if (pos) travel = fallbackTravelMin({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { lat: b.spots.lat_approx, lng: b.spots.lng_approx });
        }
      } catch {
        /* no location */
      }
      schedulePickupReminders(b.id, Date.parse(b.collect_by) - travel * 60_000, tz);
    })();
  }, [b?.id, b?.status, b?.collect_by]); // eslint-disable-line react-hooks/exhaustive-deps

  const running = useMemo(() => {
    if (!b || !market) return null;
    return b.bags.reduce((a, g) => a + (g.amount ?? priceForBag({ ...market, tax_rate: Number(market.tax_rate) }, (g.released_at ? Date.parse(g.released_at) : now) - Date.parse(g.checked_in_at))), 0);
  }, [b, market, now]);

  async function act(name: string, body: Record<string, unknown>, done?: (r: any) => void) {
    setBusy(name);
    setErr(null);
    try {
      const r = await callFn(name, body, { requestId: reqId(`${name}:${JSON.stringify(body)}`) });
      done?.(r);
      await Promise.all([q.refetch(), extras.refetch()]);
      qc.invalidateQueries({ queryKey: ['bookings'] });
    } catch (e) {
      setErr(e);
      delete rid.current[`${name}:${JSON.stringify(body)}`];
    } finally {
      setBusy(null);
    }
  }

  if (q.isLoading) return <Screen edges={[]}><SkeletonList count={3} /></Screen>;
  if (q.error || !b) return <Screen edges={[]}><ErrorState error={q.error} onRetry={() => q.refetch()} /></Screen>;

  const addr = extras.data?.address;
  const plan = extras.data?.plan;
  const suggestion = plan?.suggestion;
  const capturedEv = extras.data?.events.find((e) => e.type === 'payment_captured');
  const closesAt = b.closes_at_snapshot ? Date.parse(b.closes_at_snapshot) : null;
  const closedNow = STORED.includes(b.status) && closesAt != null && closesAt < now && !b.spots.is_24h;
  const reviewed = extras.data?.events.some((e) => e.type === 'reviewed');
  const canReport = DONE.includes(b.status) && b.released_at && now - Date.parse(b.released_at) < 24 * 3_600_000;

  async function runningLate() {
    let etaMin = 30;
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.granted) {
        const pos = await Location.getLastKnownPositionAsync();
        if (pos) etaMin = fallbackTravelMin({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { lat: b!.spots.lat_approx, lng: b!.spots.lng_approx }) + 10;
      }
    } catch {
      /* default */
    }
    const base = BEFORE.includes(b!.status) ? Math.max(Date.now(), Date.parse(b!.drop_at)) : Math.max(Date.now(), Date.parse(b!.collect_by));
    const eta = new Date(Math.max(Date.now() + etaMin * 60_000, base + 15 * 60_000)).toISOString();
    act('running_late', { booking_id: b!.id, eta }, (r) => setNote(t('booking.lateSent', { time: time(r.eta, tz) })));
  }

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('booking.title') }} />
      <Title>{b.spots.name}</Title>
      <StatusChip status={b.status} flagged={b.flagged} />

      {b.status === 'pending_payment' ? <ProgressLine text={t('booking.returnPolling')} /> : null}
      {b.status === 'reserved' && b.host_response === 'none' ? (
        <Card>
          <Body>{t('booking.notConfirmed')}</Body>
          {addr?.phone ? <Button title={t('common.call')} variant="secondary" onPress={() => RNLinking.openURL(`tel:${addr.phone}`)} /> : null}
        </Card>
      ) : null}

      {/* Host rejected or closed: the AI re-plans and offers one card with one button. */}
      {b.status === 'rejected' && suggestion ? (
        <Card style={{ borderColor: colors.accent, borderWidth: 2 }}>
          <Body style={{ fontWeight: '700' }}>{t('booking.moveTitle', { spot: b.spots.name })}</Body>
          <Body>{suggestion.explanation ?? `${suggestion.name} · ${suggestion.is_24h ? t('results.open247') : t('results.openUntil', { time: time(suggestion.closes_at, tz) })}`}</Body>
          <Small>
            {suggestion.name} · {t('home.collectBy')} {time(suggestion.collect_by, tz)}
          </Small>
          <Button title={t('booking.moveHere')} loading={busy === 'move_booking'} onPress={() => act('move_booking', { booking_id: b.id, spot_id: suggestion.spot_id }, () => setNote(t('booking.moved')))} />
        </Card>
      ) : null}
      {b.status === 'rejected' && !suggestion ? (
        <Button title={t('booking.replanTrip')} variant="secondary" loading={busy === 'replan'} onPress={() => act('replan', { booking_id: b.id, reason: 'rejected' })} />
      ) : null}

      {b.pending_bag_count && b.pending_bag_count > b.bag_count ? (
        <Card>
          <Body>{t('booking.approveMore', { count: b.pending_bag_count })}</Body>
          <Button title={t('booking.approve')} onPress={() => act('approve_bag_change', { booking_id: b.id, approve: true })} loading={busy === 'approve_bag_change'} />
        </Card>
      ) : null}

      {note ? <Banner text={note} tone="success" /> : null}
      {err ? <ErrorState error={err} /> : null}
      {b.host_wait_reply === 'wait' && b.host_wait_until ? <Banner tone="success" text={t('booking.hostWaits', { time: time(b.host_wait_until, tz) })} /> : null}
      {b.host_wait_reply === 'cant_wait' ? <Banner tone="danger" text={t('booking.hostCantWait')} /> : null}

      {[...BEFORE, ...STORED].includes(b.status) ? (
        <Card>
          <KV k={t('home.bags')} v={String(b.bag_count)} />
          <KV k={t('reserve.dropOff')} v={time(b.drop_at, tz)} />
          <KV k={t('home.collectBy')} v={t('common.localTime', { time: time(b.collect_by, tz), city: cityOfTz(tz) })} />
          {closesAt && !b.spots.is_24h ? <KV k={t('booking.closesLabel')} v={time(closesAt, tz)} /> : null}
          {STORED.includes(b.status) && running != null ? <KV k={t('booking.runningLabel')} v={money(running, b.currency)} /> : null}
          {addr ? (
            <>
              <Body style={{ marginTop: space.sm }}>📍 {addr.address}</Body>
              {b.spots.landmark ? <Small>{b.spots.landmark}</Small> : null}
              <Row>
                <Button
                  title={t('common.directions')}
                  variant="secondary"
                  style={{ flex: 1 }}
                  onPress={() => RNLinking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${addr.lat},${addr.lng}`)}
                />
                <Button title={t('common.call')} variant="secondary" style={{ flex: 1 }} onPress={() => RNLinking.openURL(`tel:${addr.phone}`)} />
              </Row>
            </>
          ) : null}
        </Card>
      ) : null}

      {closedNow ? (
        <Card>
          <Banner tone="warning" text={t('booking.overnight')} />
          {addr?.phone ? <Button title={t('common.call')} variant="secondary" onPress={() => RNLinking.openURL(`tel:${addr.phone}`)} /> : null}
          <Button title={t('booking.replanTrip')} variant="secondary" onPress={() => router.push('/(traveller)/home')} />
        </Card>
      ) : null}

      {/* Booking QR + booking code (offline). */}
      {BEFORE.includes(b.status) && qr ? (
        <Card style={{ alignItems: 'center' }}>
          <QRCode value={qr.qr} size={220} />
          <Small>{t('booking.code')}</Small>
          <Body style={{ fontSize: 32, fontWeight: '800', letterSpacing: 4 }}>{b.booking_code}</Body>
          <Small>{t('booking.screenshot')}</Small>
        </Card>
      ) : null}

      {/* Bags stored, live as the host tags each one. */}
      {b.bags.length ? (
        <Card>
          {b.bags
            .sort((x, y) => x.position - y.position)
            .map((g) => (
              <Body key={g.id}>
                {g.released_at ? '✓ ' : '🧳 '}
                {t('booking.bagStored', { n: g.position, tag: g.tag_code, desc: g.description ?? '—' })}
              </Body>
            ))}
        </Card>
      ) : null}

      {STORED.includes(b.status) ? (
        <View style={{ gap: space.sm }}>
          <Button title={t('booking.showPickup')} onPress={() => router.push(`/pickup/${b.id}`)} testID="show-pickup" />
          <Button title={t('booking.late')} variant="secondary" onPress={runningLate} loading={busy === 'running_late'} />
          <Button title={t('booking.extend')} variant="secondary" onPress={() => setExtendOpen(true)} loading={busy === 'extend_booking'} />
          {!b.collector_name ? (
            <Row>
              <View style={{ flex: 1 }}>
                <Field value={collector} onChangeText={setCollector} placeholder={t('booking.collectorName')} />
              </View>
              <Button title={t('common.save')} variant="ghost" style={{ width: 90 }} onPress={() => collector.trim() && act('set_collector', { booking_id: b.id, name: collector.trim() })} />
            </Row>
          ) : (
            <Small>{t('host.collectorIs', { name: b.collector_name })}</Small>
          )}
          {DEMO_MODE ? (
            <Button title={t('demo.shift')} variant="ghost" onPress={() => act('demo_shift_time', { booking_id: b.id, hours: 6 })} loading={busy === 'demo_shift_time'} />
          ) : null}
        </View>
      ) : null}

      {BEFORE.includes(b.status) ? (
        <View style={{ gap: space.sm }}>
          <Button title={t('booking.late')} variant="secondary" onPress={runningLate} loading={busy === 'running_late'} />
          <Button
            title={t('booking.cancel')}
            variant="danger"
            loading={busy === 'cancel_booking'}
            onPress={async () => (await confirmAsync(t('booking.cancelConfirm'))) && act('cancel_booking', { booking_id: b.id })}
          />
        </View>
      ) : null}

      {/* Receipt */}
      {DONE.includes(b.status) && b.final_amount != null ? (
        <Card>
          <H2 style={{ marginTop: 0 }}>{t('booking.receipt')}</H2>
          <Body style={{ fontWeight: '700' }}>
            {t('booking.released', { paid: money(b.final_amount, b.currency), hold: money(b.hold_amount, b.currency) })}
          </Body>
          {b.credits_used > 0 ? (
            <Small>{t('booking.fromCredits', { credits: money(b.credits_used, b.currency), card: money(b.final_amount - b.credits_used, b.currency) })}</Small>
          ) : null}
          {market ? (
            <Small>{t('booking.tax', { rate: Math.round(Number(market.tax_rate) * 100), tax: money(taxPortion(b.final_amount, Number(market.tax_rate)), b.currency) })}</Small>
          ) : null}
          {capturedEv?.detail?.raised_to_minimum ? <Small>{t('booking.minCharge')}</Small> : null}
          {b.status === 'payment_failed' ? <Banner tone="danger" text={t('booking.paymentFailed')} /> : null}
          {!reviewed ? <Button title={t('booking.review')} onPress={() => router.push(`/review/${b.id}`)} /> : null}
          {canReport ? <Button title={t('booking.report')} variant="danger" onPress={() => router.push(`/report/${b.id}`)} /> : null}
        </Card>
      ) : null}

      <H2>{t('booking.timeline')}</H2>
      {extras.data ? <Timeline events={extras.data.events} tz={tz} /> : <SkeletonList count={2} height={40} />}
      <Small style={{ marginTop: space.md }}>{dateTime(b.created_at, tz)}</Small>

      <TimePicker
        visible={extendOpen}
        value={new Date(Date.parse(b.collect_by) + 3_600_000)}
        min={new Date(b.collect_by)}
        onClose={() => setExtendOpen(false)}
        onPick={(d) => act('extend_booking', { booking_id: b.id, collect_by: d.toISOString() }, (r) => setNote(t('booking.extendDone', { time: time(r.collect_by, tz) })))}
      />
    </Screen>
  );
}
