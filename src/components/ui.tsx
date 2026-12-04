import { ComponentPropsWithRef, ComponentRef, ReactNode, useEffect, useRef, useState } from 'react';
import {
  Switch,
  ActivityIndicator,
  Animated,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { colors, MIN_TAP, radius, shadow, shadowSm, space, STATUS_TONE, Tone, toneColors, TYPE_TINT, type } from '@/lib/theme';

type IconName = keyof typeof Ionicons.glyphMap;

// ------------------------------------------------------------------ layout

/**
 * Keyboard behaviour for every scrolling form: tapping outside a field or dragging the content down
 * closes the keyboard, and on iOS the content scrolls so the focused field stays above it.
 */
export const keyboardScrollProps = {
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: Platform.OS === 'ios' ? 'interactive' : 'on-drag',
  automaticallyAdjustKeyboardInsets: true,
} as const;

/**
 * iOS: how far the keyboard overlaps this view, so a sticky footer (the screen's main action) can sit
 * just above the keyboard instead of behind it. Android resizes the window itself (adjustResize).
 */
function useKeyboardLift(enabled: boolean) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (!enabled || Platform.OS !== 'ios') return;
    // Follow every frame change (show, hide, predictive bar, hardware keyboard toggled), not just show/hide.
    const change = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      const top = e.endCoordinates.screenY;
      ref.current?.measureInWindow((_x, y, _w, h) => setLift(Math.max(0, Math.round(y + h - top))));
    });
    const hide = Keyboard.addListener('keyboardWillHide', () => setLift(0));
    return () => {
      change.remove();
      hide.remove();
    };
  }, [enabled]);
  return { ref, lift };
}

/** Screen with safe areas, scrollable content and an optional sticky footer (one primary action). */
export function Screen({
  children,
  footer,
  scroll = true,
  padded = true,
  edges = ['top'],
  header,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  header?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { ref, lift } = useKeyboardLift(!!footer);
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[padded && styles.padded, { paddingBottom: space.xxxl }]}
      {...keyboardScrollProps}
      automaticallyAdjustKeyboardInsets={!footer} // with a footer, the lift below already shrinks the scroll area
      showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  ) : (
    <Pressable style={[{ flex: 1 }, padded && styles.padded]} onPress={Keyboard.dismiss} accessible={false}>
      {children}
    </Pressable>
  );
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      <View ref={ref} style={[styles.inner, lift ? { paddingBottom: lift } : null]}>
        {header}
        {body}
        {footer ? (
          <View style={[styles.footer, { paddingBottom: lift ? space.md : Math.max(space.lg, edges.includes('bottom') ? 0 : insets.bottom) }]}>
            {footer}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

/** Footer layout: a summary on the left (price, time) and the action on the right. */
export function StickyBar({ left, action }: { left?: ReactNode; action: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
      {left ? <View style={{ flex: 1 }}>{left}</View> : null}
      <View style={left ? { minWidth: 150 } : { flex: 1 }}>{action}</View>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm }, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.border, marginVertical: space.xl }, style]} />;
}

/** A titled block separated from the previous one by a divider. */
export function Section({ title, subtitle, children, first }: { title?: string; subtitle?: string; children: ReactNode; first?: boolean }) {
  return (
    <View>
      {first ? null : <Divider />}
      {title ? <Text style={[type.h2, { marginBottom: subtitle ? 4 : space.lg }]}>{title}</Text> : null}
      {subtitle ? <Text style={[type.small, { marginBottom: space.lg }]}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

// ------------------------------------------------------------------ text

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[type.title, { marginBottom: space.md }, style]}>{children}</Text>;
}

export function Hero({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[type.hero, { marginBottom: space.md }, style]}>{children}</Text>;
}

export function H2({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[type.h2, { marginTop: space.xl, marginBottom: space.md }, style]}>{children}</Text>;
}

export function H3({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[type.h3, style]}>{children}</Text>;
}

export function Body({ children, style, muted }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean }) {
  return <Text style={[type.body, muted && { color: colors.muted }, style]}>{children}</Text>;
}

export function Small({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[type.small, style]}>{children}</Text>;
}

// ------------------------------------------------------------------ actions

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  icon,
  testID,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'dark';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
  testID?: string;
}) {
  const v = {
    primary: { bg: colors.accent, pressed: colors.accentPressed, fg: colors.onAccent, border: colors.accent },
    dark: { bg: colors.ink, pressed: '#000', fg: '#fff', border: colors.ink },
    secondary: { bg: colors.bg, pressed: colors.surface, fg: colors.text, border: colors.ink },
    danger: { bg: colors.bg, pressed: colors.dangerSoft, fg: colors.danger, border: colors.danger },
    ghost: { bg: 'transparent', pressed: colors.surface, fg: colors.text, border: 'transparent' },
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
        { backgroundColor: pressed && !off ? v.pressed : v.bg, borderColor: v.border, opacity: off ? 0.4 : 1 },
        variant === 'ghost' && { minHeight: 44, paddingHorizontal: space.sm },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <Row style={{ gap: 8 }}>
          {icon ? <Ionicons name={icon} size={18} color={v.fg} /> : null}
          <Text style={[styles.buttonText, { color: v.fg }, variant === 'ghost' && { textDecorationLine: 'underline' }]}>{title}</Text>
        </Row>
      )}
    </Pressable>
  );
}

