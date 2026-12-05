import { Pressable } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { usePreview } from '@/lib/preview';
import { colors, radius, space } from '@/lib/theme';

/** Shown on top of main screens while browsing sample data. */
export default function PreviewBanner() {
  const { t } = useTranslation();
  const on = usePreview((s) => s.on);
  const qc = useQueryClient();
  if (!on) return null;
  return (
    <Pressable
      onPress={() => {
        usePreview.getState().set(false);
        qc.clear();
        router.replace('/sign-in');
      }}
      accessibilityRole="button"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        backgroundColor: colors.surface,
        borderRadius: radius.pill,
        paddingHorizontal: space.md,
        paddingVertical: 8,
        marginBottom: space.md,
        alignSelf: 'flex-start',
      }}>
      <Ionicons name="eye-outline" size={16} color={colors.text} />
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{t('preview.banner')}</Text>
      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text, textDecorationLine: 'underline' }}>{t('preview.exit')}</Text>
    </Pressable>
  );
}
