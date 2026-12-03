import { useTranslation } from 'react-i18next';

import { Screen, Title } from '@/components/ui';

export default function Placeholder() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Title>{t('earnings.title')}</Title>
    </Screen>
  );
}
