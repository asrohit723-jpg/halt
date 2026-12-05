// Search sheet, Airbnb style. "Find a spot": three stacked cards (Where, When, Bags), one open at a
// time, then Search. "Ask Halt AI": describe the day in one sentence, in any language.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import TimePicker from '@/components/TimePicker';
import { Banner, ErrorState, IconButton, ProgressLine, Screen, Stepper } from '@/components/ui';
import { time } from '@/lib/format';
import { autocomplete, type PlaceHit } from '@/lib/maps';
import { useNearbySpots } from '@/lib/nearby';
import { usePlanner, type PlanPlace } from '@/lib/planner';
import { useApp } from '@/lib/store';
import { useNow } from '@/lib/useNow';
import { colors, radius, shadow, space, type } from '@/lib/theme';

type IconName = keyof typeof Ionicons.glyphMap;
type Step = 'where' | 'when' | 'bags';
const H = 3_600_000;
const quarter = (t: number) => Math.ceil(t / (15 * 60_000)) * 15 * 60_000;
const DURATIONS = [2, 4, 6, 8, 12];

/** Places people often leave bags near, per market. */
/** Cities with Halt spots: one tap to look at spots in another city (e.g. before travelling there). */
const CITIES = [
  { name: 'Chennai', lat: 13.0604, lng: 80.2496, market: 'IN' },
  { name: 'London', lat: 51.5072, lng: -0.1276, market: 'GB' },
];

const POPULAR: Record<string, { name: string; lat: number; lng: number; kind: 'Airport' | 'Station' | 'Beach' | 'Area'; icon: IconName }[]> = {
  IN: [
    { name: 'Chennai Airport', lat: 12.9941, lng: 80.1709, kind: 'Airport', icon: 'airplane-outline' },
    { name: 'Chennai Central', lat: 13.0827, lng: 80.2757, kind: 'Station', icon: 'train-outline' },
    { name: 'Marina Beach', lat: 13.05, lng: 80.2824, kind: 'Beach', icon: 'umbrella-outline' },
    { name: 'Mylapore', lat: 13.0368, lng: 80.2676, kind: 'Area', icon: 'location-outline' },
    { name: 'T Nagar', lat: 13.0418, lng: 80.2341, kind: 'Area', icon: 'bag-handle-outline' },
  ],
  GB: [
    { name: "King's Cross St Pancras", lat: 51.5308, lng: -0.1238, kind: 'Station', icon: 'train-outline' },
    { name: 'London Victoria', lat: 51.4952, lng: -0.1441, kind: 'Station', icon: 'train-outline' },
    { name: 'Heathrow Airport', lat: 51.47, lng: -0.4543, kind: 'Airport', icon: 'airplane-outline' },
    { name: 'Camden Town', lat: 51.539, lng: -0.1426, kind: 'Area', icon: 'location-outline' },
  ],
};

