// Plan sheet: opened from Home's search pill. Describe the day in one sentence (any language) or fill
// in the fields; Halt works out the collect-by time and shows spots on the way.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import ManualForm from '@/components/ManualForm';
import { Banner, Button, ErrorState, IconButton, ListGroup, ListRow, ProgressLine, Screen, Segmented } from '@/components/ui';
import { usePlanner, type PlanFields } from '@/lib/planner';
import { useApp } from '@/lib/store';
import { colors, radius, space, type } from '@/lib/theme';

export default function PlanSheet() {
  const { t } = useTranslation();
  const draft = useApp((s) => s.draft);
  const planner = usePlanner();
  const [mode, setMode] = useState<'describe' | 'fill'>('describe');
  const [sentence, setSentence] = useState(draft.sentence ?? '');
  const [focused, setFocused] = useState(false);
  const ideas = [
    { icon: 'airplane-outline' as const, text: t('home.example1') },
    { icon: 'train-outline' as const, text: t('home.example2') },
    { icon: 'bus-outline' as const, text: t('home.example3') },
  ];

  async function find(fields?: PlanFields) {
    // A follow-up question is answered by adding to the same sentence.
    const res = await planner.run(fields ? undefined : sentence.trim(), fields);
    if (res) router.replace('/plan/results');
  }

  return (
    <Screen
      edges={[]}
      footer={
        mode === 'describe' ? (
          <Button title={t('home.find')} icon="search" loading={planner.busy} disabled={!sentence.trim()} onPress={() => find()} testID="find-spots" />
        ) : undefined
      }>
      <View style={styles.top}>
        <Text style={[type.title, { flex: 1, marginBottom: 0 }]}>{t('explore.planTitle')}</Text>
        <IconButton icon="close" label={t('common.close')} onPress={() => router.back()} />
      </View>
      <Text style={[type.small, { marginBottom: space.lg }]}>{t('explore.planSub')}</Text>
      <Segmented
        items={[
          { key: 'describe', label: t('explore.describe') },
          { key: 'fill', label: t('explore.fillIn') },
        ]}
        value={mode}
        onChange={setMode}
      />

      {mode === 'describe' ? (
        <>
          <View style={[styles.box, focused && { borderColor: colors.ink, backgroundColor: colors.bg }]}>
            <Ionicons name="sparkles" size={20} color={colors.accent} style={{ marginTop: 3 }} />
            <TextInput
              value={sentence}
              onChangeText={setSentence}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={t('home.placeholder')}
              placeholderTextColor={colors.faint}
              multiline
              autoFocus
              textAlignVertical="top"
              returnKeyType="done"
              submitBehavior="blurAndSubmit" // one sentence: Return closes the keyboard instead of adding a line
              onSubmitEditing={() => sentence.trim() && find()}
              accessibilityLabel={t('explore.planTitle')}
              style={styles.input}
            />
            {sentence ? (
              <Pressable onPress={() => setSentence('')} accessibilityLabel={t('common.close')} hitSlop={10}>
                <Ionicons name="close-circle" size={20} color={colors.faint} />
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.hint}>{t('home.anyLanguage')}</Text>

          {planner.question ? (
            <Banner
              tone="info"
              icon="chatbubble-ellipses"
              text={planner.question.question ?? (planner.question.missing.includes('departure_place') ? t('home.askWhere') : t('home.askWhen'))}
            />
          ) : null}
          {planner.busy ? <ProgressLine text={planner.phase === 'reading' ? t('home.reading') : t('home.finding')} /> : null}
          {planner.error ? <ErrorState error={planner.error} /> : null}

          <ListGroup title={t('explore.ideas')}>
            {ideas.map((i) => (
              <ListRow key={i.text} icon={i.icon} title={i.text} onPress={() => setSentence(i.text)} right={<Ionicons name="arrow-up-outline" size={16} color={colors.faint} style={{ transform: [{ rotate: '-45deg' }] }} />} />
            ))}
          </ListGroup>
        </>
      ) : (
        <View style={{ marginTop: space.lg }}>
          {planner.error ? <ErrorState error={planner.error} /> : null}
          <ManualForm busy={planner.busy} onSubmit={(f) => find(f)} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm, marginBottom: space.xs },
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, minHeight: 110, fontSize: 18, lineHeight: 26, color: colors.text, padding: 0 },
  hint: { fontSize: 12, color: colors.faint, marginTop: space.sm, marginLeft: space.xs },
});
