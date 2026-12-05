import { useRef, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { BagCamera } from '@/components/HostCamera';
import { Banner, Body, Button, Card, ErrorState, LinkText, Row, Screen, SkeletonList, Small, Stepper, Title } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { space } from '@/lib/theme';

export default function CheckIn() {
  const { id, qr, code } = useLocalSearchParams<{ id: string; qr?: string; code?: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['host', 'scan', id],
    queryFn: () => callFn<any>('checkin_scan', { ...(qr ? { qr } : { code }), purpose: 'checkin' }, { mutating: false }),
  });
  const [linked, setLinked] = useState<{ position: number; tag_code: string | null }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'danger' | 'warning' } | null>(null);
  const [more, setMore] = useState(0);
  const [showMore, setShowMore] = useState(false);
  const [asking, setAsking] = useState(false);
  const doneId = useRef(newRequestId());

  const b = q.data?.booking;
  const already = (q.data?.bags ?? []) as { position: number; tag_code: string | null }[];
  const all = [...already, ...linked.filter((l) => !already.some((a) => a.position === l.position))];
  // Only the booked (or traveller-approved) bags: a request for more counts once the traveller approves it.
  const total = b?.bag_count ?? 0;
  const asked = b?.pending_bag_count && b.pending_bag_count > total ? b.pending_bag_count : null;

  async function capture(photo: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await callFn<any>('check_bag', { booking_id: id, photo });
      if (r.retake) {
        setMsg({ text: t('scan.retake'), tone: 'warning' });
        return;
      }
      setLinked((x) => [...x, r.bag]);
      setMsg({
        text: t('scan.linked', { n: r.linked, total: r.total }),
        tone: 'success',
      });
    } catch (e: any) {
      setMsg({ text: e.message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    try {
      await callFn('checkin_complete', { booking_id: id, action: 'complete' }, { requestId: doneId.current });
      qc.invalidateQueries({ queryKey: ['host'], predicate: (q) => q.queryKey[1] !== 'scan' });
      qc.invalidateQueries({ queryKey: ['booking', id] });
      router.replace('/(host)/today');
    } catch (e: any) {
      setMsg({ text: e.message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function requestMore() {
    if (asking) return; // one request per tap, however fast the taps come
    setAsking(true);
    try {
      await callFn('checkin_complete', { booking_id: id, action: 'request_more', count: (b?.bag_count ?? 1) + more });
      setShowMore(false);
      setMore(0);
      q.refetch();
    } catch (e: any) {
      setMsg({ text: e.message, tone: 'danger' });
    } finally {
      setAsking(false);
    }
  }

  if (q.isLoading) return <Screen edges={[]}><SkeletonList /></Screen>;
  if (q.error || !b) return <Screen edges={[]}><ErrorState error={q.error} onRetry={() => q.refetch()} /></Screen>;
  const next = all.length + 1;

  return (
    <Screen edges={[]} footer={<Button title={t('scan.finish')} onPress={finish} loading={busy} disabled={!all.length} />}>
      <Stack.Screen options={{ title: '' }} />
      <Title>{t('scan.checkinFor', { name: b.first_name ?? '', bags: t('common.bags', { count: b.bag_count }) })}</Title>
      {b.collector_name ? <Small>{t('host.collectorIs', { name: b.collector_name })}</Small> : null}
      {all.map((g) => (
        <Card key={g.position} style={{ paddingVertical: space.md }}>
          <Body style={{ fontWeight: '700' }}>✓ {t('booking.bagStored', { n: g.position, tag: g.tag_code ? ` · ${g.tag_code}` : '' })}</Body>
        </Card>
      ))}
      {msg ? <Banner text={msg.text} tone={msg.tone} /> : null}
      {next <= total ? (
        <BagCamera busy={busy} onCapture={capture} hint={t('scan.photoBag', { n: next, total })} />
      ) : null}
      {asked ? (
        <Banner tone="info" text={t('scan.waitingApproval', { count: asked, name: b.first_name ?? '' })} />
      ) : null}
      {asked ? <LinkText title={t('common.retry')} onPress={() => q.refetch()} /> : null}
      {/* Rare case, kept out of the way so it isn't tapped by accident: the guest brought more bags. */}
      {!asked && !showMore ? <LinkText title={t('scan.moreQuestion')} onPress={() => setShowMore(true)} style={{ marginTop: space.lg }} /> : null}
      {showMore ? (
        <Card style={{ marginTop: space.lg }}>
          <Small>{t('scan.moreHow')}</Small>
          <Row>
            <Stepper value={more} min={0} max={10} onChange={setMore} />
            <Button title={t('scan.askApproval')} variant="secondary" style={{ flex: 1 }} disabled={!more} loading={asking} onPress={requestMore} />
          </Row>
          <LinkText title={t('common.cancel')} onPress={() => setShowMore(false)} />
        </Card>
      ) : null}
    </Screen>
  );
}
