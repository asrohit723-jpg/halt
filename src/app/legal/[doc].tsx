import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Markdown } from '@/components/Markdown';
import { Screen } from '@/components/ui';
import { PRIVACY, TERMS } from '@/content/policies';

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const { t } = useTranslation();
  const isPrivacy = doc === 'privacy';
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: isPrivacy ? t('auth.privacy') : t('auth.terms') }} />
      <Markdown text={isPrivacy ? PRIVACY : TERMS} />
    </Screen>
  );
}
