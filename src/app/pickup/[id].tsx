// Show pickup code: booking QR + 6-digit pickup code in large digits. Works offline:
// the code is in secure storage and the QR payload is cached on the device.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/lib/text';
import { useLocalSearchParams } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Screen, Small } from '@/components/ui';
import { callFn } from '@/lib/api';
import { useOfflineQr } from '@/lib/offline';
import { getPickupCode, savePickupCode } from '@/lib/secure';
import { colors, radius, space } from '@/lib/theme';

export default function Pickup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const qr = useOfflineQr(id);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // The booking screen fetches the code right after check-in and stores it; pick it up as soon as it is there.
  // (Not issued from here: every new code cancels the last one and "new code" is limited per hour.)
  useEffect(() => {
    if (!id || code) return;
    let alive = true;
    const read = () => getPickupCode(id).then((c) => alive && c && setCode(c)).catch(() => {});
    read();
    const h = setInterval(read, 1500);
    return () => {
      alive = false;
      clearInterval(h);
    };
  }, [id, code]);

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
        {qr ? <QRCode value={qr.qr} size={260} ecl="L" quietZone={12} backgroundColor="#FFFFFF" color="#000000" /> : null}
        {qr ? <Body style={{ fontSize: 22, fontWeight: '700', letterSpacing: 3 }}>{qr.booking_code}</Body> : null}
        <Small>{t('booking.pickupTitle')}</Small>
        {code ? (
          // Its own line height: the body style's 22 pt clipped the top of these 56 pt digits.
          <View style={{ alignSelf: 'stretch', alignItems: 'center', paddingVertical: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface }}>
            <Text
              accessibilityLabel={code.split('').join(' ')}
              style={{ fontSize: 52, lineHeight: 62, fontWeight: '800', letterSpacing: 8, color: colors.text, fontVariant: ['tabular-nums'] }}>
              {code.slice(0, 3)} {code.slice(3)}
            </Text>
          </View>
        ) : (
          <Body muted>{t('booking.noCode')}</Body>
        )}
        <Body muted style={{ textAlign: 'center' }}>{t('booking.pickupHint')}</Body>
        {err ? <Banner text={err} tone="danger" /> : null}
      </View>
    </Screen>
  );
}
