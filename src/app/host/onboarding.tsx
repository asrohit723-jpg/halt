// Host setup, one question per screen (like Airbnb's "Become a host"): type → name and phone →
// location → hours → space → photos → review. A progress bar on top, Back / Next at the bottom.
// The place stays `pending` until the Halt team approves it.
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import HoursEditor, { PRESETS, type HoursValue } from '@/components/HoursEditor';
import Map from '@/components/Map';
import PlaceSearch from '@/components/PlaceSearch';
import { Banner, Button, Field, Screen } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { takePhoto } from '@/lib/photo';
import { useHostSpots } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { colors, radius, space, type } from '@/lib/theme';

const TYPES = [
  { key: 'cafe', icon: 'cafe-outline' },
  { key: 'restaurant', icon: 'restaurant-outline' },
  { key: 'hotel', icon: 'bed-outline' },
  { key: 'shop', icon: 'storefront-outline' },
  { key: 'other', icon: 'business-outline' },
] as const;
type SpotType = (typeof TYPES)[number]['key'];
const STEPS = ['type', 'name', 'where', 'hours', 'space', 'photos', 'review'] as const;
type Step = (typeof STEPS)[number];
const PHONE = /^\+[1-9]\d{6,14}$/;
type Photo = { uri: string; b64: string } | null;

