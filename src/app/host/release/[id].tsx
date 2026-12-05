import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { BagCamera } from '@/components/HostCamera';
import { Banner, Body, Button, Card, Chip, ErrorState, Field, H2, LinkText, Row, Screen, SkeletonList, Small, Title } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { confirmAsync } from '@/lib/confirm';
import { money } from '@/lib/format';
import { colors, radius } from '@/lib/theme';

interface Bag {
  id: string;
  position: number;
  tag_code: string;
  description: string | null;
  released_at: string | null;
  checkin_url: string | null;
}

export default function Release() {
  const { id, qr, code } = useLocalSearchParams<{ id: string; qr?: string; code?: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const ref = qr ? { qr } : { code };
  const q = useQuery({
    queryKey: ['host', 'release', id],
    queryFn: () => callFn<any>('checkin_scan', { ...ref, purpose: 'release' }, { mutating: false }),
  });
  const [pin, setPin] = useState('');
  const [verified, setVerified] = useState(false);
  const [deadPhone, setDeadPhone] = useState(false);
  const [idType, setIdType] = useState<'passport' | 'national_id' | 'driving_licence' | 'other'>('passport');
  const [idLast4, setIdLast4] = useState('');
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'danger' | 'warning' } | null>(null);
  const [results, setResults] = useState<Record<string, any>>({});
  const [receipt, setReceipt] = useState<any>(null);
  const rids = useRef<Record<string, string>>({});

  const b = q.data?.booking;
  const bags: Bag[] = q.data?.bags ?? [];
  const open = bags.filter((g) => !g.released_at && !results[g.id]);
  const sel = selected ?? new Set(open.map((g) => g.id));
  const leaving = open.filter((g) => sel.has(g.id));
  const isVerified = verified || b?.release_verified;

  async function verify() {
    setBusy(true);
    setMsg(null);
    try {
      await callFn('pickup_start', { ...ref, pickup_code: pin });
      setVerified(true);
    } catch (e: any) {
      if (e.code === 'wrong_code') setMsg({ text: t('scan.wrongCode', { left: e.details?.left ?? '' }), tone: 'danger' });
      else if (e.code === 'code_locked') setMsg({ text: t('scan.codeLocked'), tone: 'danger' });
      else setMsg({ text: e.message, tone: 'danger' });
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  async function idChecked() {
    if (!(await confirmAsync(t('scan.idCheck', { name: b?.first_name ?? '' })))) return;
    setBusy(true);
    try {
      await callFn('manual_release', { ...ref, id_checked: true, id_type: idType, id_last4: idLast4 });
      setVerified(true);
    } catch (e: any) {
      setMsg({ text: e.message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function capture(tag: string | null, photo: string) {
    const bag = tag ? leaving.find((g) => g.tag_code === tag) : leaving[0];
    if (!bag) {
      setMsg({ text: tag ?? '', tone: 'warning' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const r = await callFn<any>(
        'release_bag',
        { booking_id: id, bag_id: bag.id, tag_code: tag ?? bag.tag_code, photo },
        { requestId: (rids.current[bag.id] ??= newRequestId()) },
      );
      setResults((x) => ({ ...x, [bag.id]: r }));
      // Today and Earnings catch up; not this screen's own lookup (it would fail once the bags are out and hide the receipt).
      qc.invalidateQueries({ queryKey: ['host'], predicate: (q) => q.queryKey[1] !== 'release' });
      qc.invalidateQueries({ queryKey: ['booking', id] });
      if (r.receipt) setReceipt(r.receipt);
    } catch (e: any) {
      setMsg({ text: e.message, tone: 'danger' });
      delete rids.current[bag.id];
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading) return <Screen edges={[]}><SkeletonList /></Screen>;
  if (q.error || !b) return <Screen edges={[]}><ErrorState error={q.error} onRetry={() => q.refetch()} /></Screen>;

  return (
    <Screen edges={[]} footer={receipt || (!open.length && Object.keys(results).length) ? <Button title={t('common.done')} onPress={() => router.replace('/(host)/today')} /> : undefined}>
      <Stack.Screen options={{ title: '' }} />
      <Title>{t('scan.releaseFor', { name: b.first_name ?? '' })}</Title>
      {b.collector_name ? <Banner tone="info" text={t('host.collectorIs', { name: b.collector_name })} /> : null}

      {!isVerified ? (
        deadPhone ? (
          <Card>
            <Body style={{ fontWeight: '700' }}>{t('scan.idCheck', { name: b.first_name ?? '' })}</Body>
            {/* The bags as they were dropped off: the traveller must be able to point them out. */}
            <Small>{t('scan.idPhotos')}</Small>
            <Row style={{ flexWrap: 'wrap' }}>
              {bags.map((g) => (
                <View key={g.id} style={{ width: 96, gap: 2 }}>
                  <View style={{ height: 96, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface }}>
                    {g.checkin_url ? <Image source={{ uri: g.checkin_url }} style={{ flex: 1 }} contentFit="cover" /> : null}
                  </View>
                  <Small>{g.position}. {g.tag_code}</Small>
                </View>
              ))}
            </Row>
            <Small style={{ fontWeight: '700', color: colors.text, marginTop: 4 }}>{t('scan.idType')}</Small>
            <Row style={{ flexWrap: 'wrap' }}>
              {(['passport', 'national_id', 'driving_licence', 'other'] as const).map((k) => (
                <Chip key={k} label={t(`scan.idTypes.${k}`)} selected={idType === k} onPress={() => setIdType(k)} />
              ))}
            </Row>
            <Field
              label={t('scan.idLast4')}
              hint={t('scan.idLast4Hint')}
              value={idLast4}
              onChangeText={(v) => setIdLast4(v.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={4}
            />
            <Button title={t('scan.idChecked')} onPress={idChecked} loading={busy} disabled={idLast4.length !== 4} />
            <LinkText title={t('common.back')} onPress={() => setDeadPhone(false)} />
          </Card>
        ) : (
          <Card>
            <Field
              label={t('scan.pickupCode')}
              value={pin}
              onChangeText={(v) => setPin(v.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              maxLength={6}
              style={{ fontSize: 36, letterSpacing: 10, textAlign: 'center' }}
              autoFocus
            />
            <Button title={t('scan.verify')} disabled={pin.length !== 6} onPress={verify} loading={busy} />
            <LinkText title={t('scan.deadPhone')} onPress={() => setDeadPhone(true)} />
          </Card>
        )
      ) : null}
      {msg ? <Banner text={msg.text} tone={msg.tone} /> : null}

      {isVerified && !receipt ? (
        <>
          <H2>{t('scan.leaving')}</H2>
          {open.map((g) => {
            const on = sel.has(g.id);
            return (
              <Pressable
                key={g.id}
                onPress={() => {
                  const s = new Set(sel);
                  if (on) s.delete(g.id);
                  else s.add(g.id);
                  setSelected(s);
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}>
                <Card style={{ borderColor: on ? colors.ink : colors.border, borderWidth: on ? 2 : 1 }}>
                  <Row>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={colors.text} />
                    <Body style={{ fontWeight: '700' }}>
                      {g.position}. {g.tag_code}
                    </Body>
                  </Row>
                </Card>
              </Pressable>
            );
          })}
          {leaving.length ? (
            <BagCamera
              busy={busy}
              onCapture={capture}
              expectTags={leaving.map((g) => g.tag_code)}
              hint={t('scan.pointAtBag', { n: leaving[0].position, total: bags.length })}
            />
          ) : null}
        </>
      ) : null}

      {Object.entries(results).map(([bagId, r]) => (
        <Card key={bagId}>
          <Body style={{ fontWeight: '700' }}>
            ✓ {r.bag.position}. {bags.find((g) => g.id === bagId)?.tag_code}
          </Body>
          <Small>{t('scan.compare')}</Small>
          <Row>
            {[r.bag.checkin_url, r.bag.pickup_url].map((u: string | null, i: number) => (
              <View key={i} style={{ flex: 1, height: 130, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface }}>
                {u ? <Image source={{ uri: u }} style={{ flex: 1 }} contentFit="cover" /> : null}
              </View>
            ))}
          </Row>
        </Card>
      ))}

      {receipt ? (
        <Card style={{ borderColor: colors.success, borderWidth: 2 }}>
          <Title style={{ color: colors.success }}>{t('scan.released', { amount: money(receipt.host_earned, receipt.currency) })}</Title>
          <Small>
            {money(receipt.total, receipt.currency)}
            {receipt.payment_failed ? ` · ${t('status.payment_failed')}` : ''}
          </Small>
        </Card>
      ) : null}
    </Screen>
  );
}
