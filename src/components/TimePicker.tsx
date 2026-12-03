// Time picker: iOS spinner in a sheet, Android system dialog. Picks a time on the given date
// (rolls to the next day if the chosen time is earlier than `min`).
import { useEffect, useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';

import { Button } from './ui';
import { colors, radius, space } from '@/lib/theme';

export interface TimePickerProps {
  visible: boolean;
  value: Date;
  min?: Date;
  onPick: (d: Date) => void;
  onClose: () => void;
}

function roll(d: Date, min?: Date) {
  if (min && d < min) return new Date(d.getTime() + 86_400_000);
  return d;
}

export default function TimePicker({ visible, value, min, onPick, onClose }: TimePickerProps) {
  const { t } = useTranslation();
  const [v, setV] = useState(value);
  // Reset the draft to `value` whenever the picker opens or the value changes (React's "adjust state on prop change").
  const [seen, setSeen] = useState({ at: value.getTime(), visible });
  if (seen.at !== value.getTime() || seen.visible !== visible) {
    setSeen({ at: value.getTime(), visible });
    setV(value);
  }

  useEffect(() => {
    if (Platform.OS === 'android' && visible) {
      DateTimePickerAndroid.open({
        value,
        mode: 'time',
        onChange: (e, d) => {
          if (e.type === 'set' && d) onPick(roll(d, min));
          onClose();
        },
      });
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  if (Platform.OS === 'android') return null;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' }}>
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, paddingBottom: space.xxl, gap: space.md }}>
          <DateTimePicker value={v} mode="time" display="spinner" onChange={(_, d) => d && setV(d)} />
          <Button title={t('common.done')} onPress={() => { onPick(roll(v, min)); onClose(); }} />
          <Button title={t('common.cancel')} variant="ghost" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
