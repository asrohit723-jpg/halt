// Store switcher for hosts with more than one store: a pill (photo, name, chevron) that opens a bottom
// sheet listing every store with its status and open guests, plus "Add another store".
// With exactly one store it is just a name line (nothing to switch), with none it renders nothing.
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import Glass from '@/components/Glass';
import { Chip, Small, SpotPhoto } from '@/components/ui';
import { useHostSpot, useHostSpotGuests, useHostSpots, useSelectedSpotId, type HostSpotItem } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { colors, radius, shadow, space, type, type Tone } from '@/lib/theme';

/** Chip label and tone for a store's status. */
export function spotStatus(status: string, t: (k: string) => string): { label: string; tone: Tone } {
  if (status === 'approved') return { label: t('hostStores.live'), tone: 'success' };
  if (status === 'suspended') return { label: t('hostStores.paused'), tone: 'danger' };
  return { label: t('hostStores.underReview'), tone: 'warning' };
}

export default function StoreSwitcher() {
  const { t } = useTranslation();
  const spots = useHostSpots().data ?? [];
  const selectedId = useSelectedSpotId();
  const urls = useHostSpot().data?.urls;
  const guests = useHostSpotGuests(spots.map((s) => s.id)).data ?? {};
  const setId = useApp((s) => s.setHostSpotId);
  const [open, setOpen] = useState(false);
  const current = spots.find((s) => s.id === selectedId);
  if (!current) return null;
  const multi = spots.length > 1;
  const photo = (s: HostSpotItem) => (s.id === current.id && s.storefront_photo ? urls?.[s.storefront_photo] : null);

  const pill = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6, paddingLeft: 6, paddingRight: multi ? space.md : space.lg }}>
      <SpotPhoto uri={photo(current)} seed={current.id} spotType={current.type} height={30} style={{ width: 30, borderRadius: 15 }} />
      <Text style={[type.body, { fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>
        {current.name}
      </Text>
      {multi ? <Ionicons name="chevron-down" size={16} color={colors.muted} /> : null}
    </View>
  );

  return (
    <>
      <View style={{ flexDirection: 'row', marginBottom: space.lg }}>
        {multi ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('hostStores.switch')} onPress={() => setOpen(true)} style={({ pressed }) => [{ maxWidth: '100%', opacity: pressed ? 0.7 : 1 }]}>
            <Glass interactive style={{ borderRadius: radius.pill, maxWidth: '100%' }}>
              {pill}
            </Glass>
          </Pressable>
        ) : (
          <View style={{ maxWidth: '100%' }}>{pill}</View>
        )}
      </View>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable accessibilityLabel={t('common.cancel')} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' }} onPress={() => setOpen(false)} />
          <View style={[{ backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingTop: space.lg, paddingBottom: space.xxl, maxHeight: '75%' }, shadow]}>
            <Text style={[type.h2, { paddingHorizontal: space.xl, marginBottom: space.md }]}>{t('hostStores.yourStores')}</Text>
            <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg }}>
              {spots.map((s) => {
                const st = spotStatus(s.status, t);
                const selected = s.id === current.id;
                const n = guests[s.id];
                return (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setId(s.id);
                      setOpen(false);
                    }}
                    style={({ pressed }) => [
                      { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: selected ? 1.5 : 1, borderColor: selected ? colors.accent : colors.border, marginBottom: space.sm },
                      pressed && { backgroundColor: colors.surface },
                    ]}>
                    <SpotPhoto uri={photo(s)} seed={s.id} spotType={s.type} height={52} style={{ width: 52 }} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[type.body, { fontWeight: '700' }]} numberOfLines={1}>
                        {s.name}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
                        <Chip label={st.label} tone={st.tone} />
                        {s.status === 'approved' && n != null ? <Small>{t('hostStores.guests', { count: n })}</Small> : null}
                      </View>
                    </View>
                    {selected ? <Ionicons name="checkmark-circle" size={22} color={colors.accent} /> : null}
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setOpen(false);
                  router.push('/host/onboarding');
                }}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md }, pressed && { opacity: 0.6 }]}>
                <View style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="add" size={26} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{t('hostStores.addStore')}</Text>
                  <Small>{t('hostStores.addStoreSub')}</Small>
                </View>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}
