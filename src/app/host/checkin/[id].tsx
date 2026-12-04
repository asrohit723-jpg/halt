import { useRef, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { BagCamera } from '@/components/HostCamera';
import { Banner, Body, Button, Card, ErrorState, Row, Screen, SkeletonList, Small, Stepper, Title } from '@/components/ui';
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
  const [linked, setLinked] = useState<{ position: number; tag_code: string; description: string | null }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'danger' | 'warning' } | null>(null);
  const [more, setMore] = useState(0);
  const doneId = useRef(newRequestId());

  const b = q.data?.booking;
  const already = (q.data?.bags ?? []) as { position: number; tag_code: string; description: string | null }[];
  const all = [...already, ...linked.filter((l) => !already.some((a) => a.tag_code === l.tag_code))];
  const total = Math.max(b?.bag_count ?? 0, b?.pending_bag_count ?? 0);

  async function capture(tag: string | null, photo: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await callFn<any>('check_bag', { booking_id: id, photo, tag_code: tag, typed_code: null });
      if (r.retake) {
        setMsg({ text: t('scan.retake'), tone: 'warning' });
        return;
      }
      setLinked((x) => [...x, r.bag]);
      setMsg({
        text: `${t('scan.linked', { n: r.linked, total: r.total })}${r.bag.description ? ` · ${r.bag.description}` : ` · ${t('scan.aiUnavailable')}`}`,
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
    try {
      await callFn('checkin_complete', { booking_id: id, action: 'request_more', count: (b?.bag_count ?? 1) + more });
      setMsg({ text: t('booking.approveMore', { count: (b?.bag_count ?? 1) + more }), tone: 'warning' });
      q.refetch();
    } catch (e: any) {
      setMsg({ text: e.message, tone: 'danger' });
    }
  }

  if (q.isLoading) return <Screen edges={[]}><SkeletonList /></Screen>;
  if (q.error || !b) return <Screen edges={[]}><ErrorState error={q.error} onRetry={() => q.refetch()} /></Screen>;
  const next = all.length + 1;

  return (
    <Screen edges={[]} footer={<Button title={t('scan.finish')} onPress={finish} loading={busy} disabled={!all.length} />}>
      <Stack.Screen options={{ title: t('scan.checkinFor', { name: b.first_name ?? '', bags: t('common.bags', { count: b.bag_count }) }) }} />
      <Title>{t('scan.checkinFor', { name: b.first_name ?? '', bags: t('common.bags', { count: b.bag_count }) })}</Title>
      {b.collector_name ? <Small>{t('host.collectorIs', { name: b.collector_name })}</Small> : null}
      {all.map((g) => (
        <Card key={g.tag_code} style={{ paddingVertical: space.md }}>
          <Body style={{ fontWeight: '700' }}>
            ✓ {t('booking.bagStored', { n: g.position, tag: g.tag_code, desc: g.description ?? '—' })}
          </Body>
        </Card>
      ))}
      {msg ? <Banner text={msg.text} tone={msg.tone} /> : null}
      {next <= total ? (
        <BagCamera
          busy={busy}
          onCapture={capture}
          skipTags={all.map((g) => g.tag_code)}
          hint={t('scan.pointAtBag', { n: next, total })}
        />
      ) : null}
      <Card style={{ marginTop: space.lg }}>
        <Small>{t('scan.more')}</Small>
        <Row>
          <Stepper value={more} min={0} max={10} onChange={setMore} />
          <Button title={t('common.confirm')} variant="secondary" style={{ flex: 1 }} disabled={!more} onPress={requestMore} />
        </Row>
        <Small>{t('scan.fewer')}: {t('scan.finish')}</Small>
      </Card>
    </Screen>
  );
}
