import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { colors, radius, shadow, space } from '@/lib/theme';

type UpdatesModule = typeof import('expo-updates');

/**
 * Loaded only when the installed app contains the native part. A JavaScript update must never crash an
 * older build made before expo-updates was added (it would throw "Cannot find native module").
 */
const Updates: UpdatesModule | null =
  Platform.OS !== 'web' && requireOptionalNativeModule('ExpoUpdates')
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-updates') as UpdatesModule)
    : null;

/**
 * Over-the-air updates (Expo Update). An installed iPhone build checks for new JavaScript when it opens
 * and whenever it comes back to the foreground; once a new version is downloaded a bar offers a restart.
 * Profile → App version checks on demand. Off in development (Metro serves the code) and on the web.
 */
export const updatesEnabled = !__DEV__ && !!Updates?.isEnabled;

const CHECK_EVERY_MS = 60_000;

export type CheckResult = 'ready' | 'latest' | 'off';

/** Check the update server and download a new version if there is one. */
export async function checkForAppUpdate(): Promise<CheckResult> {
  if (!updatesEnabled || !Updates) return 'off';
  const r = await Updates.checkForUpdateAsync();
  if (!r.isAvailable) return 'latest';
  await Updates.fetchUpdateAsync();
  return 'ready';
}

export async function restartApp() {
  await Updates?.reloadAsync();
}

/** "1.0.0 · updated 4 Dec, 15:20" or "1.0.0 · built-in". */
export function appVersionLabel(t: (k: string, o?: any) => string): string {
  const v = Constants.expoConfig?.version ?? '1.0.0';
  if (!updatesEnabled || !Updates) return `${v} · ${t('updates.dev')}`;
  if (Updates.isEmbeddedLaunch || !Updates.createdAt) return `${v} · ${t('updates.builtIn')}`;
  const d = Updates.createdAt;
  return `${v} · ${t('updates.updatedAt', { date: d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}`;
}

/** Mounted once at the root; renders nothing unless updates are on. */
export function UpdateWatcher() {
  return updatesEnabled ? <UpdateBar /> : null;
}

function UpdateBar() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isUpdatePending } = Updates!.useUpdates(); // only mounted when updatesEnabled
  const [hidden, setHidden] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    const check = () => {
      if (Date.now() - last.current < CHECK_EVERY_MS) return;
      last.current = Date.now();
      checkForAppUpdate().catch(() => {}); // offline or server error: try again next time
    };
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);

  if (!isUpdatePending || hidden) return null;
  return (
    <View
      style={[
        {
          position: 'absolute',
          top: insets.top + space.sm,
          left: space.lg,
          right: space.lg,
          backgroundColor: colors.ink,
          borderRadius: radius.md,
          padding: space.md,
          paddingLeft: space.lg,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          zIndex: 1000,
        },
        shadow,
      ]}
      accessibilityRole="alert">
      <Ionicons name="sparkles" size={18} color="#fff" />
      <Text style={{ color: '#fff', flex: 1, fontSize: 14, fontWeight: '600' }}>{t('updates.ready')}</Text>
      <Pressable onPress={() => setHidden(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('updates.later')}>
        <Text style={{ color: '#fff', opacity: 0.7, fontSize: 14 }}>{t('updates.later')}</Text>
      </Pressable>
      <Pressable
        onPress={restartApp}
        accessibilityRole="button"
        style={{ backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: 8 }}>
        <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>{t('updates.restart')}</Text>
      </Pressable>
    </View>
  );
}
