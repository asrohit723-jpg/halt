import { useTranslation } from 'react-i18next';

import { Button, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { switchMode } from '@/lib/mode';

export default function MySpot() {
  const { t } = useTranslation();
  const { session } = useAuth();
  return (
    <Screen>
      <Title>{t('tabs.mySpot')}</Title>
      <Button title={t('host.switchToTraveller')} variant="secondary" onPress={() => switchMode(session?.user.id, 'traveller')} />
    </Screen>
  );
}
