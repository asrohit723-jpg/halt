// Show pickup code: booking QR + 6-digit pickup code in large digits. Works offline:
// the code is in secure storage and the QR payload is cached on the device.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Screen, Small } from '@/components/ui';
import { callFn } from '@/lib/api';
import { useOfflineQr } from '@/lib/offline';
import { getPickupCode, savePickupCode } from '@/lib/secure';
import { colors, space } from '@/lib/theme';

export default function Pickup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const qr = useOfflineQr(id);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (id) getPickupCode(id).then(setCode);
  }, [id]);

  async function newCode() {
    setBusy(true);
    setErr(null);
    try {
      const r = await callFn<{ code: string }>('issue_pickup_code', { booking_id: id }, { mutating: false });
      await savePickupCode(id!, r.code);
      setCode(r.code);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['bottom']} footer={<Button title={t('booking.newCode')} variant="secondary" onPress={newCode} loading={busy} />}>
      <View style={{ alignItems: 'center', gap: space.lg, paddingTop: space.lg }}>
        {qr ? <QRCode value={qr.qr} size={230} /> : null}
        {qr ? <Body style={{ fontSize: 22, fontWeight: '700', letterSpacing: 3 }}>{qr.booking_code}</Body> : null}
        <Small>{t('booking.pickupTitle')}</Small>
        {code ? (
          <Body style={{ fontSize: 56, fontWeight: '800', letterSpacing: 10, color: colors.text }}>
            {code.slice(0, 3)} {code.slice(3)}
          </Body>
        ) : (
          <Body muted>{t('booking.noCode')}</Body>
        )}
        <Body muted style={{ textAlign: 'center' }}>{t('booking.pickupHint')}</Body>
        {err ? <Banner text={err} tone="danger" /> : null}
      </View>
    </Screen>
  );
}
