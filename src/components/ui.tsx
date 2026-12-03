import { ReactNode, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { colors, MIN_TAP, radius, space, STATUS_TONE, Tone, toneColors, type } from '@/lib/theme';

/** Screen with safe areas, scrollable content and an optional full-width primary button at the bottom. */
export function Screen({
  children,
  footer,
  scroll = true,
  padded = true,
  edges = ['top'],
}: {
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const insets = useSafeAreaInsets();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[padded && styles.padded, { paddingBottom: space.xxl }]}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, padded && styles.padded]}>{children}</View>
  );
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      <View style={styles.inner}>
        {body}
        {footer ? (
          <View style={[styles.footer, { paddingBottom: Math.max(space.lg, edges.includes('bottom') ? 0 : insets.bottom) }]}>
            {footer}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

export function Title({ children, style }: { children: ReactNode; style?: any }) {
  return <Text style={[type.title, { marginBottom: space.md }, style]}>{children}</Text>;
}

export function H2({ children, style }: { children: ReactNode; style?: any }) {
  return <Text style={[type.h2, { marginTop: space.lg, marginBottom: space.sm }, style]}>{children}</Text>;
}

export function Body({ children, style, muted }: { children: ReactNode; style?: any; muted?: boolean }) {
  return <Text style={[type.body, muted && { color: colors.muted }, style]}>{children}</Text>;
}

export function Small({ children, style }: { children: ReactNode; style?: any }) {
  return <Text style={[type.small, style]}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  testID,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const v = {
    primary: { bg: colors.accent, fg: colors.onAccent, border: colors.accent },
    secondary: { bg: colors.bg, fg: colors.accent, border: colors.accent },
    danger: { bg: colors.bg, fg: colors.danger, border: colors.danger },
    ghost: { bg: 'transparent', fg: colors.accent, border: 'transparent' },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <Text style={[styles.buttonText, { color: v.fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function LinkText({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.link} accessibilityRole="link">
      <Text style={{ color: colors.accent, fontSize: 16, fontWeight: '600' }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  tone,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: Tone;
  icon?: string;
}) {
  const t = tone ? toneColors(tone) : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!selected }}
      style={[
        styles.chip,
        selected && { backgroundColor: colors.accent, borderColor: colors.accent },
        t && { backgroundColor: t.bg, borderColor: t.bg },
      ]}>
      <Text style={[styles.chipText, selected && { color: colors.onAccent }, t && { color: t.fg }]}>
        {icon ? `${icon} ` : ''}
        {label}
      </Text>
    </Pressable>
  );
}

/** Two-line chip used under the Home box: label on top, value below, tappable to correct. */
export function InfoChip({
  label,
  value,
  onPress,
  highlight,
}: {
  label: string;
  value: string;
  onPress?: () => void;
  highlight?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.infoChip, highlight && { borderColor: colors.warning, backgroundColor: colors.warningSoft }]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={2}>
        {value}
      </Text>
    </Pressable>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label?: string;
}) {
  return (
    <View style={styles.stepper}>
      {label ? <Text style={[type.body, { flex: 1 }]}>{label}</Text> : null}
      <Pressable
        accessibilityLabel="minus"
        onPress={() => onChange(Math.max(min, value - 1))}
        style={[styles.stepBtn, value <= min && { opacity: 0.4 }]}>
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={styles.stepVal}>{value}</Text>
      <Pressable
        accessibilityLabel="plus"
        onPress={() => onChange(Math.min(max, value + 1))}
        style={[styles.stepBtn, value >= max && { opacity: 0.4 }]}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
}

export function Field(props: TextInputProps & { label?: string; hint?: string }) {
  const { label, hint, style, ...rest } = props;
  return (
    <View style={{ marginBottom: space.md }}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.muted} style={[styles.input, style]} {...rest} />
      {hint ? <Small style={{ marginTop: 4 }}>{hint}</Small> : null}
    </View>
  );
}

export function StatusChip({ status, flagged }: { status: string; flagged?: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
      <Chip label={t(`status.${status}`)} tone={STATUS_TONE[status] ?? 'neutral'} />
      {flagged ? <Chip label={t('status.flagged')} tone="danger" /> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Banner({ text, tone = 'info' }: { text: string; tone?: Tone }) {
  const c = toneColors(tone);
  return (
    <View style={[styles.banner, { backgroundColor: c.bg, borderColor: c.fg }]} accessibilityRole="alert">
      <Text style={{ color: c.fg, fontSize: 16, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space.md }} />;
}

export function Skeleton({ height = 96, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  const o = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [o]);
  return (
    <Animated.View
      style={[{ height, borderRadius: radius.md, backgroundColor: colors.surface, marginBottom: space.md, opacity: o }, style]}
    />
  );
}

export function SkeletonList({ count = 3, height = 96 }: { count?: number; height?: number }) {
  return (
    <View>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={height} />
      ))}
    </View>
  );
}

export function EmptyState({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: space.xxl, alignItems: 'center', gap: space.lg }}>
      <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>{text}</Text>
      {action}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const e = error as { code?: string; message?: string };
  const msg =
    e?.code === 'not_configured'
      ? t('common.notConfigured')
      : e?.code === 'network'
        ? t('common.offline')
        : t('common.error', { message: e?.message ?? '' });
  return (
    <View style={{ paddingVertical: space.xl, gap: space.md }}>
      <Banner text={msg} tone="danger" />
      {onRetry ? <Button title={t('common.retry')} variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function ProgressLine({ text }: { text: string }) {
  return (
    <Row style={{ paddingVertical: space.md }}>
      <ActivityIndicator color={colors.accent} />
      <Text style={[type.body, { color: colors.muted }]}>{text}</Text>
    </Row>
  );
}

export function KV({ k, v }: { k: string; v: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text style={[type.body, { color: colors.muted }]}>{k}</Text>
      <Text style={[type.body, { fontWeight: '600', flexShrink: 1, textAlign: 'right' }]}>{v}</Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  padded: { paddingHorizontal: space.lg, paddingTop: space.lg },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
    gap: space.sm,
  },
  button: {
    minHeight: 56,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    width: '100%',
  },
  buttonText: { fontSize: 18, fontWeight: '700' },
  link: { minHeight: MIN_TAP, justifyContent: 'center', alignSelf: 'flex-start' },
  chip: {
    minHeight: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.text },
  infoChip: {
    minHeight: MIN_TAP,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minWidth: '47%',
    flexGrow: 1,
  },
  infoLabel: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  infoValue: { fontSize: 16, color: colors.text, fontWeight: '600', marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TAP },
  stepBtn: {
    width: MIN_TAP,
    height: MIN_TAP,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTxt: { fontSize: 24, color: colors.accent, fontWeight: '700', lineHeight: 28 },
  stepVal: { fontSize: 22, fontWeight: '700', minWidth: 36, textAlign: 'center', color: colors.text },
  fieldLabel: { fontSize: 15, fontWeight: '600', color: colors.text, marginBottom: 6 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: 17,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    marginBottom: space.md,
    gap: space.sm,
  },
  banner: { borderRadius: radius.md, borderLeftWidth: 4, padding: space.md, marginVertical: space.sm },
});
