import { useRef, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Chip, Field, Row, Screen, Title } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { resizeToBase64 } from '@/lib/photo';
import { space } from '@/lib/theme';

const TYPES = ['damaged', 'missing_item', 'wrong_bag', 'host_behaviour', 'other'] as const;

export default function Report() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const [type, setType] = useState<(typeof TYPES)[number]>('damaged');
  const [desc, setDesc] = useState('');
  const [photos, setPhotos] = useState<{ uri: string; b64: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const rid = useRef(newRequestId());

  async function addPhoto() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (r.canceled || !r.assets[0]) return;
    const b64 = await resizeToBase64(r.assets[0].uri);
    setPhotos([...photos, { uri: r.assets[0].uri, b64 }].slice(0, 3));
  }

  async function submit() {
    setBusy(true);
    try {
      await callFn('report_problem', { booking_id: id, type, description: desc.trim(), photos: photos.map((p) => p.b64) }, { requestId: rid.current });
      setMsg({ text: t('report.sent'), ok: true });
      setTimeout(() => router.back(), 1500);
    } catch (e: any) {
      setMsg({ text: e.message, ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={[]} footer={<Button title={t('report.submit')} disabled={desc.trim().length < 3} loading={busy} onPress={submit} />}>
      <Stack.Screen options={{ title: t('report.title') }} />
      <Title>{t('report.title')}</Title>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.lg }}>
        {TYPES.map((x) => (
          <Chip key={x} label={t(`report.${x}`)} selected={type === x} onPress={() => setType(x)} />
        ))}
      </Row>
      <Field label={t('report.description')} value={desc} onChangeText={setDesc} multiline style={{ minHeight: 120 }} maxLength={2000} />
      <Row style={{ flexWrap: 'wrap', marginBottom: space.md }}>
        {photos.map((p) => (
          <Image key={p.uri} source={{ uri: p.uri }} style={{ width: 90, height: 90, borderRadius: 8 }} />
        ))}
      </Row>
      {photos.length < 3 ? <Button title={t('report.addPhoto')} variant="secondary" onPress={addPhoto} /> : null}
      {msg ? <Banner text={msg.text} tone={msg.ok ? 'success' : 'danger'} /> : null}
    </Screen>
  );
}
