import { createElement, useState } from 'react';
import { Modal, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from './ui';
import { colors, radius, space } from '@/lib/theme';
import type { TimePickerProps } from './TimePicker';

const pad = (n: number) => String(n).padStart(2, '0');

export default function TimePicker({ visible, value, min, onPick, onClose }: TimePickerProps) {
  const { t } = useTranslation();
  const hhmm = `${pad(value.getHours())}:${pad(value.getMinutes())}`;
  const [v, setV] = useState(hhmm);
  const [seen, setSeen] = useState({ at: value.getTime(), visible });
  if (seen.at !== value.getTime() || seen.visible !== visible) {
    setSeen({ at: value.getTime(), visible });
    setV(hhmm);
  }
  function done() {
    const [h, m] = v.split(':').map(Number);
    const d = new Date(value);
    d.setHours(h, m, 0, 0);
    onPick(min && d < min ? new Date(d.getTime() + 86_400_000) : d);
    onClose();
  }
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.3)', padding: space.lg }}>
        <View style={{ backgroundColor: colors.bg, borderRadius: radius.lg, padding: space.lg, gap: space.md, width: '100%', maxWidth: 360 }}>
          {createElement('input', {
            type: 'time',
            value: v,
            onChange: (e: any) => setV(e.target.value),
            style: { fontSize: 28, padding: 12, borderRadius: 12, border: `1px solid ${colors.border}` },
          })}
          <Button title={t('common.done')} onPress={done} />
          <Button title={t('common.cancel')} variant="ghost" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