export default function SearchSheet() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [tab, setTab] = useState<'search' | 'ai'>(params.mode === 'ai' ? 'ai' : 'search');
  return (
    // iPhone shows this as a sheet below the status bar; Android opens it full screen, under the clock.
    <Screen edges={Platform.OS === 'android' ? ['top'] : []} padded={false} scroll={false}>
      <View style={styles.sheet}>
        <View style={styles.tabs}>
          <View style={{ flexDirection: 'row', gap: space.xl, flex: 1, justifyContent: 'center' }}>
            {(
              [
                ['search', 'search', t('explore.tabSearch')],
                ['ai', 'sparkles', t('explore.tabAi')],
              ] as const
            ).map(([k, icon, label]) => {
              const on = tab === k;
              return (
                <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.tab, on && styles.tabOn]}>
                  <Ionicons name={icon} size={22} color={on ? (k === 'ai' ? colors.accent : colors.text) : colors.faint} />
                  <Text style={{ fontSize: 13, fontWeight: on ? '700' : '600', color: on ? colors.text : colors.muted }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <IconButton icon="close" label={t('common.close')} onPress={() => router.back()} style={{ position: 'absolute', right: space.lg, top: space.lg }} />
        </View>
        {tab === 'search' ? <FindSpot /> : <AskAi />}
      </View>
    </Screen>
  );
}

// ------------------------------------------------------------------ Find a spot

function FindSpot() {
  const { t } = useTranslation();
  const planner = usePlanner();
  const insets = useSafeAreaInsets();
  const nearby = useNearbySpots();
  const market = nearby.spots[0]?.market ?? 'IN';
  const tz = nearby.spots[0]?.timezone;
  const [step, setStep] = useState<Step>('where');
  const [place, setPlace] = useState<PlanPlace | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [locating, setLocating] = useState(false);
  const [noLoc, setNoLoc] = useState(false);
  const [drop, setDrop] = useState<number | null>(null); // null = now
  const [hours, setHours] = useState<number | null>(4); // null = custom pick-up time
  const [customPick, setCustomPick] = useState<number | null>(null);
  const [picker, setPicker] = useState<'drop' | 'pick' | null>(null);
  const [bags, setBags] = useState(1);
  const [missingPlace, setMissingPlace] = useState(false);
  const now = useNow(15_000);

  const dropAt = drop ?? now;
  const pickAt = hours != null ? quarter(dropAt + hours * H) : (customPick ?? quarter(dropAt + 4 * H));
  const whenText = t('explore.whenSummary', { drop: drop ? time(drop, tz) : t('explore.now'), pick: time(pickAt, tz) });

  useEffect(() => {
    const id = setTimeout(async () => setHits(q.trim().length >= 2 ? await autocomplete(q, nearby.origin ?? undefined) : []), 300);
    return () => clearTimeout(id);
  }, [q, nearby.origin]);

  function choose(p: PlanPlace) {
    setPlace(p);
    setMissingPlace(false);
    setQ('');
    setStep('when');
  }

  async function useMyLocation() {
    setNoLoc(false);
    setLocating(true);
    try {
      let perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return setNoLoc(true);
      const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      choose({ name: t('explore.myLocation'), lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch {
      setNoLoc(true);
    } finally {
      setLocating(false);
    }
  }

  async function search() {
    if (!place) {
      setMissingPlace(true);
      setStep('where');
      return;
    }
    const res = await planner.run(undefined, {
      departure: place,
      departure_at: new Date(pickAt + 30 * 60_000).toISOString(),
      collect_by: new Date(pickAt).toISOString(),
      drop_at: drop && drop > Date.now() + 60_000 ? new Date(drop).toISOString() : undefined,
      transport: 'other',
      bags,
    });
    if (res) router.replace('/plan/results');
  }

  function clearAll() {
    setPlace(null);
    setDrop(null);
    setHours(4);
    setCustomPick(null);
    setBags(1);
    setStep('where');
  }

  return (
    <>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {/* Where */}
        {step === 'where' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('explore.where')}</Text>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={20} color={colors.text} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={t('explore.whereSearch')}
                placeholderTextColor={colors.faint}
                autoCorrect={false}
                returnKeyType="search"
                style={styles.searchInput}
              />
              {q ? (
                <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel={t('common.close')}>
                  <Ionicons name="close-circle" size={20} color={colors.faint} />
                </Pressable>
              ) : null}
            </View>
            {missingPlace ? <Banner tone="warning" text={t('explore.anywhere')} /> : null}
            {noLoc ? <Banner tone="warning" text={t('explore.noLocation')} /> : null}
            {q.trim().length >= 2 ? (
              hits.map((h, i) => <PlaceRow key={`${h.lat},${h.lng},${i}`} icon="location-outline" title={h.name} sub={h.detail} onPress={() => choose({ name: h.name, lat: h.lat, lng: h.lng })} />)
            ) : (
              <>
                <Text style={styles.label}>{t('explore.suggested')}</Text>
                <PlaceRow icon="navigate" tint={colors.info} title={t('explore.nearby')} sub={t('explore.nearbySub')} busy={locating} onPress={useMyLocation} />
                {(POPULAR[market] ?? POPULAR.IN).map((p) => (
                  <PlaceRow key={p.name} icon={p.icon} title={p.name} sub={t(`explore.kind${p.kind}`)} onPress={() => choose({ name: p.name, lat: p.lat, lng: p.lng })} />
                ))}
                <Text style={[styles.label, { marginTop: space.md }]}>{t('explore.cities')}</Text>
                {CITIES.map((c) => (
                  <PlaceRow key={c.name} icon="business-outline" title={c.name} sub={t('explore.kindCity')} onPress={() => choose({ name: c.name, lat: c.lat, lng: c.lng })} />
                ))}
              </>
            )}
          </View>
        ) : (
          <Summary label={t('explore.whereShort')} value={place?.name ?? t('explore.anywhere')} onPress={() => setStep('where')} />
        )}

        {/* When */}
        {step === 'when' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('explore.when')}</Text>
            <Text style={{ fontSize: 14, color: colors.muted, marginTop: -4, marginBottom: space.md }}>{t('explore.whenSub')}</Text>
            <Text style={styles.label}>{t('explore.dropOff')}</Text>
            <View style={styles.chips}>
              <Choice label={t('explore.now')} on={drop == null} onPress={() => setDrop(null)} />
              <Choice label={t('explore.inOneHour')} on={drop != null && Math.abs(drop - quarter(now + H)) < 60_000} onPress={() => setDrop(quarter(now + H))} />
              <Choice label={drop != null && Math.abs(drop - quarter(now + H)) >= 60_000 ? time(drop, tz) : t('explore.pickTime')} icon="time-outline" on={drop != null && Math.abs(drop - quarter(now + H)) >= 60_000} onPress={() => setPicker('drop')} />
            </View>
            <Text style={[styles.label, { marginTop: space.lg }]}>{t('explore.keepFor')}</Text>
            <View style={styles.chips}>
              {DURATIONS.map((h) => (
                <Choice key={h} label={`${h} h`} on={hours === h} onPress={() => setHours(h)} />
              ))}
              <Choice label={hours == null ? time(pickAt, tz) : t('explore.custom')} icon="time-outline" on={hours == null} onPress={() => setPicker('pick')} />
            </View>
            <View style={styles.whenLine}>
              <Ionicons name="time" size={18} color={colors.accent} />
              <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text, flex: 1 }}>{whenText}</Text>
            </View>
            <Pressable onPress={() => setStep('bags')} style={styles.nextBtn} accessibilityRole="button">
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('explore.next')}</Text>
            </Pressable>
          </View>
        ) : (
          <Summary label={t('explore.whenShort')} value={whenText} onPress={() => setStep('when')} />
        )}

        {/* Bags */}
        {step === 'bags' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('explore.bags')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={type.h3}>{t('explore.bagsShort')}</Text>
                <Text style={type.small}>{t('explore.bagsSub')}</Text>
              </View>
              <Stepper value={bags} min={1} max={20} onChange={setBags} />
            </View>
          </View>
        ) : (
          <Summary label={t('explore.bagsShort')} value={t('common.bags', { count: bags })} onPress={() => setStep('bags')} />
        )}

        {planner.busy ? <ProgressLine text={t('home.finding')} /> : null}
        {planner.error ? <ErrorState error={planner.error} /> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(space.xl, insets.bottom + space.sm) }]}>
        <Pressable onPress={clearAll} hitSlop={8} accessibilityRole="button">
          <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text, textDecorationLine: 'underline' }}>{t('explore.clearAll')}</Text>
        </Pressable>
        <Pressable onPress={search} disabled={planner.busy} accessibilityRole="button" testID="search-spots" style={({ pressed }) => [styles.searchBtn, pressed && { backgroundColor: colors.accentPressed }]}>
          {planner.busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="search" size={20} color="#fff" />}
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>{t('explore.search')}</Text>
        </Pressable>
      </View>

      <TimePicker
        visible={picker != null}
        value={new Date(picker === 'drop' ? dropAt : pickAt)}
        min={new Date(picker === 'drop' ? now : dropAt + H)}
        onClose={() => setPicker(null)}
        onPick={(d) => {
          if (picker === 'drop') setDrop(d.getTime());
          else {
            setHours(null);
            setCustomPick(d.getTime());
          }
        }}
      />
    </>
  );
}

