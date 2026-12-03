import { Alert, Platform } from 'react-native';

import i18n from '@/i18n';

/** Confirmation dialog (only used for cancel, reject, close-with-bags and delete account). */
export function confirmAsync(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert('', message, [
      { text: i18n.t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: i18n.t('common.confirm'), style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}
