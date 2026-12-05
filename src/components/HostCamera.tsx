import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from '@/lib/text';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';

import { resizeToBase64 } from '@/lib/photo';
import { colors, radius, space } from '@/lib/theme';
import { Body, Button, ProgressLine, Small } from './ui';

function PermissionGate({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [perm, request] = useCameraPermissions();
  if (!perm) return <ProgressLine text={t('common.loading')} />;
  if (!perm.granted) {
    return (
      <View
        style={{
          alignItems: 'center',
          gap: space.md,
          padding: space.xl,
          marginBottom: space.md,
          borderRadius: radius.lg,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        }}>
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: colors.accentSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Ionicons name="camera-outline" size={30} color={colors.accent} />
        </View>
        <Body style={{ textAlign: 'center' }}>{t('scan.permission')}</Body>
        <Button title={t('scan.allow')} onPress={request} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }
  return <>{children}</>;
}

/** Scans a booking QR ("halt:b:…"). Calls onScan once per distinct payload. */
export function QrScanner({ onScan, paused }: { onScan: (data: string) => void; paused?: boolean }) {
  const last = useRef<{ data: string; at: number } | null>(null);
  return (
    <PermissionGate>
      <View style={{ height: 320, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={
            paused
              ? undefined
              : (r: BarcodeScanningResult) => {
                  if (!r.data.startsWith('halt:b:')) return;
                  const now = Date.now();
                  if (last.current && last.current.data === r.data && now - last.current.at < 4000) return;
                  last.current = { data: r.data, at: now };
                  onScan(r.data);
                }
          }
        />
      </View>
    </PermissionGate>
  );
}

/**
 * Bag camera: a photo of each bag, nothing else. The bag is identified by the booking (the traveller's QR
 * was scanned first) and its number; the photo at drop-off and at pickup is the record. A big shutter
 * button under the live camera; without a camera (web) it opens the photo picker.
 */
export function BagCamera({ onCapture, busy, hint }: { onCapture: (photoB64: string) => Promise<void> | void; busy: boolean; hint: string }) {
  const { t } = useTranslation();
  const cam = useRef<CameraView>(null);
  const capturing = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function shoot() {
    if (capturing.current || busy) return;
    capturing.current = true;
    setMsg(null);
    try {
      if (Platform.OS === 'web' || !cam.current) {
        const r = await ImagePicker.launchCameraAsync({ quality: 0.7 }).catch(() => null);
        let uri = r && !r.canceled ? r.assets[0]?.uri : undefined;
        if (!uri) {
          const lib = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
          uri = lib.canceled ? undefined : lib.assets[0]?.uri;
        }
        if (uri) await onCapture(await resizeToBase64(uri));
        return;
      }
      const pic = await cam.current.takePictureAsync({ quality: 0.7, skipProcessing: Platform.OS === 'android' });
      if (pic?.uri) await onCapture(await resizeToBase64(pic.uri));
    } catch (e: any) {
      setMsg(e?.message ?? 'Camera error');
    } finally {
      setTimeout(() => (capturing.current = false), 800);
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <Body style={{ fontWeight: '700' }}>{hint}</Body>
      <Small>{t('scan.photoHint')}</Small>
      {Platform.OS !== 'web' ? (
        <PermissionGate>
          <View style={{ height: 340, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
            <CameraView ref={cam} style={{ flex: 1 }} facing="back" />
            {busy ? (
              <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: space.md, backgroundColor: 'rgba(0,0,0,0.6)' }}>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>{t('scan.saving')}</Text>
              </View>
            ) : null}
          </View>
        </PermissionGate>
      ) : null}
      {msg ? <Small style={{ color: colors.danger }}>{msg}</Small> : null}
      <Button title={t('scan.takePhoto')} icon="camera" onPress={shoot} loading={busy} testID="bag-photo" />
    </View>
  );
}
