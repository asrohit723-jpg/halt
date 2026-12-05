// Full-width QR scanner for the host Scan tab: live camera, dimmed surroundings, a rounded frame with corner
// brackets, a sweeping line, an instruction and a torch button. Without camera permission it shows a friendly card.
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '@/lib/text';
import { CameraView, useCameraPermissions, type BarcodeScanningResult, type PermissionResponse } from 'expo-camera';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';
import { colors, radius, space } from '@/lib/theme';

const DIM = 'rgba(0,0,0,0.58)';
const HEIGHT = 400;

type Pos = 'tl' | 'tr' | 'bl' | 'br';

/** One bracket of the scan frame: two borders and a rounded outer corner. */
function Corner({ pos, size, thick, color, round, inset = 0 }: { pos: Pos; size: number; thick: number; color: string; round: number; inset?: number }) {
  const top = pos[0] === 't';
  const left = pos[1] === 'l';
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: top ? inset : undefined,
        bottom: top ? undefined : inset,
        left: left ? inset : undefined,
        right: left ? undefined : inset,
        width: size,
        height: size,
        borderColor: color,
        borderTopWidth: top ? thick : 0,
        borderBottomWidth: top ? 0 : thick,
        borderLeftWidth: left ? thick : 0,
        borderRightWidth: left ? 0 : thick,
        borderTopLeftRadius: top && left ? round : 0,
        borderTopRightRadius: top && !left ? round : 0,
        borderBottomLeftRadius: !top && left ? round : 0,
        borderBottomRightRadius: !top && !left ? round : 0,
      }}
    />
  );
}
const CORNERS: Pos[] = ['tl', 'tr', 'bl', 'br'];

/** Shown instead of the camera when permission is missing. */
function NoCamera({ perm, request }: { perm: PermissionResponse | null; request: () => Promise<PermissionResponse> }) {
  const { t } = useTranslation();
  const canAsk = perm?.canAskAgain !== false;
  return (
    <View
      style={{
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.xxl,
        paddingHorizontal: space.xl,
        backgroundColor: colors.surface,
        borderBottomLeftRadius: radius.xl,
        borderBottomRightRadius: radius.xl,
      }}>
      <View
        style={{
          width: 116,
          height: 116,
          borderRadius: 58,
          backgroundColor: colors.accentSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <View
          style={{
            width: 76,
            height: 76,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {CORNERS.map((p) => (
            <Corner key={p} pos={p} size={22} thick={4} color={colors.accent} round={10} />
          ))}
          <Ionicons name="camera" size={30} color={colors.accent} />
        </View>
      </View>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>{t('hostMoney.camOffTitle')}</Text>
      <Text
        style={{
          fontSize: 15,
          lineHeight: 21,
          color: colors.muted,
          textAlign: 'center',
          maxWidth: 320,
        }}>
        {t('hostMoney.camOffBody')}
      </Text>
      <Button
        title={canAsk ? t('hostMoney.allow') : t('hostMoney.openSettings')}
        onPress={() => (canAsk ? request() : Linking.openSettings())}
        style={{ alignSelf: 'stretch', marginTop: space.sm }}
      />
    </View>
  );
}

/** Scans a booking QR ("halt:b:…"). Calls onScan once per distinct payload. */
export default function ScanCamera({ onScan, paused }: { onScan: (data: string) => void; paused?: boolean }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  // One permission hook for the card and the camera: a second copy would not hear that the host just said yes.
  const [perm, request] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const last = useRef<{ data: string; at: number } | null>(null);
  const [sweep] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: 2200,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [sweep]);

  if (perm && !perm.granted) return <NoCamera perm={perm} request={request} />;
  if (!perm)
    return (
      <View
        style={{
          height: HEIGHT,
          backgroundColor: '#111',
          borderBottomLeftRadius: radius.xl,
          borderBottomRightRadius: radius.xl,
        }}
      />
    );

  const frame = Math.min(width * 0.64, 260);
  const top = (HEIGHT - frame) / 2 - 20;
  const side = (width - frame) / 2;
  const fill = {
    position: 'absolute' as const,
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  };

  return (
    <View
      style={{
        height: HEIGHT,
        backgroundColor: '#000',
        overflow: 'hidden',
        borderBottomLeftRadius: radius.xl,
        borderBottomRightRadius: radius.xl,
      }}>
      <CameraView
        style={fill}
        facing="back"
        enableTorch={torch}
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
      {/* Dim everything outside the frame */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: top,
          backgroundColor: DIM,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: top + frame,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: DIM,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top,
          left: 0,
          width: side,
          height: frame,
          backgroundColor: DIM,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top,
          right: 0,
          width: side,
          height: frame,
          backgroundColor: DIM,
        }}
      />
      {/* The frame */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top,
          left: side,
          width: frame,
          height: frame,
        }}>
        {CORNERS.map((p) => (
          <Corner key={p} pos={p} size={38} thick={5} color="#fff" round={22} />
        ))}
        {!paused ? (
          <Animated.View
            style={{
              position: 'absolute',
              left: 16,
              right: 16,
              height: 3,
              borderRadius: 2,
              backgroundColor: 'rgba(255,255,255,0.85)',
              transform: [
                {
                  translateY: sweep.interpolate({
                    inputRange: [0, 1],
                    outputRange: [16, frame - 19],
                  }),
                },
              ],
            }}
          />
        ) : null}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: top + frame + space.lg,
          left: 0,
          right: 0,
          alignItems: 'center',
          paddingHorizontal: space.xl,
        }}>
        <Text
          style={{
            color: '#fff',
            fontSize: 18,
            fontWeight: '800',
            textAlign: 'center',
          }}>
          {t('hostMoney.scanTitle')}
        </Text>
        <Text
          style={{
            color: 'rgba(255,255,255,0.75)',
            fontSize: 14,
            marginTop: 2,
          }}>
          {t('hostMoney.scanHint')}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('hostMoney.torch')}
        accessibilityState={{ selected: torch }}
        onPress={() => setTorch((v) => !v)}
        style={{
          position: 'absolute',
          top: space.lg,
          right: space.lg,
          width: 46,
          height: 46,
          borderRadius: 23,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: torch ? '#fff' : 'rgba(0,0,0,0.45)',
        }}>
        <Ionicons name={torch ? 'flash' : 'flash-outline'} size={22} color={torch ? colors.accent : '#fff'} />
      </Pressable>
    </View>
  );
}