export default function Onboarding() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const hasStores = (useHostSpots().data?.length ?? 0) > 0; // adding another place, not the first
  const [step, setStep] = useState<Step>('type');
  const [kind, setKind] = useState<SpotType | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [locating, setLocating] = useState(false);
  const [hours, setHours] = useState<HoursValue>(PRESETS['9-21']);
  const [capacity, setCapacity] = useState(10);
  const [store, setStore] = useState<Photo>(null);
  const [storage, setStorage] = useState<Photo>(null);
  const [search, setSearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const rid = useRef(newRequestId());

  const i = STEPS.indexOf(step);
  const go = (d: 1 | -1) => {
    setErr(null);
    const n = i + d;
    if (n < 0) return router.back();
    setStep(STEPS[Math.min(STEPS.length - 1, n)]);
  };

  async function locateMe() {
    setLocating(true);
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      const a = (await Location.reverseGeocodeAsync(pos.coords).catch(() => []))[0];
      if (a) setAddress([a.name, a.street, a.district, a.city, a.postalCode].filter(Boolean).join(', '));
    } catch {
      /* no GPS: search instead */
    } finally {
      setLocating(false);
    }
  }
  // Start with the phone's location: most hosts set up while standing in their place.
  useEffect(() => {
    (async () => {
      try {
        const p = await Location.requestForegroundPermissionsAsync();
        if (!p.granted) return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        const a = (await Location.reverseGeocodeAsync(pos.coords).catch(() => []))[0];
        if (a) setAddress([a.name, a.street, a.district, a.city, a.postalCode].filter(Boolean).join(', '));
      } catch {
        /* no GPS: search instead */
      }
    })();
  }, []);

  const okPhone = PHONE.test(phone.replace(/\s/g, ''));
  const ready: Record<Step, boolean> = {
    type: !!kind,
    name: name.trim().length > 0 && okPhone,
    where: !!loc && address.trim().length > 3,
    hours: hours.is24h || hours.hours.length > 0,
    space: capacity > 0,
    photos: true,
    review: true,
  };

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const r = await callFn<{ spot_id?: string }>(
        'spot_upsert',
        {
          name: name.trim(),
          type: kind,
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
      if (r?.spot_id) useApp.getState().setHostSpotId(r.spot_id); // work in the new place from now on
      qc.invalidateQueries({ queryKey: ['host'] });
      qc.invalidateQueries({ queryKey: ['roles'] });
    } catch (e: any) {
      setErr(e.code === 'rate_limited' ? t('host.oneADay') : e.message);
      rid.current = newRequestId();
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen edges={['top']} footer={<Button title={t('hostSetup.goToPlace')} onPress={() => router.replace('/(host)/today')} />}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xxxl * 2 }}>
          <View style={[styles.bigIcon, { backgroundColor: colors.successSoft }]}>
            <Ionicons name="checkmark" size={44} color={colors.success} />
          </View>
          <Text style={[type.title, { textAlign: 'center' }]}>{t('hostSetup.doneTitle')}</Text>
          <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>{t('hostSetup.doneText')}</Text>
        </View>
      </Screen>
    );
  }

  const hoursSummary = hours.is24h
    ? t('hostSetup.always')
    : `${hours.hours.length === 7 ? t('hostSetup.everyDay') : t('hostSetup.daysOpen', { count: hours.hours.length })} · ${fmtT(hours.hours[0]?.opens, i18n.language, t)}–${fmtT(hours.hours[0]?.closes, i18n.language, t)}`;

  const header = (
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.xl, paddingBottom: space.md, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.round}>
          <Ionicons name="close" size={20} color={colors.text} />
        </Pressable>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.muted }}>{hasStores ? t('hostStores.addStore') : t('host.onboardTitle')}</Text>
        <Text style={{ fontSize: 13, color: colors.muted, minWidth: 36, textAlign: 'right' }}>
          {i + 1}/{STEPS.length}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${((i + 1) / STEPS.length) * 100}%` }]} />
      </View>
    </View>
  );

  const footer = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {i > 0 ? (
        <Pressable onPress={() => go(-1)} hitSlop={8} accessibilityRole="button" style={{ paddingVertical: space.md, paddingRight: space.md }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, textDecorationLine: 'underline' }}>{t('common.back')}</Text>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }} />
      {step === 'review' ? (
        <Button title={t('host.submit')} onPress={submit} loading={busy} style={{ minWidth: 170 }} testID="submit-spot" />
      ) : (
        <Button
          title={step === 'photos' && !store && !storage ? t('hostSetup.skip') : t('hostSetup.next')}
          onPress={() => go(1)}
          disabled={!ready[step]}
          style={{ minWidth: 140 }}
          testID="next"
        />
      )}
    </View>
  );

  return (
    <Screen edges={[]} header={header} footer={footer}>
      <Stack.Screen options={{ headerShown: false }} />

      {step === 'type' ? (
        <Q title={t('hostSetup.typeQ')} sub={t('hostSetup.typeSub')}>
          <View style={styles.grid}>
            {TYPES.map((x) => {
              const on = kind === x.key;
              return (
                <Pressable
                  key={x.key}
                  onPress={() => setKind(x.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.typeCard, on && styles.typeOn]}>
                  <Ionicons name={x.icon} size={28} color={on ? colors.accent : colors.text} />
                  <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{t(`spotType.${x.key}`)}</Text>
                </Pressable>
              );
            })}
          </View>
        </Q>
      ) : null}

      {step === 'name' ? (
        <Q title={t('hostSetup.nameQ')} sub={t('hostSetup.nameSub')}>
          <Field label={t('host.name')} value={name} onChangeText={setName} maxLength={60} autoFocus placeholder={t('hostSetup.namePh')} />
          <Field
            label={t('host.phone')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            hint={t('hostSetup.phoneHint')}
            error={phone.replace(/\s/g, '').length > 6 && !okPhone}
          />
        </Q>
      ) : null}

      {step === 'where' ? (
        <Q title={t('hostSetup.whereQ')} sub={t('hostSetup.whereSub')}>
          {loc ? (
            <View style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
              <Map height={170} rounded points={[{ id: 'spot', lat: loc.lat, lng: loc.lng, label: name || t('host.name'), kind: 'spot' }]} />
            </View>
          ) : null}
          <Pressable onPress={() => setSearch(true)} accessibilityRole="button" style={styles.addressBox}>
            <Ionicons name="search" size={20} color={colors.text} />
            <Text style={{ flex: 1, fontSize: 15, color: address ? colors.text : colors.muted }} numberOfLines={2}>
              {address || t('hostSetup.searchAddress')}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.faint} />
          </Pressable>
          <Pressable
            onPress={() => locateMe()}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: space.sm, marginBottom: space.md }}>
            <Ionicons name="navigate" size={18} color={colors.info} />
            <Text style={{ fontSize: 15, fontWeight: '600', color: colors.info }}>{locating ? t('common.loading') : t('hostSetup.useLocation')}</Text>
          </Pressable>
          <Field label={t('host.landmark')} value={landmark} onChangeText={setLandmark} placeholder={t('host.landmarkPh')} maxLength={80} />
        </Q>
      ) : null}

      {step === 'hours' ? (
        <Q title={t('hostSetup.hoursQ')} sub={t('hostSetup.hoursSub')}>
          <HoursEditor value={hours} onChange={setHours} />
        </Q>
      ) : null}

      {step === 'space' ? (
        <Q title={t('hostSetup.spaceQ')} sub={t('hostSetup.spaceSub')}>
          <View style={styles.counter}>
            <Pressable onPress={() => setCapacity(Math.max(1, capacity - 1))} style={styles.counterBtn} accessibilityRole="button" accessibilityLabel="-">
              <Ionicons name="remove" size={26} color={colors.text} />
            </Pressable>
            <View style={{ alignItems: 'center', minWidth: 110 }}>
              <Text style={{ fontSize: 56, fontWeight: '800', color: colors.text, letterSpacing: -1 }}>{capacity}</Text>
              <Text style={{ fontSize: 15, color: colors.muted }}>{t('hostSetup.bags', { count: capacity })}</Text>
            </View>
            <Pressable onPress={() => setCapacity(Math.min(200, capacity + 1))} style={styles.counterBtn} accessibilityRole="button" accessibilityLabel="+">
              <Ionicons name="add" size={26} color={colors.text} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: space.lg }}>
            {[5, 10, 20, 30].map((n) => (
              <Pressable key={n} onPress={() => setCapacity(n)} style={[styles.quick, capacity === n && styles.quickOn]} accessibilityRole="button">
                <Text style={{ fontSize: 15, fontWeight: '700', color: capacity === n ? colors.accent : colors.text }}>{n}</Text>
              </Pressable>
            ))}
          </View>
        </Q>
      ) : null}

      {step === 'photos' ? (
        <Q title={t('hostSetup.photosQ')} sub={t('hostSetup.photosSub')}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {(
              [
                [t('host.storefront'), 'storefront-outline', store, setStore],
                [t('host.storage'), 'file-tray-stacked-outline', storage, setStorage],
              ] as const
            ).map(([label, icon, val, set]) => (
              <Pressable key={label} onPress={async () => {
                  const p = await takePhoto();
                  if (p) set(p); // cancelling keeps the photo that is already there
                }} accessibilityRole="button" style={{ flex: 1, gap: space.sm }}>
                {val ? (
                  <Image source={{ uri: val.uri }} style={styles.photo} />
                ) : (
                  <View style={[styles.photo, styles.photoEmpty]}>
                    <Ionicons name={icon} size={28} color={colors.muted} />
                    <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>{t('hostSetup.addPhoto')}</Text>
                  </View>
                )}
                <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text, textAlign: 'center' }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </Q>
      ) : null}

      {step === 'review' ? (
        <Q title={t('hostSetup.reviewQ')} sub={t('hostSetup.reviewSub')}>
          <View style={styles.summary}>
            {(
              [
                ['type', kind ? t(`spotType.${kind}`) : '—', 'pricetag-outline'],
                ['name', `${name.trim()} · ${phone.trim()}`, 'storefront-outline'],
                ['where', address, 'location-outline'],
                ['hours', hoursSummary, 'time-outline'],
                ['space', t('hostSetup.bags', { count: capacity }), 'briefcase-outline'],
                ['photos', store || storage ? t('hostSetup.photosAdded', { count: [store, storage].filter(Boolean).length }) : t('hostSetup.noPhotos'), 'camera-outline'],
              ] as const
            ).map(([s, text, icon], k) => (
              <Pressable key={s} onPress={() => setStep(s)} accessibilityRole="button" style={[styles.sumRow, k > 0 && styles.sumDivider]}>
                <Ionicons name={icon} size={20} color={colors.muted} />
                <Text style={{ flex: 1, fontSize: 15, color: colors.text }} numberOfLines={2}>
                  {text}
                </Text>
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text, textDecorationLine: 'underline' }}>{t('hostSetup.edit')}</Text>
              </Pressable>
            ))}
          </View>
        </Q>
      ) : null}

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

function fmtT(s: string | undefined, lang: string, t: (k: string) => string) {
  if (!s) return '';
  if (s.slice(0, 5) === '24:00') return t('hostSpot.midnight');
  const [h, m] = s.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(d);
}

/** One question: a big title, a short line under it, then the answer. */
function Q({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={{ paddingTop: space.lg }}>
      <Text style={[type.title, { marginBottom: 6 }]}>{title}</Text>
      <Text style={[type.body, { color: colors.muted, marginBottom: space.xl }]}>{sub}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surface, marginTop: space.md, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  typeCard: {
    width: '47%',
    flexGrow: 1,
    gap: space.md,
    padding: space.lg,
    minHeight: 104,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'space-between',
  },
  typeOn: { borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.accentSoft },
  addressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: space.md,
  },
  counter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl, marginTop: space.xl },
  counterBtn: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  quick: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  quickOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  photo: { height: 140, borderRadius: radius.lg },
  photoEmpty: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  summary: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: space.lg },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.lg },
  sumDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bigIcon: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
});
