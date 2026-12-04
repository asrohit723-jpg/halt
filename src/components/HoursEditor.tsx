// Hours chips ("24/7", "9 AM–9 PM", "10 AM–10 PM", "Custom") with a per-day editor.
// A closing time earlier than the opening time means "closes after midnight".
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, radius, space } from '@/lib/theme';
import TimePicker from './TimePicker';
import { Body, Chip, Row, Small, Toggle } from './ui';

export interface HoursValue {
  is24h: boolean;
  hours: { weekday: number; opens: string; closes: string }[];
}

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const daily = (o: string, c: string) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: o, closes: c }));

export const PRESETS: Record<string, HoursValue> = {
  '24/7': { is24h: true, hours: daily('00:00', '24:00') },
  '9-21': { is24h: false, hours: daily('09:00', '21:00') },
  '10-22': { is24h: false, hours: daily('10:00', '22:00') },
};

function detect(v: HoursValue): string {
  if (v.is24h) return '24/7';
  for (const [k, p] of Object.entries(PRESETS)) {
    if (!p.is24h && v.hours.length === 7 && v.hours.every((h) => h.opens.slice(0, 5) === p.hours[0].opens && h.closes.slice(0, 5) === p.hours[0].closes)) return k;
  }
  return 'custom';
}

function toDate(hhmm: string) {
  const d = new Date();
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h % 24, m, 0, 0);
  return d;
}
const timeBox = { paddingVertical: 8, paddingHorizontal: 12, backgroundColor: colors.surface, borderRadius: radius.sm };

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function HoursEditor({ value, onChange }: { value: HoursValue; onChange: (v: HoursValue) => void }) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState(detect(value));
  const [pick, setPick] = useState<{ day: number; field: 'opens' | 'closes' } | null>(null);
  const dayName = (w: number) => new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(new Date(2026, 11, 6 + w));

  function setDay(day: number, patch: Partial<{ opens: string; closes: string }> | null) {
    const rest = value.hours.filter((h) => h.weekday !== day);
    if (patch === null) return onChange({ is24h: false, hours: rest });
    const cur = value.hours.find((h) => h.weekday === day) ?? { weekday: day, opens: '09:00', closes: '21:00' };
    onChange({ is24h: false, hours: [...rest, { ...cur, ...patch }] });
  }

  const presets: [string, string][] = [
    ['24/7', '24/7'],
    ['9-21', '9 AM–9 PM'],
    ['10-22', '10 AM–10 PM'],
    ['custom', t('host.custom')],
  ];
  function choose(k: string) {
    setMode(k);
    if (k === 'custom') {
      if (value.is24h) onChange(PRESETS['9-21']);
    } else onChange(PRESETS[k]);
  }

  return (
    <View style={{ gap: space.md }}>
      {/* Two by two, so no option wraps onto a line of its own. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {presets.map(([k, label]) => (
          <Chip key={k} label={label} selected={mode === k} onPress={() => choose(k)} style={{ width: '48.5%' }} />
        ))}
      </View>
      {mode === 'custom' ? (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' }}>
          {DAYS.map((d, i) => {
            const h = value.hours.find((x) => x.weekday === d);
            return (
              <Row
                key={d}
                style={{
                  justifyContent: 'space-between',
                  paddingHorizontal: space.lg,
                  paddingVertical: space.sm,
                  minHeight: 56,
                  borderTopWidth: i ? StyleSheet.hairlineWidth * 2 : 0,
                  borderTopColor: colors.border,
                }}>
                <Body style={{ width: 48, fontWeight: '600' }}>{dayName(d)}</Body>
                {h ? (
                  <Row style={{ flex: 1, gap: space.sm }}>
                    <Pressable onPress={() => setPick({ day: d, field: 'opens' })} style={timeBox}>
                      <Body style={{ fontVariant: ['tabular-nums'] }}>{h.opens.slice(0, 5)}</Body>
                    </Pressable>
                    <Small>–</Small>
                    <Pressable onPress={() => setPick({ day: d, field: 'closes' })} style={timeBox}>
                      <Body style={{ fontVariant: ['tabular-nums'] }}>{h.closes.slice(0, 5)}</Body>
                    </Pressable>
                  </Row>
                ) : (
                  <Small style={{ flex: 1 }}>{t('host.closed')}</Small>
                )}
                <Toggle value={!!h} onValueChange={(on) => setDay(d, on ? {} : null)} label={dayName(d)} />
              </Row>
            );
          })}
        </View>
      ) : null}
      {pick ? (
        <TimePicker
          visible
          value={toDate(value.hours.find((x) => x.weekday === pick.day)?.[pick.field] ?? '09:00')}
          onClose={() => setPick(null)}
          onPick={(d) => setDay(pick.day, { [pick.field]: hhmm(d) })}
        />
      ) : null}
    </View>
  );
}
