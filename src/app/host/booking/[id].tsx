// Host booking detail: who is coming, their bags, the custody timeline and the next step for this status.
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import Timeline from '@/components/Timeline';
import { Avatar, Banner, Button, Chip, ErrorState, IconButton, Row, Screen, SkeletonList, Small, StatusChip } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { confirmAsync } from '@/lib/confirm';
import { dateTime, money, time } from '@/lib/format';
import { BEFORE_STATUSES, isNewRequest, STORED_STATUSES, untilLine } from '@/lib/hostBooking';
import { useBooking, useBookingExtras } from '@/lib/queries';
import { colors, radius, shadowSm, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

const card = {
  backgroundColor: colors.bg,
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: radius.xl,
  padding: space.xl,
  gap: space.md,
} as const;

export default function HostBooking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useBooking(id);
  const b = q.data;
  const extras = useBookingExtras(id, !!b);
  const now = useNow();
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState<'damaged' | 'service' | 'mistake' | 'other'>('damaged');
  const [refunding, setRefunding] = useState(false);
  const tapId = useRef(0);
  const tz = b?.spots.timezone;

  const back = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.lg,
        paddingTop: space.sm,
        paddingBottom: space.sm,
      }}>
      <IconButton icon="chevron-back" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(host)/today'))} />
      <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>
        {t('hostToday.detailTitle')}
      </Text>
    </View>
  );

  /** Stripe refund to the traveller's card; the host's share of it comes back from their payout. */
  async function refund(share: number) {
    if (!b || refunding) return;
    const amount = Math.round((b.final_amount ?? 0) * share);
    if (!(await confirmAsync(t('refund.confirm', { amount: money(amount, b.currency) })))) return;
    setRefunding(true);
    setErr(null);
    try {
      const r = await callFn<{ refunded: number; currency: string }>('refund_booking', { booking_id: b.id, amount, reason: refundReason }, { requestId: newRequestId() });
      setNote(t('refund.done', { amount: money(r.refunded, b.currency) }));
      qc.invalidateQueries({ queryKey: ['booking', b.id] });
      qc.invalidateQueries({ queryKey: ['host'] });
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setRefunding(false);
    }
  }

  async function respond(action: 'accept' | 'reject') {
    if (!b || busy) return;
    if (action === 'reject' && !(await confirmAsync(t('host.rejectConfirm')))) return;
    const mine = ++tapId.current;
    setBusy(action);
    setErr(null);
    try {
      await callFn('host_respond', { booking_id: b.id, action }, { requestId: newRequestId() });
      qc.invalidateQueries({ queryKey: ['host'] });
      if (action === 'reject') {
        if (router.canGoBack()) router.back();
        else router.replace('/(host)/today');
        return;
      }
      setNote(t('hostToday.accepted'));
      await Promise.all([q.refetch(), extras.refetch()]);
    } catch (e: any) {
      if (e?.code === 'in_progress') qc.invalidateQueries({ queryKey: ['host'] });
      else setErr(e?.message ?? t('hostToday.saveFailed'));
    } finally {
      if (mine === tapId.current) setBusy(null);
    }
  }

  if (q.isLoading)
    return (
      <Screen header={back}>
        <SkeletonList count={3} height={120} />
      </Screen>
    );
  if (q.error || !b)
    return (
      <Screen header={back}>
        <ErrorState error={q.error ?? { message: t('hostToday.notFound') }} onRetry={() => q.refetch()} />
      </Screen>
    );

  const stored = STORED_STATUSES.includes(b.status);
  const before = BEFORE_STATUSES.includes(b.status);
  const request = isNewRequest(b);
  const line = untilLine(b, now, t);
  const lineColor = line?.tone === 'danger' ? colors.danger : line?.tone === 'warning' ? colors.warning : colors.muted;
  const name = b.traveller_first_name ?? t('hostToday.guest');
  const bagsLeft = b.bags.length ? b.bags.filter((g) => !g.released_at).length : b.bag_count;
  const code = encodeURIComponent(b.booking_code);

  const footer = request ? (
    <Row>
      <Button
        title={t('hostToday.decline')}
        variant="secondary"
        style={{ flex: 1 }}
        disabled={!!busy}
        loading={busy === 'reject'}
        onPress={() => respond('reject')}
        testID="host-decline"
      />
      <Button title={t('hostToday.accept')} style={{ flex: 1 }} disabled={!!busy} loading={busy === 'accept'} onPress={() => respond('accept')} testID="host-accept" />
    </Row>
  ) : before ? (
    <Button title={t('hostToday.checkIn')} icon="enter-outline" onPress={() => router.push(`/host/checkin/${b.id}?code=${code}`)} testID="host-checkin" />
  ) : stored ? (
    <Button title={t('hostToday.release')} icon="key-outline" onPress={() => router.push(`/host/release/${b.id}?code=${code}`)} testID="host-release" />
  ) : undefined;

  return (
    <Screen header={back} footer={footer} padded={false}>
      <View
        style={{
          paddingHorizontal: space.xl,
          paddingTop: space.md,
          gap: space.lg,
        }}>
        {err ? <Banner tone="danger" text={err} /> : null}
        {note ? <Banner tone="success" text={note} /> : null}
        {b.late_eta && !b.host_wait_reply ? <Banner tone="warning" icon="walk-outline" text={t('host.eta', { time: time(b.late_eta, tz) })} /> : null}

        <View style={[card, shadowSm]}>
          <Row style={{ gap: space.lg }}>
            <Avatar name={b.traveller_first_name} size={60} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={type.h2} numberOfLines={1}>
                {name}
              </Text>
              <StatusChip status={b.status} flagged={b.flagged} />
            </View>
          </Row>
          {line ? (
            <Row style={{ gap: 6 }}>
              <Ionicons name="time-outline" size={16} color={lineColor} />
              <Text style={{ fontSize: 15, fontWeight: '600', color: lineColor }}>{line.text}</Text>
            </Row>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
            {(
              [
                ['briefcase-outline', t('hostToday.bagsTitle'), String(bagsLeft)],
                ['arrow-down-circle-outline', t('hostToday.dropOff'), time(b.drop_at, tz)],
                ['arrow-up-circle-outline', t('hostToday.collectBy'), time(b.collect_by, tz)],
              ] as const
            ).map(([icon, k, v]) => (
              <View
                key={k}
                style={{
                  flex: 1,
                  backgroundColor: colors.surface,
                  borderRadius: radius.md,
                  padding: space.md,
                  gap: 2,
                }}>
                <Ionicons name={icon} size={18} color={colors.accent} />
                <Text
                  style={{
                    fontSize: 18,
                    fontWeight: '800',
                    color: colors.text,
                    marginTop: 2,
                  }}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {v}
                </Text>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: colors.muted,
                  }}
                  numberOfLines={1}>
                  {k}
                </Text>
              </View>
            ))}
          </View>
          <Small>{dateTime(b.collect_by, tz)}</Small>
          {b.collector_name ? <Small>{t('host.collectorIs', { name: b.collector_name })}</Small> : null}
          {b.handover_until ? <Small>{t('host.stayOpen', { time: time(b.handover_until, tz) })}</Small> : null}
        </View>

        <View
          style={[
            card,
            {
              backgroundColor: colors.accentSoft,
              borderColor: colors.accentSoft,
              gap: 2,
            },
          ]}>
          <Small>{t('hostToday.code')}</Small>
          <Text
            style={{
              fontSize: 28,
              fontWeight: '800',
              letterSpacing: 4,
              color: colors.accent,
            }}
            selectable>
            {b.booking_code}
          </Text>
        </View>

        <Button title={t('booking.messageGuest')} icon="chatbubble-ellipses-outline" variant="secondary" onPress={() => router.push(`/chat/${b.id}`)} testID="host-message-guest" />

        <View style={card}>
          <Text style={type.h3}>{t('hostToday.bagsTitle')}</Text>
          {b.bags.length ? (
            [...b.bags]
              .sort((x, y) => x.position - y.position)
              .map((g) => (
                <Row key={g.id} style={{ gap: space.md, paddingVertical: space.xs }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: g.released_at ? colors.successSoft : colors.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Ionicons name={g.released_at ? 'checkmark' : 'briefcase-outline'} size={20} color={g.released_at ? colors.success : colors.text} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { fontWeight: '600' }]}>{g.description || t('hostToday.bagN', { n: g.position })}</Text>
                    <Small>
                      {g.tag_code}
                      {g.released_at ? ` · ${time(g.released_at, tz)}` : ''}
                    </Small>
                  </View>
                  <Chip label={g.released_at ? t('hostToday.bagReleased') : t('hostToday.bagStored')} tone={g.released_at ? 'success' : 'info'} />
                </Row>
              ))
          ) : (
            <Small>{t('hostToday.noBags')}</Small>
          )}
        </View>

        {['released', 'expired'].includes(b.status) && (b.final_amount ?? 0) > 0 && !b.billed_to_team_id ? (
          <View style={card}>
            <Text style={type.h3}>{t('refund.title')}</Text>
            <Small>{t('refund.sub')}</Small>
            <Small style={{ fontWeight: '700', color: colors.text }}>{t('refund.reason')}</Small>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {(['damaged', 'service', 'mistake', 'other'] as const).map((k) => (
                <Chip key={k} label={t(`refund.reason_${k}`)} selected={refundReason === k} onPress={() => setRefundReason(k)} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Button title={t('refund.quarter')} variant="secondary" onPress={() => refund(0.25)} disabled={refunding} style={{ flexGrow: 1 }} />
              <Button title={t('refund.half')} variant="secondary" onPress={() => refund(0.5)} disabled={refunding} style={{ flexGrow: 1 }} />
              <Button title={t('refund.full')} variant="danger" onPress={() => refund(1)} loading={refunding} style={{ flexGrow: 1 }} />
            </View>
          </View>
        ) : null}

        {extras.data?.events?.length ? (
          <View style={card}>
            <Text style={[type.h3, { marginBottom: space.xs }]}>{t('hostToday.activity')}</Text>
            <Timeline events={extras.data.events} tz={tz} />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
