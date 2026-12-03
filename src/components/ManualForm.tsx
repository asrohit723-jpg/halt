// "Fill in manually": the five fields as a plain form (also the fallback when the AI is down).
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { time } from '@/lib/format';
import type { PlanFields, PlanPlace } from '@/lib/planner';
import { space } from '@/lib/theme';
import PlaceSearch from './PlaceSearch';
import TimePicker from './TimePicker';
import { Body, Button, Chip, InfoChip, Row, Stepper } from './ui';

const TRANSPORTS = ['domestic_flight', 'international_flight', 'train', 'bus', 'other'];

export default function ManualForm({ onSubmit, busy }: { onSubmit: (f: PlanFields) => void; busy: boolean }) {
  const { t } = useTranslation();
  const [departure, setDeparture] = useState<PlanPlace | null>(null);
  const [at, setAt] = useState<Date>(() => new Date(Date.now() + 6 * 3_600_000));
  const [transport, setTransport] = useState('domestic_flight');
  const [bags, setBags] = useState(1);
  const [stops, setStops] = useState<PlanPlace[]>([]);
  const [open, setOpen] = useState<null | 'from' | 'time' | 'stop'>(null);

  return (
    <View style={{ gap: space.md }}>
      <InfoChip label={t('home.leavingFrom')} value={departure?.name ?? t('home.departurePlaceholder')} onPress={() => setOpen('from')} />
      <InfoChip label={t('home.departure')} value={time(at)} onPress={() => setOpen('time')} />
      <Row style={{ flexWrap: 'wrap' }}>
        {TRANSPORTS.map((tr) => (
          <Chip key={tr} label={t(`transport.${tr}`)} selected={transport === tr} onPress={() => setTransport(tr)} />
        ))}
      </Row>
      <Stepper label={t('home.bags')} value={bags} min={1} max={20} onChange={setBags} />
      <Body style={{ fontWeight: '600' }}>{t('home.stops')}</Body>
      {stops.map((s, i) => (
        <Row key={`${s.name}-${i}`}>
          <Body style={{ flex: 1 }}>
            {i + 1}. {s.name}
          </Body>
          <Button title="✕" variant="ghost" style={{ width: 56 }} onPress={() => setStops(stops.filter((_, j) => j !== i))} />
        </Row>
      ))}
      <Button title={t('home.addStop')} variant="secondary" onPress={() => setOpen('stop')} />
      <Button
        title={t('home.find')}
        loading={busy}
        disabled={!departure}
        onPress={() =>
          departure &&
          onSubmit({ departure, departure_at: at.toISOString(), transport, bags, stops })
        }
      />
      <PlaceSearch
        visible={open === 'from'}
        title={t('home.leavingFrom')}
        placeholder={t('home.departurePlaceholder')}
        onClose={() => setOpen(null)}
        onPick={(h) => setDeparture({ name: h.name, lat: h.lat, lng: h.lng })}
      />
      <PlaceSearch
        visible={open === 'stop'}
        title={t('home.addStop')}
        placeholder={t('home.stopPlaceholder')}
        bias={departure ?? undefined}
        onClose={() => setOpen(null)}
        onPick={(h) => setStops([...stops, { name: h.name, lat: h.lat, lng: h.lng }])}
      />
      <TimePicker visible={open === 'time'} value={at} min={new Date()} onClose={() => setOpen(null)} onPick={setAt} />
    </View>
  );
}
