import { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Chip, Field, Row, Screen, Title } from '@/components/ui';
import i18n from '@/i18n';
import { callFn, newRequestId } from '@/lib/api';
import { useBooking } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

const TAGS = ['friendly', 'careful', 'easy_to_find', 'great_food', 'closed_early', 'refused_bag', 'kept_waiting', 'hard_to_find'];

export default function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const b = useBooking(id).data;
  const qc = useQueryClient();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const rid = useRef(newRequestId());

  async function submit() {
    setBusy(true);
    try {
      await callFn('submit_review', { booking_id: id, stars, tags, comment: comment.trim() || undefined, language: i18n.language.slice(0, 2) }, { requestId: rid.current });
      setMsg({ text: t('review.thanks'), ok: true });
      qc.invalidateQueries({ queryKey: ['booking', id] });
      setTimeout(() => router.back(), 900);
    } catch (e: any) {
      setMsg({ text: e.message, ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={[]} footer={<Button title={t('review.submit')} disabled={!stars} loading={busy} onPress={submit} />}>
      <Stack.Screen options={{ title: t('booking.review') }} />
      <Title>{t('review.title', { spot: b?.spots.name ?? '' })}</Title>
      <Row style={{ justifyContent: 'center', marginVertical: space.lg }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => setStars(n)} accessibilityLabel={`${n}`} style={{ padding: 6 }}>
            <Text style={{ fontSize: 44, color: n <= stars ? '#E8A400' : colors.border }}>★</Text>
          </Pressable>
        ))}
      </Row>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.lg }}>
        {TAGS.map((tag) => (
          <Chip key={tag} label={t(`tags.${tag}`)} selected={tags.includes(tag)} onPress={() => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag])} />
        ))}
      </Row>
      <Field value={comment} onChangeText={setComment} placeholder={t('review.comment')} multiline style={{ minHeight: 100 }} maxLength={1000} />
      {msg ? <Banner text={msg.text} tone={msg.ok ? 'success' : 'danger'} /> : null}
    </Screen>
  );
}
