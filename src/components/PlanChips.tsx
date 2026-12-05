// The five chips the AI fills from the sentence. Each one is tappable to correct;
// a correction re-plans from the fields (no new AI call for understanding).
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text } from '@/lib/text';
import { useTranslation } from 'react-i18next';

import { confirmAsync } from '@/lib/confirm';
import { durationMin, time } from '@/lib/format';
import { fieldsFromPlan, type PlanFields, type PlanResult } from '@/lib/planner';
import { colors, radius, space } from '@/lib/theme';
import PlaceSearch from './PlaceSearch';
import TimePicker from './TimePicker';
import { Banner, Body, Button, Chip, InfoChip, KeyboardRoom, Row, Small, Stepper } from './ui';

const TRANSPORTS = ['domestic_flight', 'international_flight', 'train', 'bus', 'other'];

function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' }} onPress={onClose} />
      <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, paddingBottom: space.xxl, gap: space.md }}>
        <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center', gap: space.md }}>{children}</View>
        <KeyboardRoom />
      </View>
    </Modal>
  );
}

export default function PlanChips({ plan, onReplan }: { plan: PlanResult; onReplan: (f: PlanFields) => void }) {
  const { t } = useTranslation();
  const tz = plan.market.timezone;
  const p = plan.parsed;
  const [open, setOpen] = useState<null | 'from' | 'dep' | 'depTime' | 'collect' | 'collectTime' | 'bags' | 'stops' | 'addStop'>(null);
  const [bags, setBags] = useState(p.bags);
  const [stops, setStops] = useState(p.stops);
  const collectBy = new Date(plan.breakdown.collect_by);
  const computed = collectBy;

  const replan = (patch: PlanFields) => onReplan(fieldsFromPlan(plan, patch));
  const b = plan.breakdown;

  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ flexWrap: 'wrap' }}>
        <InfoChip label={t('home.leavingFrom')} value={p.departure.name} onPress={() => setOpen('from')} />
        <InfoChip
          label={t('home.departure')}
          value={`${time(p.departure_at, tz)} · ${t(`transport.${p.transport}`)}`}
          onPress={() => setOpen('dep')}
          highlight={p.rolled_tomorrow}
        />
        <InfoChip label={t('home.collectBy')} value={time(b.collect_by, tz)} onPress={() => setOpen('collect')} />
        <InfoChip label={t('home.bags')} value={String(p.bags)} onPress={() => setOpen('bags')} />
        <InfoChip label={t('home.stops')} value={p.stops.map((s) => s.name).join(' → ') || '—'} onPress={() => setOpen('stops')} />
      </Row>
      {p.rolled_tomorrow ? <Banner text={t('home.tomorrowNote')} tone="warning" /> : null}

      <PlaceSearch
        visible={open === 'from'}
        title={t('home.leavingFrom')}
        placeholder={t('home.departurePlaceholder')}
        bias={p.departure}
        onClose={() => setOpen(null)}
        onPick={(h) => replan({ departure: { name: h.name, lat: h.lat, lng: h.lng } })}
      />

      <Sheet visible={open === 'dep'} onClose={() => setOpen(null)}>
        <Body style={{ fontWeight: '700' }}>{t('home.departure')}</Body>
        <Row style={{ flexWrap: 'wrap' }}>
          {TRANSPORTS.map((tr) => (
            <Chip
              key={tr}
              label={t(`transport.${tr}`)}
              selected={p.transport === tr}
              onPress={() => {
                setOpen(null);
                replan({ transport: tr });
              }}
            />
          ))}
        </Row>
        <Button title={`${time(p.departure_at, tz)} — ${t('common.next')}`} variant="secondary" onPress={() => setOpen('depTime')} />
      </Sheet>
      <TimePicker
        visible={open === 'depTime'}
        value={new Date(p.departure_at)}
        min={new Date()}
        onClose={() => setOpen(null)}
        onPick={(d) => replan({ departure_at: d.toISOString() })}
      />

      <Sheet visible={open === 'collect'} onClose={() => setOpen(null)}>
        <Body style={{ fontWeight: '700' }}>
          {t('home.collectBy')}: {time(b.collect_by, tz)}
        </Body>
        <Body muted>
          {t('home.breakdown', {
            departure: time(b.departure_at, tz),
            buffer: durationMin(b.buffer_min),
            travel: durationMin(b.travel_min),
            place: b.place,
            margin: durationMin(b.margin_min),
          })}
        </Body>
        <Button title={t('home.collectBy')} variant="secondary" onPress={() => setOpen('collectTime')} />
      </Sheet>
      <TimePicker
        visible={open === 'collectTime'}
        value={collectBy}
        min={new Date()}
        onClose={() => setOpen(null)}
        onPick={async (d) => {
          if (d > computed && !(await confirmAsync(t('home.collectLaterWarning')))) return;
          replan({ collect_by: d.toISOString() });
        }}
      />

      <Sheet visible={open === 'bags'} onClose={() => setOpen(null)}>
        <Stepper label={t('home.bags')} value={bags} min={1} max={20} onChange={setBags} />
        <Button
          title={t('common.done')}
          onPress={() => {
            setOpen(null);
            if (bags !== p.bags) replan({ bags });
          }}
        />
      </Sheet>

      <Sheet visible={open === 'stops'} onClose={() => setOpen(null)}>
        <Body style={{ fontWeight: '700' }}>{t('home.stops')}</Body>
        {stops.map((s, i) => (
          <Row key={`${s.name}-${i}`} style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 17, color: colors.text, flex: 1 }}>
              {i + 1}. {s.name}
            </Text>
            <Button title="✕" variant="ghost" style={{ width: 56 }} onPress={() => setStops(stops.filter((_, j) => j !== i))} />
          </Row>
        ))}
        {!stops.length ? <Small>—</Small> : null}
        <Button title={t('home.addStop')} variant="secondary" onPress={() => setOpen('addStop')} />
        <Button
          title={t('common.done')}
          onPress={() => {
            setOpen(null);
            replan({ stops });
          }}
        />
      </Sheet>
      <PlaceSearch
        visible={open === 'addStop'}
        title={t('home.addStop')}
        placeholder={t('home.stopPlaceholder')}
        bias={p.departure}
        onClose={() => setOpen('stops')}
        onPick={(h) => setStops([...stops, { name: h.name, lat: h.lat, lng: h.lng }])}
      />
    </View>
  );
}
