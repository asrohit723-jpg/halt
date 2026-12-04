// My spot: hours, "Closed today", capacity, offer, photos. Closing or shortening hours while bags are
// inside or bookings are arriving asks for a handover time or to move the arriving bookings.
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import HoursEditor, { type HoursValue } from '@/components/HoursEditor';
import TimePicker from '@/components/TimePicker';
import PreviewBanner from '@/components/PreviewBanner';
import { Banner, Body, Button, Card, ErrorState, Field, H2, Hero, ListGroup, ListRow, Row, Screen, SkeletonList, Small, SpotPhoto, Stepper, Title, Toggle } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { time } from '@/lib/format';
import { switchMode } from '@/lib/mode';
import { takePhoto } from '@/lib/photo';
import { useHostSpot } from '@/lib/queries';
import { localDateString } from '@shared/ranking.ts';
import { colors, radius, space } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

export default function MySpot() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const q = useHostSpot();
  const qc = useQueryClient();
  const spot = q.data?.spot;
  const [hours, setHours] = useState<HoursValue | null>(null);
  const [capacity, setCapacity] = useState(10);
  const [offer, setOffer] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'danger' | 'warning' } | null>(null);
  const [conflict, setConflict] = useState<{ patch: Record<string, unknown>; bags: number; bookings: number } | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const rid = useRef(newRequestId());
  const now = useNow();

  // Load the form from the spot when it first arrives (or the host switches spots).
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (spot && loadedId !== spot.id) {
    setLoadedId(spot.id);
    setHours({ is24h: spot.is_24h, hours: (spot.spot_hours ?? []).map((h: any) => ({ weekday: h.weekday, opens: h.opens.slice(0, 5), closes: h.closes.slice(0, 5) })) });
    setCapacity(spot.capacity);
    setOffer(spot.offer_text ?? '');
  }

  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      await callFn('spot_upsert', { spot_id: spot.id, ...patch }, { requestId: rid.current });
      rid.current = newRequestId();
      setConflict(null);
      setMsg({ text: t('host.saved'), tone: 'success' });
      await q.refetch();
      qc.invalidateQueries({ queryKey: ['host'] });
    } catch (e: any) {
      rid.current = newRequestId();
      if (e.code === 'active_bookings' || e.code === 'cant_close') {
        setConflict({ patch, bags: e.details?.bags_inside ?? 0, bookings: e.details?.bookings_arriving ?? 0 });
      } else setMsg({ text: e.message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading) return <Screen><SkeletonList /></Screen>;
  if (q.error) return <Screen><ErrorState error={q.error} onRetry={() => q.refetch()} /></Screen>;
  if (!spot || !hours) {
    return (
      <Screen>
        <Title>{t('tabs.mySpot')}</Title>
        <Button title={t('host.switchToTraveller')} variant="secondary" onPress={() => switchMode(session?.user.id, 'traveller')} />
      </Screen>
    );
  }
  const today = localDateString(now, spot.timezone);
  const closedToday = spot.closed_today_date === today;
  const urls = q.data?.urls ?? {};

  return (
    <Screen>
      <PreviewBanner />
      <SpotPhoto uri={spot.storefront_photo ? urls[spot.storefront_photo] : null} spotType={spot.type} height={180} badge={spot.status === 'approved' ? t('host.live') : t('host.pendingShort')} />
      <Hero style={{ marginTop: space.lg, marginBottom: 4 }}>{spot.name}</Hero>
      <Small style={{ marginBottom: space.lg }}>{spot.spot_private?.address ?? spot.landmark ?? ''}</Small>
      {spot.status === 'pending' ? <Banner tone="warning" text={t('host.pendingShort')} /> : null}
      {msg ? <Banner tone={msg.tone} text={msg.text} /> : null}

      {conflict ? (
        <Card style={{ borderWidth: 2 }}>
          <Body style={{ fontWeight: '700' }}>{t('host.activeWarning', { bags: conflict.bags, bookings: conflict.bookings })}</Body>
          <Button title={t('host.stayOpen', { time: '…' })} onPress={() => setHandoverOpen(true)} />
          {conflict.bookings > 0 ? <Button title={t('host.moveThem')} variant="secondary" onPress={() => save({ ...conflict.patch, move_bookings: true })} /> : null}
          {conflict.bags > 0 ? <Small>{t('host.cantClose')}</Small> : null}
          <Button title={t('common.cancel')} variant="ghost" onPress={() => setConflict(null)} />
        </Card>
      ) : null}

      <ListGroup style={{ marginTop: 0 }}>
        <ListRow
          icon="moon-outline"
          title={t('host.closedToday')}
          subtitle={t('host.closedTodaySub')}
          right={<Toggle value={closedToday} disabled={busy} label={t('host.closedToday')} onValueChange={(v) => save({ closed_today: v })} />}
        />
      </ListGroup>

      <H2 style={{ marginBottom: 2 }}>{t('host.hours')}</H2>
      <Small style={{ marginBottom: space.md }}>{t('host.localTime', { time: time(now, spot.timezone), tz: spot.timezone })}</Small>
      <HoursEditor value={hours} onChange={setHours} />
      <View style={{ marginTop: space.md }}>
        <Button title={t('common.save')} variant="secondary" loading={busy} onPress={() => save(hours.is24h ? { is_24h: true } : { is_24h: false, hours: hours.hours })} />
      </View>

      <H2>{t('host.capacity')}</H2>
      <Row>
        <Stepper value={capacity} min={1} max={500} onChange={setCapacity} />
        {capacity !== spot.capacity ? <Button title={t('common.save')} variant="ghost" style={{ flex: 1 }} onPress={() => save({ capacity })} /> : null}
      </Row>

      <H2>{t('host.offer')}</H2>
      <Field value={offer} onChangeText={setOffer} maxLength={80} placeholder="10% off coffee for Halt guests" />
      {offer !== (spot.offer_text ?? '') ? <Button title={t('common.save')} variant="secondary" onPress={() => save({ offer_text: offer.trim() || null })} /> : null}

      <H2>{t('host.photos')}</H2>
      <Row style={{ alignItems: 'flex-start' }}>
        {[
          ['storefront_photo', t('host.storefront'), spot.storefront_photo ? urls[spot.storefront_photo] : null] as const,
          ['storage_photo', t('host.storage'), spot.spot_private?.storage_photo ? urls[spot.spot_private.storage_photo] : null] as const,
        ].map(([field, label, url]) => (
          <View key={field} style={{ flex: 1, gap: space.sm }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${t('host.takePhoto')}`}
              disabled={busy}
              onPress={async () => {
                const p = await takePhoto();
                if (p) save({ [field]: p.b64 });
              }}
              style={({ pressed }) => [styles.photoTile, !url && styles.photoEmpty, pressed && { opacity: 0.7 }]}>
              {url ? (
                <>
                  <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  <View style={styles.retake}>
                    <Ionicons name="camera" size={14} color="#fff" />
                    <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{t('host.retake')}</Text>
                  </View>
                </>
              ) : (
                <>
                  <Ionicons name="camera-outline" size={26} color={colors.muted} />
                  <Small style={{ fontSize: 13 }}>{t('host.tapToAdd')}</Small>
                </>
              )}
            </Pressable>
            <Small numberOfLines={1} style={{ fontWeight: '600', color: colors.text }}>{label}</Small>
          </View>
        ))}
      </Row>

      <ListGroup>
        <ListRow icon="airplane-outline" title={t('host.switchToTraveller')} onPress={() => switchMode(session?.user.id, 'traveller')} />
      </ListGroup>

      <TimePicker
        visible={handoverOpen}
        value={new Date(now + 2 * 3_600_000)}
        min={new Date()}
        onClose={() => setHandoverOpen(false)}
        onPick={(d) => conflict && save({ ...conflict.patch, handover_until: d.toISOString() })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  photoTile: { height: 120, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 6 },
  photoEmpty: { backgroundColor: colors.surface, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong },
  retake: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
});
