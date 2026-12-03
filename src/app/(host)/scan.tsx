// Scan tab: opens the camera immediately. One scan decides check-in or release.
import { useState } from 'react';
import { Platform } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { QrScanner } from '@/components/HostCamera';
import PreviewBanner from '@/components/PreviewBanner';
import { Banner, Button, Field, Hero, ProgressLine, Screen, Small } from '@/components/ui';
import { ApiError, callFn } from '@/lib/api';
import { space } from '@/lib/theme';

export default function Scan() {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [active, setActive] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setActive(true);
      return () => setActive(false);
    }, []),
  );

  async function lookup(ref: { qr?: string; code?: string }) {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await callFn<{ booking: { id: string } }>('checkin_scan', { ...ref, purpose: 'checkin' }, { mutating: false });
      router.push({ pathname: '/host/checkin/[id]', params: { id: r.booking.id, ...ref } });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'already_checked_in') {
        try {
          const r = await callFn<{ booking: { id: string } }>('checkin_scan', { ...ref, purpose: 'release' }, { mutating: false });
          router.push({ pathname: '/host/release/[id]', params: { id: r.booking.id, ...ref } });
        } catch (e2: any) {
          setErr(e2.message);
        }
      } else setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <PreviewBanner />
      <Hero>{t('scan.title')}</Hero>
      <Small style={{ marginBottom: space.lg }}>{t('scan.sub')}</Small>
      {Platform.OS === 'web' ? <Small style={{ marginBottom: space.md }}>{t('scan.webNote')}</Small> : null}
      {active ? <QrScanner paused={busy} onScan={(qr) => lookup({ qr })} /> : null}
      {busy ? <ProgressLine text={t('common.loading')} /> : null}
      {err ? <Banner tone="danger" text={err} /> : null}
      <Field
        label={t('scan.typeCode')}
        value={code}
        onChangeText={(v) => setCode(v.toUpperCase())}
        placeholder={t('scan.codePh')}
        autoCapitalize="characters"
        maxLength={6}
        style={{ fontSize: 24, letterSpacing: 4, marginTop: space.md }}
      />
      <Button title={t('scan.lookup')} variant="secondary" disabled={code.length < 6} onPress={() => lookup({ code })} />
    </Screen>
  );
}