/** Underlined black text link. */
export function LinkText({ title, onPress, style }: { title: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} style={[styles.link, style]} accessibilityRole="link">
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' }}>{title}</Text>
    </Pressable>
  );
}

/** Round white button floating over photos or the map. */
export function IconButton({ icon, onPress, label, style }: { icon: IconName; onPress: () => void; label: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.iconBtn, shadowSm, style]}>
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

/** On/off switch in the app's palette. */
export function Toggle({ value, onValueChange, disabled, label }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      accessibilityLabel={label}
      trackColor={{ true: colors.ink, false: colors.surfaceAlt }}
      thumbColor="#ffffff"
      {...({ activeThumbColor: '#ffffff' } as object)}
    />
  );
}

// ------------------------------------------------------------------ chips, pills, tabs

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
        selected && { backgroundColor: colors.ink, borderColor: colors.ink },
        t && { backgroundColor: t.bg, borderColor: t.bg, minHeight: 30, paddingHorizontal: 10 },
      ]}>
      <Text style={[styles.chipText, selected && { color: '#fff' }, t && { color: t.fg, fontSize: 13 }]}>
        {icon ? `${icon} ` : ''}
        {label}
      </Text>
    </Pressable>
  );
}

/** Underlined text tabs (like category tabs in a marketplace). */
export function PillTabs<T extends string>({ items, value, onChange }: { items: { key: T; label: string; count?: number }[]; value: T; onChange: (k: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: space.sm }}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable
            key={it.key}
            onPress={() => onChange(it.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.pillTab, on && { backgroundColor: colors.ink, borderColor: colors.ink }]}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : colors.text }}>
              {it.label}
              {it.count != null ? ` (${it.count})` : ''}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Search-bar style segment: small bold label on top, value below. */
export function InfoChip({ label, value, onPress, highlight }: { label: string; value: string; onPress?: () => void; highlight?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.infoChip, highlight && { borderColor: colors.warning, backgroundColor: colors.warningSoft }, pressed && { backgroundColor: colors.surface }]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>
        {value}
      </Text>
    </Pressable>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, label, sub }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label?: string; sub?: string }) {
  return (
    <View style={styles.stepper}>
      {label ? (
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>{label}</Text>
          {sub ? <Small>{sub}</Small> : null}
        </View>
      ) : null}
      <Pressable accessibilityLabel="minus" onPress={() => onChange(Math.max(min, value - 1))} style={[styles.stepBtn, value <= min && { opacity: 0.3 }]}>
        <Ionicons name="remove" size={20} color={colors.text} />
      </Pressable>
      <Text style={styles.stepVal}>{value}</Text>
      <Pressable accessibilityLabel="plus" onPress={() => onChange(Math.min(max, value + 1))} style={[styles.stepBtn, value >= max && { opacity: 0.3 }]}>
        <Ionicons name="add" size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

/** Text field with a label. Pass `ref` to move focus to it from the previous field's Next key. */
export function Field(props: ComponentPropsWithRef<typeof TextInput> & { label?: string; hint?: string }) {
  const { label, hint, style, ...rest } = props;
  return (
    <View style={{ marginBottom: space.lg }}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.faint} style={[styles.input, style]} {...rest} />
      {hint ? <Small style={{ marginTop: 6 }}>{hint}</Small> : null}
    </View>
  );
}

// ------------------------------------------------------------------ status, cards, banners

export function StatusChip({ status, flagged }: { status: string; flagged?: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
      <Chip label={t(`status.${status}`)} tone={STATUS_TONE[status] ?? 'neutral'} />
      {flagged ? <Chip label={t('status.flagged')} tone="danger" /> : null}
    </View>
  );
}

export function Card({ children, style, elevated }: { children: ReactNode; style?: StyleProp<ViewStyle>; elevated?: boolean }) {
  return <View style={[styles.card, elevated && [shadow, { borderColor: 'transparent' }], style]}>{children}</View>;
}

export function Banner({ text, tone = 'info', icon }: { text: string; tone?: Tone; icon?: IconName }) {
  const c = toneColors(tone);
  const ic: IconName = icon ?? (tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'warning' : tone === 'success' ? 'checkmark-circle' : 'information-circle');
  return (
    <View style={[styles.banner, { backgroundColor: c.bg }]} accessibilityRole="alert">
      <Ionicons name={ic} size={22} color={c.fg} />
      <Text style={{ color: tone === 'neutral' ? colors.text : c.fg, fontSize: 15, lineHeight: 21, fontWeight: '500', flex: 1 }}>{text}</Text>
    </View>
  );
}

/** Settings-style row with an icon, text and a chevron. */
export function ListRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
  danger,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.listRow, pressed && { opacity: 0.6 }]}>
      {icon ? <Ionicons name={icon} size={24} color={danger ? colors.danger : colors.text} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[type.body, danger && { color: colors.danger }]}>{title}</Text>
        {subtitle ? <Small>{subtitle}</Small> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={20} color={colors.text} /> : null)}
    </Pressable>
  );
}

