// Opening hours, the way Google Business Profile and booking apps ask for them:
//   • Open 24 hours
//   • Same every day: one Opens–Closes pair and day circles (M T W T F S S) for the days you're open
//   • Different by day: one compact row per day with a switch and the time range
// A closing time of midnight is stored as 24:00. Output shape is HoursValue (unchanged).
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/lib/text';
import { useTranslation } from 'react-i18next';

import { colors, radius, space } from '@/lib/theme';
import TimePicker from './TimePicker';
import { Segmented, Toggle } from './ui';

export interface HoursValue {
  is24h: boolean;
  hours: { weekday: number; opens: string; closes: string }[];
}

type Mode = '24h' | 'same' | 'varies';
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const daily = (o: string, c: string, days = [0, 1, 2, 3, 4, 5, 6]) => days.map((weekday) => ({ weekday, opens: o, closes: c }));

export const PRESETS: Record<string, HoursValue> = {
  '24/7': { is24h: true, hours: daily('00:00', '24:00') },
  '9-21': { is24h: false, hours: daily('09:00', '21:00') },
  '10-22': { is24h: false, hours: daily('10:00', '22:00') },
};
const POPULAR: [string, string][] = [
  ['09:00', '21:00'],
  ['10:00', '22:00'],
  ['08:00', '20:00'],
];

const hm = (s: string) => s.slice(0, 5);

function modeOf(v: HoursValue): Mode {
  if (v.is24h) return '24h';
  const first = v.hours[0];
  if (!first) return 'same';
  return v.hours.every((h) => hm(h.opens) === hm(first.opens) && hm(h.closes) === hm(first.closes)) ? 'same' : 'varies';
}