function PlaceRow({ icon, title, sub, onPress, tint, busy }: { icon: IconName; title: string; sub?: string; onPress: () => void; tint?: string; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.placeRow, pressed && { opacity: 0.6 }]}>
      <View style={[styles.placeIcon, tint ? { backgroundColor: colors.infoSoft } : null]}>
        {busy ? <ActivityIndicator color={tint ?? colors.text} /> : <Ionicons name={icon} size={22} color={tint ?? colors.text} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={type.small} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function Summary({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.summary, pressed && { opacity: 0.8 }]}>
      <Text style={{ fontSize: 15, color: colors.muted }}>{label}</Text>
      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 1, textAlign: 'right' }} numberOfLines={1}>
        {value}
      </Text>
    </Pressable>
  );
}

function Choice({ label, on, onPress, icon }: { label: string; on: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.choice, on && styles.choiceOn]}>
      {icon ? <Ionicons name={icon} size={15} color={on ? '#fff' : colors.text} /> : null}
      <Text style={{ fontSize: 15, fontWeight: '600', color: on ? '#fff' : colors.text }}>{label}</Text>
    </Pressable>
  );
}

// ------------------------------------------------------------------ Ask Halt AI

function AskAi() {
  const { t } = useTranslation();
  const draft = useApp((s) => s.draft);
  const planner = usePlanner();
  const [sentence, setSentence] = useState(draft.sentence ?? '');
  const ideas: { icon: IconName; text: string }[] = [
    { icon: 'airplane', text: t('home.example1') },
    { icon: 'train', text: t('home.example2') },
    { icon: 'bus', text: t('home.example3') },
  ];
  const can = !!sentence.trim() && !planner.busy;

  async function send() {
    if (!can) return;
    const res = await planner.run(sentence.trim());
    if (res) router.replace('/plan/results');
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxxl }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', marginBottom: space.md }}>
        <View style={styles.aiAvatar}>
          <Ionicons name="sparkles" size={20} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.h2}>{t('explore.aiTitle')}</Text>
        </View>
      </View>
      <Text style={[type.body, { color: colors.muted, marginBottom: space.lg }]}>{t('explore.aiSub')}</Text>

      {/* Composer: the send button lives inside the box, like a chat. */}
      <View style={[styles.composer, shadow]}>
        <TextInput
          value={sentence}
          onChangeText={setSentence}
          placeholder={t('explore.aiPlaceholder')}
          placeholderTextColor={colors.faint}
          multiline
          autoFocus
          textAlignVertical="top"
          returnKeyType="send"
          submitBehavior="blurAndSubmit"
          onSubmitEditing={send}
          accessibilityLabel={t('explore.aiTitle')}
          style={styles.composerInput}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={styles.langPill}>
            <Ionicons name="language" size={14} color={colors.muted} />
            <Text style={{ fontSize: 12, color: colors.muted, fontWeight: '600' }}>{t('home.anyLanguage')}</Text>
          </View>
          <Pressable onPress={send} disabled={!can} accessibilityRole="button" accessibilityLabel={t('home.find')} testID="find-spots" style={[styles.send, !can && { backgroundColor: colors.surfaceAlt }]}>
            {planner.busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="arrow-up" size={22} color={can ? '#fff' : colors.faint} />}
          </Pressable>
        </View>
      </View>

      {planner.busy ? <ProgressLine text={planner.phase === 'reading' ? t('home.reading') : t('home.finding')} /> : null}
      {planner.question ? (
        // Halt asks back, like a reply in a chat.
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg, alignItems: 'flex-start' }}>
          <View style={[styles.aiAvatar, { width: 30, height: 30, borderRadius: 15 }]}>
            <Ionicons name="sparkles" size={14} color="#fff" />
          </View>
          <View style={styles.bubble}>
            <Text style={type.body}>{planner.question.question ?? (planner.question.missing.includes('departure_place') ? t('home.askWhere') : t('home.askWhen'))}</Text>
          </View>
        </View>
      ) : null}
      {planner.error ? <ErrorState error={planner.error} /> : null}

      <Text style={[styles.label, { marginTop: space.xl }]}>{t('explore.tryAsking')}</Text>
      <View style={{ gap: space.sm }}>
        {ideas.map((i) => (
          <Pressable key={i.text} onPress={() => setSentence(i.text)} accessibilityRole="button" style={({ pressed }) => [styles.idea, pressed && { backgroundColor: colors.surfaceAlt }]}>
            <View style={styles.ideaIcon}>
              <Ionicons name={i.icon} size={16} color={colors.accent} />
            </View>
            <Text style={[type.body, { flex: 1, fontSize: 15, lineHeight: 21 }]} numberOfLines={2}>
              {i.text}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surface },
  tabs: { flexDirection: 'row', alignItems: 'center', paddingTop: space.xl, paddingBottom: space.sm, paddingHorizontal: space.lg },
  tab: { alignItems: 'center', gap: 4, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: colors.ink },
  card: { backgroundColor: colors.bg, borderRadius: 24, padding: space.xl, gap: space.sm, ...shadow },
  cardTitle: { fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: -0.4, marginBottom: space.sm },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: space.sm, marginBottom: space.xs },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.lg, paddingHorizontal: space.lg, minHeight: 54 },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 12 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  placeIcon: { width: 52, height: 52, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.lg, backgroundColor: colors.bg, borderRadius: 18, paddingHorizontal: space.xl, minHeight: 62, ...shadow },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, minHeight: 42, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  choiceOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  whenLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, padding: space.md, borderRadius: radius.md, backgroundColor: colors.accentSoft },
  nextBtn: { alignSelf: 'flex-end', marginTop: space.md, backgroundColor: colors.ink, borderRadius: radius.md, paddingHorizontal: space.xl, minHeight: 46, justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl, backgroundColor: colors.surface },
  searchBtn: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.accent, borderRadius: radius.md, paddingHorizontal: space.xl, minHeight: 54 },
  aiAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  composer: { backgroundColor: colors.bg, borderRadius: 24, padding: space.lg, gap: space.md, borderWidth: 1, borderColor: colors.border },
  composerInput: { minHeight: 110, fontSize: 18, lineHeight: 26, color: colors.text, padding: 0 },
  langPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surface },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  bubble: { flex: 1, backgroundColor: colors.bg, borderRadius: 18, borderTopLeftRadius: 6, padding: space.md, borderWidth: 1, borderColor: colors.border },
  idea: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  ideaIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});
