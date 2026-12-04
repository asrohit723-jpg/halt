import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import ManualForm from '@/components/ManualForm';
import PreviewBanner from '@/components/PreviewBanner';
import { Banner, ErrorState, Feature, LinkText, ProgressLine, Row, Screen, Section, SpotPhoto, StatusChip } from '@/components/ui';
import { time } from '@/lib/format';
import { usePlanner, type PlanFields } from '@/lib/planner';
import { useProfile } from '@/lib/auth';
import { useMyBookings, useWallet } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { colors, radius, shadow, space, type } from '@/lib/theme';
import { useNow } from '@/lib/useNow';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed', 'rejected'];

export default function Home() {
  const { t } = useTranslation();
  const draft = useApp((s) => s.draft);
  const [sentence, setSentence] = useState(draft.sentence);
  const [manual, setManual] = useState(false);
  const planner = usePlanner();
  const bookings = useMyBookings();
  const wallet = useWallet();
  const profile = useProfile();
  const now = useNow();
  const active = (bookings.data ?? []).find(
    (b) => ACTIVE.includes(b.status) && (b.status !== 'rejected' || now - Date.parse(b.drop_at) < 6 * 3_600_000),
  );
  const coins = wallet.data?.coins ?? 0;
  const examples = [t('home.example1'), t('home.example2'), t('home.example3')];

  async function find(fields?: PlanFields) {
    // A follow-up question is answered by adding to the same sentence box.
    const res = await planner.run(fields ? undefined : sentence.trim(), fields);
    if (res) router.push('/plan/results');
  }

  return (
    <Screen
      footer={manual ? undefined : <BigFind busy={planner.busy} disabled={!sentence.trim()} onPress={() => find()} label={t('home.find')} />}>
      <PreviewBanner />
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
        <Text style={[type.small, { fontWeight: '600', color: colors.text }]}>
          {profile.data?.name ? t('home.hi', { name: profile.data.name }) : 'Halt'}
        </Text>
        {wallet.data ? (
          <Pressable onPress={() => router.push('/credits')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Ionicons name="logo-bitcoin" size={16} color={colors.accent} />
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{t('wallet.coins', { count: coins })}</Text>
          </Pressable>
        ) : null}
      </Row>

      <Text style={[type.hero, { marginBottom: space.lg }]}>{t('home.heading')}</Text>

      {manual ? (
        <View style={[{ borderRadius: radius.xl, padding: space.xl, backgroundColor: colors.bg }, shadow]}>
          <ManualForm busy={planner.busy} onSubmit={(f) => find(f)} />
          <LinkText title={t('home.useSentence')} onPress={() => setManual(false)} />
        </View>
      ) : (
        <>
          <View style={[{ borderRadius: radius.xl, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border }, shadow]}>
            <Row style={{ alignItems: 'flex-start', padding: space.lg, gap: space.md }}>
              <Ionicons name="sparkles" size={22} color={colors.accent} style={{ marginTop: 4 }} />
              <TextInput
                value={sentence}
                onChangeText={setSentence}
                placeholder={t('home.placeholder')}
                placeholderTextColor={colors.faint}
                multiline
                textAlignVertical="top"
                returnKeyType="done"
                submitBehavior="blurAndSubmit" // one sentence: Return closes the keyboard instead of adding a line
                accessibilityLabel={t('home.heading')}
                style={{ flex: 1, minHeight: 120, fontSize: 18, lineHeight: 26, color: colors.text, padding: 0, outlineStyle: 'none' } as any}
              />
              {sentence ? (
                <Pressable onPress={() => setSentence('')} accessibilityLabel={t('common.close')} hitSlop={10}>
                  <Ionicons name="close-circle" size={22} color={colors.faint} />
                </Pressable>
              ) : null}
            </Row>
            <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
              <LinkText title={t('home.manual')} onPress={() => setManual(true)} />
            </View>
          </View>

          {planner.question ? (
            <View style={{ marginTop: space.md }}>
              <Banner
                tone="info"
                icon="chatbubble-ellipses"
                text={planner.question.question ?? (planner.question.missing.includes('departure_place') ? t('home.askWhere') : t('home.askWhen'))}
              />
            </View>
          ) : null}
          {planner.busy ? <ProgressLine text={planner.phase === 'reading' ? t('home.reading') : t('home.finding')} /> : null}
          {planner.error ? <ErrorState error={planner.error} /> : null}

          <Text style={[type.small, { marginTop: space.xl, marginBottom: space.sm, fontWeight: '600', color: colors.text }]}>{t('home.tryTitle')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {examples.map((ex) => (
              <Pressable
                key={ex}
                onPress={() => setSentence(ex)}
                style={({ pressed }) => [{ width: 230, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md, backgroundColor: pressed ? colors.surface : colors.bg }]}>
                <Text style={[type.small, { color: colors.text }]} numberOfLines={3}>
                  {ex}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}

      {active ? (
        <Section title={t('home.activeBooking')}>
          <Pressable onPress={() => router.push(`/booking/${active.id}`)} accessibilityRole="button" style={[{ borderRadius: radius.lg, backgroundColor: colors.bg, overflow: 'hidden' }, shadow]}>
            <Row style={{ alignItems: 'stretch', gap: 0 }}>
              <SpotPhoto spotType={active.spots.type} height={112} rounded={false} style={{ width: 112 }} />
              <View style={{ flex: 1, padding: space.lg, gap: 4 }}>
                <Text style={type.h3} numberOfLines={1}>
                  {active.spots.name}
                </Text>
                <Text style={type.small}>
                  {t('home.collectBy')} {time(active.collect_by, active.spots.timezone)} · {t('common.bags', { count: active.bag_count })}
                </Text>
                <StatusChip status={active.status} flagged={active.flagged} />
              </View>
            </Row>
          </Pressable>
        </Section>
      ) : null}

      <Section title={t('home.howTitle')}>
        <Feature icon="chatbox-ellipses-outline" title={t('home.how1Title')} subtitle={t('home.how1')} />
        <Feature icon="pricetag-outline" title={t('home.how2Title')} subtitle={t('home.how2')} />
        <Feature icon="key-outline" title={t('home.how3Title')} subtitle={t('home.how3')} />
      </Section>
    </Screen>
  );
}

function BigFind({ busy, disabled, onPress, label }: { busy: boolean; disabled: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      testID="find-spots"
      onPress={busy || disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      style={({ pressed }) => ({
        minHeight: 54,
        borderRadius: radius.sm,
        backgroundColor: pressed ? colors.accentPressed : colors.accent,
        opacity: disabled ? 0.4 : 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
      })}>
      <Ionicons name={busy ? 'hourglass-outline' : 'search'} size={20} color="#fff" />
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
