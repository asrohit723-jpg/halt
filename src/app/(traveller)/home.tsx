import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import ManualForm from '@/components/ManualForm';
import { Banner, Body, Button, Card, ErrorState, LinkText, ProgressLine, Row, Screen, Small, StatusChip, Title } from '@/components/ui';
import { money, time } from '@/lib/format';
import { usePlanner, type PlanFields } from '@/lib/planner';
import { useCredits, useMyBookings } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { colors, radius, space } from '@/lib/theme';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed', 'rejected'];

export default function Home() {
  const { t } = useTranslation();
  const draft = useApp((s) => s.draft);
  const [sentence, setSentence] = useState(draft.sentence);
  const [manual, setManual] = useState(false);
  const planner = usePlanner();
  const bookings = useMyBookings();
  const credits = useCredits();
  const active = (bookings.data ?? []).find(
    (b) => ACTIVE.includes(b.status) && (b.status !== 'rejected' || Date.now() - Date.parse(b.drop_at) < 6 * 3_600_000),
  );
  const balance = (credits.data ?? []).filter((c) => c.amount > 0);

  async function find(fields?: PlanFields) {
    // A follow-up question is answered by adding to the same sentence box.
    const res = await planner.run(fields ? undefined : sentence.trim(), fields);
    if (res) router.push('/plan/results');
  }

  return (
    <Screen
      footer={
        manual ? undefined : (
          <Button title={t('home.find')} onPress={() => find()} loading={planner.busy} disabled={!sentence.trim()} testID="find-spots" />
        )
      }>
      {active ? (
        <Pressable onPress={() => router.push(`/booking/${active.id}`)} accessibilityRole="button">
          <Card style={{ borderColor: colors.accent, borderWidth: 2 }}>
            <Small>{t('home.activeBooking')}</Small>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <Body style={{ fontWeight: '700', fontSize: 20 }}>{active.spots.name}</Body>
              <StatusChip status={active.status} flagged={active.flagged} />
            </Row>
            <Body muted>
              {t('home.collectBy')}: {time(active.collect_by, active.spots.timezone)} · {t('common.bags', { count: active.bag_count })}
            </Body>
          </Card>
        </Pressable>
      ) : null}
      {balance.length ? <Small style={{ marginBottom: space.sm }}>{t('home.credits', { amount: balance.map((c) => money(c.amount, c.currency)).join(' · ') })}</Small> : null}

      <Title>{t('home.heading')}</Title>
      {manual ? (
        <>
          <ManualForm busy={planner.busy} onSubmit={(f) => find(f)} />
          <LinkText title={t('home.useSentence')} onPress={() => setManual(false)} />
        </>
      ) : (
        <>
          <TextInput
            value={sentence}
            onChangeText={setSentence}
            placeholder={t('home.placeholder')}
            placeholderTextColor={colors.muted}
            multiline
            textAlignVertical="top"
            accessibilityLabel={t('home.heading')}
            style={{
              minHeight: 150,
              borderWidth: 2,
              borderColor: colors.accent,
              borderRadius: radius.lg,
              padding: space.lg,
              fontSize: 19,
              lineHeight: 26,
              color: colors.text,
              backgroundColor: colors.bg,
            }}
          />
          {planner.question ? (
            <View style={{ marginTop: space.md }}>
              <Banner
                tone="info"
                text={
                  planner.question.question ??
                  (planner.question.missing.includes('departure_place') ? t('home.askWhere') : t('home.askWhen'))
                }
              />
            </View>
          ) : null}
          {planner.busy ? <ProgressLine text={planner.phase === 'reading' ? t('home.reading') : t('home.finding')} /> : null}
          {planner.error ? <ErrorState error={planner.error} /> : null}
          <LinkText title={t('home.manual')} onPress={() => setManual(true)} />
        </>
      )}
    </Screen>
  );
}