const toDate = (s: string) => {
  const d = new Date();
  const [h, m] = s.split(':').map(Number);
  d.setHours(h % 24, m, 0, 0);
  return d;
};
const fromDate = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function HoursEditor({ value, onChange }: { value: HoursValue; onChange: (v: HoursValue) => void }) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<Mode>(modeOf(value));
  // Which time is being picked: the shared pair (day -1) or one day's.
  const [pick, setPick] = useState<{ day: number; field: 'opens' | 'closes' } | null>(null);

  const fmt = (s: string) => (hm(s) === '24:00' ? t('hostSpot.midnight') : new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' }).format(toDate(s)));
  // "9 AM" when on the hour, "9:30 AM" otherwise: for the quick-pick chips.
  const short = (s: string) => {
    if (hm(s) === '24:00') return t('hostSpot.midnight');
    const d = toDate(s);
    return new Intl.DateTimeFormat(i18n.language, d.getMinutes() ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' }).format(d);
  };
  const dayShort = (w: number) => new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(new Date(2026, 11, 6 + w)); // 6 Dec 2026 is a Sunday
  const dayLetter = (w: number) => new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' }).format(new Date(2026, 11, 6 + w));

  // The shared pair for "same every day" (the first open day's times, 9–9 when nothing is set).
  const base = value.hours[0] ?? { weekday: 1, opens: '09:00', closes: '21:00' };
  const openDays = new Set(value.hours.map((h) => h.weekday));

  function switchMode(m: Mode) {
    setMode(m);
    if (m === '24h') onChange(PRESETS['24/7']);
    else if (value.is24h) onChange(PRESETS['9-21']);
    else if (m === 'same') onChange({ is24h: false, hours: daily(hm(base.opens), hm(base.closes), [...openDays]) });
  }

  function setPair(opens: string, closes: string) {
    onChange({ is24h: false, hours: daily(opens, closes, [...openDays]) });
  }

  function toggleDay(w: number) {
    const days = openDays.has(w) ? [...openDays].filter((d) => d !== w) : [...openDays, w];
    if (mode === 'same') return onChange({ is24h: false, hours: daily(hm(base.opens), hm(base.closes), days) });
    const others = value.hours.filter((h) => h.weekday !== w);
    onChange({ is24h: false, hours: openDays.has(w) ? others : [...others, { weekday: w, opens: hm(base.opens), closes: hm(base.closes) }] });
  }

  function picked(d: Date) {
    if (!pick) return;
    let v = fromDate(d);
    if (pick.field === 'closes' && v === '00:00') v = '24:00'; // closing at midnight
    if (pick.day < 0) return pick.field === 'opens' ? setPair(v, hm(base.closes)) : setPair(hm(base.opens), v);
    onChange({ is24h: false, hours: value.hours.map((h) => (h.weekday === pick.day ? { ...h, [pick.field]: v } : h)) });
  }

  const pickingValue = pick ? (pick.day < 0 ? base : (value.hours.find((h) => h.weekday === pick.day) ?? base))[pick.field] : '09:00';

  return (
    <View style={{ gap: space.md }}>
      <Segmented<Mode>
        items={[
          { key: '24h', label: t('hostSetup.always') },
          { key: 'same', label: t('hostSetup.same') },
          { key: 'varies', label: t('hostSetup.varies') },
        ]}
        value={mode}
        onChange={switchMode}
      />

      {mode === '24h' ? <Text style={styles.note}>{t('hostSetup.alwaysNote')}</Text> : null}

      {mode === 'same' ? (
        <>
          <View style={styles.pairRow}>
            <TimePill label={t('hostSetup.opens')} value={fmt(base.opens)} onPress={() => setPick({ day: -1, field: 'opens' })} />
            <Text style={styles.dash}>–</Text>
            <TimePill label={t('hostSetup.closes')} value={fmt(base.closes)} onPress={() => setPick({ day: -1, field: 'closes' })} />
          </View>
          <View style={styles.chips}>
            {POPULAR.map(([o, c]) => {
              const on = hm(base.opens) === o && hm(base.closes) === c;
              return (
                <Pressable key={o + c} onPress={() => setPair(o, c)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button">
                  <Text style={[styles.chipText, on && { color: colors.accent }]}>
                    {short(o)} – {short(c)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.label}>{t('hostSetup.openOn')}</Text>
          <View style={styles.days}>
            {WEEK.map((w) => {
              const on = openDays.has(w);
              return (
                <Pressable
                  key={w}
                  onPress={() => toggleDay(w)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={dayShort(w)}
                  style={[styles.day, on && styles.dayOn]}>
                  <Text style={[styles.dayText, on && { color: '#fff' }]}>{dayLetter(w)}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {mode === 'varies' ? (
        <View style={styles.list}>
          {WEEK.map((w, i) => {
            const h = value.hours.find((x) => x.weekday === w);
            return (
              <View key={w} style={[styles.dayRow, i > 0 && styles.divider]}>
                <Text style={styles.dayName}>{dayShort(w)}</Text>
                {h ? (
                  <View style={styles.rowTimes}>
                    <Pressable
                      onPress={() => setPick({ day: w, field: 'opens' })}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`${dayShort(w)} ${t('hostSpot.opens')}`}>
                      <Text style={styles.rowTime}>{fmt(h.opens)}</Text>
                    </Pressable>
                    <Text style={styles.rowDash}>–</Text>
                    <Pressable
                      onPress={() => setPick({ day: w, field: 'closes' })}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`${dayShort(w)} ${t('hostSpot.closes')}`}>
                      <Text style={styles.rowTime}>{fmt(h.closes)}</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Text style={[styles.rowTimes, { color: colors.faint, fontSize: 15 }]}>{t('host.closed')}</Text>
                )}
                <Toggle value={!!h} onValueChange={() => toggleDay(w)} label={dayShort(w)} />
              </View>
            );
          })}
        </View>
      ) : null}

      <TimePicker visible={!!pick} value={toDate(pickingValue)} onClose={() => setPick(null)} onPick={picked} />
    </View>
  );
}

function TimePill({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label} ${value}`} style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]}>
      <Text style={styles.pillLabel}>{label}</Text>
      <Text style={styles.pillValue}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 14, color: colors.muted },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  pairRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dash: { fontSize: 20, color: colors.faint },
  pill: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.lg, backgroundColor: colors.bg },
  pillLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  pillValue: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { fontSize: 15, fontWeight: '700', color: colors.text },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md },
  dayRow: { flexDirection: 'row', alignItems: 'center', minHeight: 50, gap: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dayName: { width: 44, fontSize: 15, fontWeight: '700', color: colors.text },
  rowTimes: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTime: { fontSize: 15, fontWeight: '600', color: colors.accent, textDecorationLine: 'underline' },
  rowDash: { color: colors.faint },
});
