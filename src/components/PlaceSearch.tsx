import { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { Text } from '@/lib/text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { autocomplete, type PlaceHit } from '@/lib/maps';
import { colors, MIN_TAP, space } from '@/lib/theme';
import { Button, Field, KeyboardRoom, Small } from './ui';

/** Full-screen place search (Places autocomplete, or OpenStreetMap without a Google key). */
export default function PlaceSearch({
  visible,
  title,
  placeholder,
  bias,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  placeholder?: string;
  bias?: { lat: number; lng: number };
  onPick: (p: PlaceHit) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [busy, setBusy] = useState(false);
  // Clear the search when the sheet closes.
  const [wasVisible, setWasVisible] = useState(visible);
  if (wasVisible !== visible) {
    setWasVisible(visible);
    if (!visible) {
      setQ('');
      setHits([]);
    }
  }
  useEffect(() => {
    const id = setTimeout(async () => {
      if (q.trim().length < 2) return setHits([]);
      setBusy(true);
      setHits(await autocomplete(q, bias));
      setBusy(false);
    }, 300);
    return () => clearTimeout(id);
  }, [q, bias]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ padding: space.lg, flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <Text style={{ fontSize: 22, fontWeight: '700', marginBottom: space.md, color: colors.text }}>{title}</Text>
          <Field value={q} onChangeText={setQ} placeholder={placeholder} autoFocus autoCorrect={false} />
          {busy ? <Small>{t('common.loading')}</Small> : null}
          <FlatList
            data={hits}
            keyExtractor={(h, i) => `${h.lat},${h.lng},${i}`}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onPick(item);
                  onClose();
                }}
                style={{ minHeight: MIN_TAP + 8, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <Text style={{ fontSize: 17, fontWeight: '600', color: colors.text }}>{item.name}</Text>
                {item.detail ? <Small>{item.detail}</Small> : null}
              </Pressable>
            )}
          />
          <Button title={t('common.close')} variant="secondary" onPress={onClose} />
          <KeyboardRoom />
        </View>
      </SafeAreaView>
    </Modal>
  );
}
