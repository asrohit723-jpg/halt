// My spot: hours, "Closed today", capacity, offer, photos. Closing or shortening hours while bags are
// inside or bookings are arriving asks for a handover time or to move the arriving bookings.
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import HoursEditor, { type HoursValue } from '@/components/HoursEditor';
import TimePicker from '@/components/TimePicker';
import PreviewBanner from '@/components/PreviewBanner';
import StoreSwitcher, { spotStatus } from '@/components/StoreSwitcher';
import { Banner, Body, Button, Card, ErrorState, Field, H2, Hero, ListGroup, ListRow, Row, Screen, SkeletonList, Small, SpotPhoto, Stepper, Title, Toggle } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money, time } from '@/lib/format';
import { switchMode } from '@/lib/mode';
import { takePhoto } from '@/lib/photo';
import { useHostSpot, useMarkets } from '@/lib/queries';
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
  const [price, setPrice] = useState<number | null>(null);
  const markets = useMarkets();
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
    setPrice(spot.price_first_block ?? null);
    setMsg(null);
    setConflict(null);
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

  if (q.isLoading)
    return (
      <Screen>
        <StoreSwitcher />
        <SkeletonList />
      </Screen>
    );
  if (q.error)
    return (
      <Screen>
        <StoreSwitcher />
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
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
      <StoreSwitcher />
      <SpotPhoto uri={spot.storefront_photo ? urls[spot.storefront_photo] : null} spotType={spot.type} height={180} badge={spotStatus(spot.status, t).label} />
      <Hero style={{ marginTop: space.lg, marginBottom: 4 }}>{spot.name}</Hero>
      <Small style={{ marginBottom: space.lg }}>{spot.spot_private?.address ?? spot.landmark ?? ''}</Small>
      {spot.status === 'pending' ? <Banner tone="warning" text={t('hostStores.pendingBanner')} /> : null}
      {spot.status === 'suspended' ? <Banner tone="danger" text={t('hostStores.pausedBanner')} /> : null}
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

      {(() => {
        const m = (markets.data ?? []).find((x) => x.code === spot.market_code);
        return m ? (
          <PriceCard market={m} saved={spot.price_first_block ?? null} value={price} onChange={setPrice} busy={busy} onSave={(p) => save({ price_first_block: p })} />
        ) : null;
      })()}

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
            <Small numberOfLines={1} style={{ fontWeight: '600', color: colors.text }}>
              {label}
            </Small>
          </View>
        ))}
      </Row>

      <ListGroup>
        <ListRow icon="add-circle-outline" title={t('hostStores.addStore')} subtitle={t('hostStores.addStoreSub')} onPress={() => router.push('/host/onboarding')} />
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
  priceBtn: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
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

/**
 * The host's own price: what a guest pays per bag for the first block. Extra hours and the daily cap
 * scale with it. Kept between half and three times the city standard (the server checks this too).
 */
function PriceCard({
  market: m,
  saved,
  value,
  onChange,
  busy,
  onSave,
}: {
  market: any;
  saved: number | null;
  value: number | null;
  onChange: (p: number | null) => void;
  busy: boolean;
  onSave: (p: number | null) => void;
}) {
  const { t } = useTranslation();
  const std = m.first_block_price as number;
  const step = m.currency === 'INR' ? 500 : 10; // ₹5 or 10p
  const min = Math.ceil(std / 2 / step) * step;
  const max = std * 3;
  const p = value ?? std;
  const f = p / std;
  const cur = m.currency as string;
  const changed = (value ?? null) !== (saved ?? null);
  const bump = (d: number) => {
    const next = Math.min(max, Math.max(min, Math.round((p + d * step) / step) * step));
    onChange(next === std ? null : next);
  };
  return (
    <>
      <H2>{t('host.priceTitle')}</H2>
      <Card style={{ gap: space.md }}>
        <Small>{t('host.priceSub')}</Small>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => bump(-1)} disabled={p <= min} accessibilityRole="button" accessibilityLabel="-" style={[styles.priceBtn, p <= min && { opacity: 0.35 }]}>
            <Ionicons name="remove" size={22} color={colors.text} />
          </Pressable>
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={{ fontSize: 34, fontWeight: '800', color: colors.text, letterSpacing: -0.5 }}>{money(p, cur)}</Text>
            <Text style={{ fontSize: 13, color: colors.muted }}>{t('host.priceFirst', { hours: m.first_block_hours ?? 2 })}</Text>
          </View>
          <Pressable onPress={() => bump(1)} disabled={p >= max} accessibilityRole="button" accessibilityLabel="+" style={[styles.priceBtn, p >= max && { opacity: 0.35 }]}>
            <Ionicons name="add" size={22} color={colors.text} />
          </Pressable>
        </Row>
        <Body style={{ textAlign: 'center' }}>{t('host.priceMore', { hour: money(Math.round(m.hourly_price * f), cur), day: money(Math.round(m.daily_cap * f), cur) })}</Body>
        <Small style={{ textAlign: 'center' }}>
          {t('host.priceStandard', { price: money(std, cur) })} · {t('host.priceRange', { min: money(min, cur), max: money(max, cur) })}
        </Small>
        <Row style={{ gap: space.sm }}>
          {value != null ? <Button title={t('host.priceReset')} variant="ghost" style={{ flex: 1 }} onPress={() => onChange(null)} /> : null}
          {changed ? <Button title={t('common.save')} variant="secondary" loading={busy} style={{ flex: 1 }} onPress={() => onSave(value)} /> : null}
        </Row>
      </Card>
    </>
  );
}
