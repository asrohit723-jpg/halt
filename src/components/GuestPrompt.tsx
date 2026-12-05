import { View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { colors, space, type } from '@/lib/theme';
import { Button } from './ui';

/** Shown to guests where an account is needed (bookings, profile, paying). `next` is where sign-in returns to. */
export default function GuestPrompt({ icon, title, text, next }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string; next?: string }) {
  const { t } = useTranslation();
  return (
    <View style={{ alignItems: 'center', paddingTop: space.xxxl, paddingHorizontal: space.lg, gap: space.md }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={34} color={colors.accent} />
      </View>
      <Text style={[type.h2, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.body, { textAlign: 'center', color: colors.muted, marginBottom: space.md }]}>{text}</Text>
      <Button title={t('explore.signInCta')} icon="person-circle-outline" onPress={() => router.push({ pathname: '/sign-in', params: next ? { next } : {} })} style={{ alignSelf: 'stretch' }} testID="guest-sign-in" />
    </View>
  );
}
