// Host onboarding: one screen. The spot stays `pending` until the Halt team approves it.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import * as Location from 'expo-location';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import HoursEditor, { PRESETS, type HoursValue } from '@/components/HoursEditor';
import Map from '@/components/Map';
import PlaceSearch from '@/components/PlaceSearch';
import { Banner, Body, Button, Chip, Field, H2, Row, Screen, Small, Stepper } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { takePhoto } from '@/lib/photo';
import { useHostSpots } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { radius, space } from '@/lib/theme';

const TYPES = ['cafe', 'restaurant', 'hotel', 'shop', 'other'] as const;

export default function Onboarding() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const hasStores = (useHostSpots().data?.length ?? 0) > 0; // adding another store, not the first
  const title = hasStores ? t('hostStores.addStore') : t('host.onboardTitle');
  const [name, setName] = useState('');
  const [type, setType] = useState<(typeof TYPES)[number]>('cafe');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [hours, setHours] = useState<HoursValue>(PRESETS['9-21']);
  const [capacity, setCapacity] = useState(10);
  const [phone, setPhone] = useState('');
  const [store, setStore] = useState<{ uri: string; b64: string } | null>(null);
  const [storage, setStorage] = useState<{ uri: string; b64: string } | null>(null);
  const [search, setSearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const rid = useRef(newRequestId());

  // Pin pre-set from GPS.
  useEffect(() => {
    (async () => {
      try {
        const p = await Location.requestForegroundPermissionsAsync();
        if (!p.granted) return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        const rev = await Location.reverseGeocodeAsync(pos.coords).catch(() => []);
        const a = rev[0];
        if (a) setAddress([a.name, a.street, a.district, a.city, a.postalCode].filter(Boolean).join(', '));
      } catch {
        /* no GPS: use the address search */
      }
    })();
  }, []);

  const valid = name.trim() && loc && address.trim().length > 3 && /^\+[1-9]\d{6,14}$/.test(phone.replace(/\s/g, '')) && (hours.is24h || hours.hours.length);

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const r = await callFn<{ spot_id?: string }>(
        'spot_upsert',
        {
          name: name.trim(),
          type,
          lat: loc!.lat,
          lng: loc!.lng,
          address: address.trim(),
          landmark: landmark.trim() || null,
          hours: hours.is24h ? undefined : hours.hours,
          is_24h: hours.is24h,
          capacity,
          phone: phone.replace(/\s/g, ''),
          ...(store ? { storefront_photo: store.b64 } : {}),
          ...(storage ? { storage_photo: storage.b64 } : {}),
        },
        { requestId: rid.current },
      );
      setDone(true);
      useApp.getState().setMode('host');
      if (r?.spot_id) useApp.getState().setHostSpotId(r.spot_id); // work in the new store from now on
      qc.invalidateQueries({ queryKey: ['host'] });
    } catch (e: any) {
      setErr(e.code === 'rate_limited' ? t('host.oneADay') : e.message);
      rid.current = newRequestId();
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen edges={[]} footer={<Button title={t('common.next')} onPress={() => router.replace('/(host)/today')} />}>
        <Stack.Screen options={{ title }} />
        <Banner tone="success" text={t('host.pending')} />
      </Screen>
    );
  }

  return (
    <Screen edges={[]} footer={<Button title={t('host.submit')} onPress={submit} loading={busy} disabled={!valid} />}>
      <Stack.Screen options={{ title }} />
      <Field label={t('host.name')} value={name} onChangeText={setName} maxLength={60} />
      <Body style={{ fontWeight: '600', marginBottom: 6 }}>{t('host.type')}</Body>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.md }}>
        {TYPES.map((x) => (
          <Chip key={x} label={t(`spotType.${x}`)} selected={type === x} onPress={() => setType(x)} />
        ))}
      </Row>
      <H2>{t('host.location')}</H2>
      {loc ? <Map height={180} points={[{ id: 'me', lat: loc.lat, lng: loc.lng, label: name || 'Spot', kind: 'spot' }]} /> : null}
      <Button title={t('host.address')} variant="secondary" onPress={() => setSearch(true)} />
      <Field label={t('host.address')} value={address} onChangeText={setAddress} />
      <Field label={t('host.landmark')} value={landmark} onChangeText={setLandmark} placeholder={t('host.landmarkPh')} maxLength={80} />
      <H2>{t('host.hours')}</H2>
      <HoursEditor value={hours} onChange={setHours} />
      <H2>{t('host.capacity')}</H2>
      <Stepper value={capacity} min={1} max={200} onChange={setCapacity} />
      <Field label={t('host.phone')} value={phone} onChangeText={setPhone} placeholder={t('host.phonePh')} keyboardType="phone-pad" />
      <H2>{t('host.photos')}</H2>
      <Row>
        {[
          [t('host.storefront'), store, setStore] as const,
          [t('host.storage'), storage, setStorage] as const,
        ].map(([label, val, set]) => (
          <View key={label} style={{ flex: 1, gap: space.sm }}>
            <Small>{label}</Small>
            {val ? <Image source={{ uri: val.uri }} style={{ height: 110, borderRadius: radius.md }} /> : null}
            <Button title={t('host.takePhoto')} variant="secondary" onPress={async () => set(await takePhoto())} />
          </View>
        ))}
      </Row>
      {err ? <Banner tone="danger" text={err} /> : null}
      <PlaceSearch
        visible={search}
        title={t('host.address')}
        bias={loc ?? undefined}
        onClose={() => setSearch(false)}
        onPick={(h) => {
          setLoc({ lat: h.lat, lng: h.lng });
          setAddress([h.name, h.detail].filter(Boolean).join(', '));
        }}
      />
    </Screen>
  );
}