export function Avatar({ name, size = 48, dark = true }: { name?: string | null; size?: number; dark?: boolean }) {
  const initial = (name ?? '?').trim().charAt(0).toUpperCase() || '?';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: dark ? colors.ink : colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: dark ? '#fff' : colors.text, fontSize: size * 0.42, fontWeight: '700' }}>{initial}</Text>
    </View>
  );
}

/** "★ 4.83 · 34 reviews" or "New". */
export function Rating({ avg, count, size = 15 }: { avg: number; count: number; size?: number }) {
  const { t } = useTranslation();
  return (
    <Row style={{ gap: 4 }}>
      <Ionicons name="star" size={size - 2} color={colors.star} />
      <Text style={{ fontSize: size, color: colors.text, fontWeight: '500' }}>
        {count ? `${Number(avg).toFixed(2)} · ${t('results.reviewsCount', { count })}` : t('results.newSpot')}
      </Text>
    </Row>
  );
}

/** Spot photo with a tinted placeholder (type icon) when no photo exists. */
export function SpotPhoto({
  uri,
  spotType = 'other',
  height = 220,
  rounded = true,
  badge,
  style,
}: {
  uri?: string | null;
  spotType?: string;
  height?: number | `${number}%`;
  rounded?: boolean;
  badge?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const tint = TYPE_TINT[spotType] ?? TYPE_TINT.other;
  return (
    <View style={[{ height, borderRadius: rounded ? radius.md : 0, overflow: 'hidden', backgroundColor: tint.bg }, style]}>
      {uri ? (
        <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" transition={150} />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={tint.icon as IconName} size={56} color="rgba(34,34,34,0.35)" />
        </View>
      )}
      {badge ? (
        <View style={[styles.photoBadge, shadowSm]}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Small icon + text line used in "What this spot offers" lists. */
export function Feature({ icon, title, subtitle }: { icon: IconName; title: string; subtitle?: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.lg, paddingVertical: space.md, alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={26} color={colors.text} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={type.h3}>{title}</Text>
        {subtitle ? <Small>{subtitle}</Small> : null}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ loading, empty, error

export function Skeleton({ height = 96, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  const [o] = useState(() => new Animated.Value(0.5));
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
  return <Animated.View style={[{ height, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, marginBottom: space.lg, opacity: o }, style]} />;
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

export function EmptyState({ text, title, icon = 'search-outline', action }: { text: string; title?: string; icon?: IconName; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: space.xxl, gap: space.md }}>
      <Ionicons name={icon} size={36} color={colors.text} />
      {title ? <Text style={type.h2}>{title}</Text> : null}
      <Text style={[type.body, { color: colors.muted }]}>{text}</Text>
      {action ? <View style={{ alignSelf: 'flex-start', marginTop: space.sm }}>{action}</View> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const e = error as { code?: string; message?: string };
  const msg =
    e?.code === 'not_configured' ? t('common.notConfigured') : e?.code === 'network' ? t('common.offline') : t('common.error', { message: e?.message ?? '' });
  return (
    <View style={{ paddingVertical: space.lg, gap: space.md }}>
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

/** Label/value line, e.g. in a price breakdown. */
export function KV({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text style={[type.body, { color: strong ? colors.text : colors.muted, fontWeight: strong ? '700' : '400', flexShrink: 1 }]}>{k}</Text>
      <Text style={[type.body, { fontWeight: strong ? '700' : '500', flexShrink: 1, textAlign: 'right' }]}>{v}</Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  padded: { paddingHorizontal: space.xl, paddingTop: space.lg },
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
    gap: space.sm,
  },
  button: {
    minHeight: 52,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  link: { minHeight: MIN_TAP, justifyContent: 'center', alignSelf: 'flex-start' },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  pillTab: {
    minHeight: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  infoChip: {
    minHeight: 58,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    minWidth: '47%',
    flexGrow: 1,
    flexBasis: '47%',
    justifyContent: 'center',
  },
  infoLabel: { fontSize: 12, color: colors.text, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  infoValue: { fontSize: 15, color: colors.muted, marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TAP },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVal: { fontSize: 17, fontWeight: '500', minWidth: 28, textAlign: 'center', color: colors.text },
  fieldLabel: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 8 },
  input: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.xl,
    marginBottom: space.lg,
    gap: space.sm,
  },
  banner: { borderRadius: radius.md, padding: space.lg, marginVertical: space.sm, flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg, minHeight: 64, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  photoBadge: { position: 'absolute', top: 12, left: 12, backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
});
