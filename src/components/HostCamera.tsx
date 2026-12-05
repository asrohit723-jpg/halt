import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from '@/lib/text';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';

import { resizeToBase64 } from '@/lib/photo';
import { colors, radius, space } from '@/lib/theme';
import { Body, Button, Field, ProgressLine, Small } from './ui';

const TAG_RE = /^HT-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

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
 * Bag camera: when the camera sees a Halt tag's QR it takes the photo automatically (0 taps per bag).
 * Manual photo + typed code is an equal fallback.
 */
export function BagCamera({
  onCapture,
  busy,
  skipTags = [],
  expectTags,
  hint,
}: {
  onCapture: (tag: string | null, photoB64: string) => Promise<void> | void;
  busy: boolean;
  skipTags?: string[];
  expectTags?: string[];
  hint: string;
}) {
  const { t } = useTranslation();
  const cam = useRef<CameraView>(null);
  const capturing = useRef(false);
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  // Clear the last message once another bag has been captured.
  const [seenSkips, setSeenSkips] = useState(skipTags.length);
  if (seenSkips !== skipTags.length) {
    setSeenSkips(skipTags.length);
    setMsg(null);
  }

  async function shoot(tag: string | null) {
    if (capturing.current || busy) return;
    capturing.current = true;
    try {
      const pic = await cam.current?.takePictureAsync({ quality: 0.7, skipProcessing: Platform.OS === 'android' });
      if (pic?.uri) await onCapture(tag, await resizeToBase64(pic.uri));
    } catch (e: any) {
      setMsg(e?.message ?? 'Camera error');
    } finally {
      setTimeout(() => (capturing.current = false), 1200);
    }
  }

  async function manual() {
    const code = typed.trim().toUpperCase();
    const tag = code ? (code.startsWith('HT-') ? code : `HT-${code.replace(/^HT/, '')}`) : null;
    if (Platform.OS === 'web' || !cam.current) {
      const r = await ImagePicker.launchCameraAsync({ quality: 0.7 }).catch(() => null);
      const asset = r && !r.canceled ? r.assets[0] : null;
      if (!asset) {
        const lib = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
        if (lib.canceled || !lib.assets[0]) return;
        return onCapture(tag, await resizeToBase64(lib.assets[0].uri));
      }
      return onCapture(tag, await resizeToBase64(asset.uri));
    }
    await shoot(tag);
  }

  return (
    <View style={{ gap: space.md }}>
      <Body style={{ fontWeight: '600' }}>{hint}</Body>
      <Small>{t('scan.autoCapture')}</Small>
      {Platform.OS !== 'web' ? (
        <PermissionGate>
          <View style={{ height: 340, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
            <CameraView
              ref={cam}
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={(r) => {
                const code = r.data.trim().toUpperCase();
                if (!TAG_RE.test(code) || skipTags.includes(code)) return;
                if (expectTags && !expectTags.includes(code)) {
                  setMsg(code);
                  return;
                }
                shoot(code);
              }}
            />
            {busy ? (
              <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: space.md, backgroundColor: 'rgba(0,0,0,0.6)' }}>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>{t('scan.checking')}</Text>
              </View>
            ) : null}
          </View>
        </PermissionGate>
      ) : (
        <Small>{t('scan.webNote')}</Small>
      )}
      {msg ? <Small style={{ color: colors.danger }}>{msg}</Small> : null}
      <Field label={t('scan.tagCode')} value={typed} onChangeText={setTyped} placeholder="HT-7K2M9Q" autoCapitalize="characters" />
      <Button title={t('scan.manualPhoto')} variant="secondary" onPress={manual} loading={busy} />
    </View>
  );
}
