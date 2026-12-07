import { Children, cloneElement, ComponentPropsWithRef, ComponentRef, createContext, isValidElement, ReactNode, RefObject, useContext, useEffect, useRef, useState } from 'react';
import { Switch, ActivityIndicator, Animated, Keyboard, Platform, Pressable, ScrollView, StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import { Text, TextInput } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import Glass, { hasLiquidGlass } from './Glass';
import WebFooter from './web/WebFooter';
import { SITE_MAX, useWide } from '@/lib/layout';
import { stockPhoto } from '@/lib/stockPhotos';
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
 * How far the keyboard overlaps this view, so a sticky footer (the screen's main action) and the
 * scroll area end just above the keyboard instead of behind it. iOS follows every frame change; on
 * Android the app draws edge to edge, so the system no longer shrinks the window for the keyboard and
 * we do it here.
 */
function useKeyboardLift(enabled: boolean) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const measure = (e: { endCoordinates: { screenY: number } }) => {
      const top = e.endCoordinates.screenY;
      ref.current?.measureInWindow((_x, y, _w, h) => setLift(Math.max(0, Math.round(y + h - top))));
    };
    const ios = Platform.OS === 'ios';
    // iOS: follow every frame change (show, hide, predictive bar, hardware keyboard), not just show/hide.
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', measure),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setLift(0)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, [enabled]);
  return { ref, lift };
}

/** Android: height of the on-screen keyboard, 0 while it is hidden (iOS and web: always 0). */
export function useAndroidKeyboard() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subs = [
      Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height)),
      Keyboard.addListener('keyboardDidHide', () => setHeight(0)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, []);
  return height;
}

/**
 * Android: once the keyboard is up (and the layout has made room for it), scroll the focused field
 * so it sits just above the keyboard. iOS does this itself (automaticallyAdjustKeyboardInsets).
 */
export function useAndroidFieldAboveKeyboard(scroll: RefObject<any>) {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = Keyboard.addListener('keyboardDidShow', (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const input = TextInput.State.currentlyFocusedInput();
        const sv = scroll.current;
        if (!input || !sv?.scrollResponderScrollNativeHandleToKeyboard) return;
        const keyboardTop = e.endCoordinates.screenY;
        input.measureInWindow((_x, y, _w, h) => {
          if (y + h + space.lg <= keyboardTop) return; // already visible
          (sv.getNativeScrollRef?.() ?? sv).measureInWindow((_sx: number, svY: number) =>
            sv.scrollResponderScrollNativeHandleToKeyboard(input, svY + space.lg, true),
          );
        });
      }, 150);
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [scroll]);
}

/**
 * Android: empty space as tall as the keyboard, for the bottom of a full-height layout that doesn't
 * use Screen, so its last fields and buttons can be scrolled above the keyboard. Nothing on iOS.
 */
export function KeyboardRoom() {
  const height = useAndroidKeyboard();
  return height ? <View style={{ height }} /> : null;
}

/** Screen with safe areas, scrollable content and an optional sticky footer (one primary action). */
export function Screen({
  children,
  footer,
  scroll = true,
  padded = true,
  edges = ['top'],
  header,
  bleed,
  aboveTabs,
  width,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  header?: ReactNode;
  /**
   * Height of a photo header that runs under the status bar (screens without a navigation bar).
   * Once the photo scrolls away, a white strip fades in behind the clock so text never sits under it.
   */
  bleed?: number;
  /** The screen is a tab: on iPhone the footer sits just above the floating glass tab bar. */
  aboveTabs?: boolean;
  /** Website on a computer: 'wide' pages (Home, lists) use the full site width; others stay readable. */
  width?: 'narrow' | 'wide';
}) {
  const insets = useSafeAreaInsets();
  const { ref, lift } = useKeyboardLift(!!footer || Platform.OS === 'android');
  const [scrollY] = useState(() => new Animated.Value(0)); // state, not a ref: it is read while rendering
  const scroller = useRef<any>(null);
  useAndroidFieldAboveKeyboard(scroller);
  const wide = useWide();

  // Website on a computer: the page scrolls as a whole and ends with the site footer. A screen's action bar
  // (book, pay, check in…) becomes a card in a right-hand column that stays in view, like Airbnb.
  if (wide && scroll) {
    const max = footer ? 1120 : width === 'wide' ? SITE_MAX : 800;
    return (
      <View style={styles.screen}>
        {header ? <View style={{ width: '100%', maxWidth: max, alignSelf: 'center', paddingHorizontal: space.xl }}>{header}</View> : null}
        <ScrollView ref={scroller} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} {...keyboardScrollProps}>
          <View style={[styles.wideRow, { maxWidth: max }, footer ? { flexDirection: 'row', gap: 48, alignItems: 'flex-start' } : null]}>
            <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
            {footer ? (
              <View style={styles.aside}>
                <View style={[styles.card, shadow, { borderColor: 'transparent', padding: space.xl, gap: space.md }]}>{footer}</View>
              </View>
            ) : null}
          </View>
          <View style={{ flex: 1 }} />
          <WebFooter />
        </ScrollView>
      </View>
    );
  }
  const body = scroll ? (
    <Animated.ScrollView
      ref={scroller}
      contentContainerStyle={[padded && styles.padded, { paddingBottom: Platform.OS === 'ios' ? 120 : space.xxxl }]} // iOS: room to scroll the last row clear of the floating tab bar
      {...keyboardScrollProps}
      automaticallyAdjustKeyboardInsets={!footer} // with a footer, the lift below already shrinks the scroll area
      // Start below the (see-through) iOS navigation bar, unless a photo header should run under the clock.
      contentInsetAdjustmentBehavior={bleed ? 'never' : 'automatic'}
      onScroll={bleed ? Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }) : undefined}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}>
      {children}
    </Animated.ScrollView>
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
        {bleed ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.statusScrim,
              {
                height: insets.top,
                opacity: scrollY.interpolate({
                  inputRange: [Math.max(0, bleed - insets.top - 48), Math.max(1, bleed - insets.top)],
                  outputRange: [0, 1],
                  extrapolate: 'clamp',
                }),
              },
            ]}
          />
        ) : null}
        {footer ? (
          <View
            style={[
              styles.footer,
              { paddingBottom: lift ? space.md : Math.max(space.lg, edges.includes('bottom') ? 0 : insets.bottom) },
              // No divider line, and a gap so the button doesn't touch the glass tab bar.
              aboveTabs && Platform.OS === 'ios' && !lift && { borderTopWidth: 0, paddingTop: space.sm, paddingBottom: insets.bottom + space.md },
            ]}>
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

export function Small({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text style={[type.small, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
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
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[{ borderRadius: 22 }, !hasLiquidGlass && shadowSm, style]}>
      <Glass interactive style={styles.iconBtn}>
        <Ionicons name={icon} size={20} color={colors.text} />
      </Glass>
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
      // iOS draws its own native switch (custom colours look like an outlined black pill on iOS 26).
      {...(Platform.OS === 'ios'
        ? {}
        : { trackColor: { true: colors.ink, false: colors.surfaceAlt }, thumbColor: '#ffffff', activeThumbColor: '#ffffff' })}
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
  style,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: Tone;
  icon?: string;
  style?: StyleProp<ViewStyle>;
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
        style,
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
            <Text style={{ fontSize: 13, fontWeight: '600', color: on ? '#fff' : colors.text }}>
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

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  label,
  sub,
  compact,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label?: string;
  sub?: string;
  /** Smaller buttons and gaps, for tight rows on narrow phones. */
  compact?: boolean;
}) {
  const btn = compact ? { width: 30, height: 30, borderRadius: 15 } : null;
  return (
    <View style={[styles.stepper, compact && { gap: space.xs }]}>
      {label ? (
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>{label}</Text>
          {sub ? <Small>{sub}</Small> : null}
        </View>
      ) : null}
      <Pressable accessibilityLabel="minus" onPress={() => onChange(Math.max(min, value - 1))} style={[styles.stepBtn, btn, value <= min && { opacity: 0.3 }]}>
        <Ionicons name="remove" size={20} color={colors.text} />
      </Pressable>
      <Text style={styles.stepVal}>{value}</Text>
      <Pressable accessibilityLabel="plus" onPress={() => onChange(Math.min(max, value + 1))} style={[styles.stepBtn, btn, value >= max && { opacity: 0.3 }]}>
        <Ionicons name="add" size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

/**
 * Text field with a label: soft grey fill, an optional leading icon and trailing accessory (e.g. a
 * show-password eye), and a dark outline while focused. Pass `ref` to move focus to it from the
 * previous field's Next key.
 */
export function Field(
  props: ComponentPropsWithRef<typeof TextInput> & { label?: string; hint?: string; icon?: IconName; right?: ReactNode; error?: boolean },
) {
  const { label, hint, style, icon, right, error, onFocus, onBlur, multiline, ...rest } = props;
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: space.lg }}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          multiline && { alignItems: 'flex-start', paddingTop: space.md },
          focused && { borderColor: colors.ink, backgroundColor: colors.bg },
          error && { borderColor: colors.danger },
        ]}>
        {icon ? <Ionicons name={icon} size={20} color={focused ? colors.text : colors.faint} /> : null}
        <TextInput
          placeholderTextColor={colors.faint}
          multiline={multiline}
          style={[styles.input, multiline && { textAlignVertical: 'top' }, style]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
        />
        {right}
      </View>
      {hint ? <Small style={{ marginTop: 6 }}>{hint}</Small> : null}
    </View>
  );
}

/** Two or three options in a grey track with a white thumb (iOS-style segmented control). */
export function Segmented<T extends string>({ items, value, onChange }: { items: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <View style={styles.segTrack} accessibilityRole="tablist">
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable
            key={it.key}
            onPress={() => onChange(it.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.segItem, on && [styles.segOn, shadowSm]]}>
            <Text style={{ fontSize: 15, fontWeight: on ? '700' : '600', color: on ? colors.text : colors.muted }}>{it.label}</Text>
          </Pressable>
        );
      })}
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

/** Inside a ListGroup, rows drop their own dividers and get inner padding. */
const GroupCtx = createContext<{ grouped: boolean }>({ grouped: false });

/**
 * iOS-style grouped list: a small grey label above a rounded card whose rows are separated by
 * hairlines. Use it for settings and action lists instead of full-width rows with big headings.
 */
export function ListGroup({ title, children, style }: { title?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ marginTop: space.xl }, style]}>
      {title ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <GroupCtx.Provider value={{ grouped: true }}>
        <View style={styles.group}>
          {items.map((c, i) => (
            <View key={i}>
              {i > 0 ? <View style={styles.groupDivider} /> : null}
              {isValidElement(c) ? cloneElement(c) : c}
            </View>
          ))}
        </View>
      </GroupCtx.Provider>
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
  const { grouped } = useContext(GroupCtx);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.listRow,
        grouped && { borderBottomWidth: 0, paddingHorizontal: space.lg, minHeight: 58 },
        pressed && (grouped ? { backgroundColor: colors.surfaceAlt } : { opacity: 0.6 }),
      ]}>
      {icon ? (
        <View style={[styles.rowIcon, danger && { backgroundColor: colors.dangerSoft }]}>
          <Ionicons name={icon} size={18} color={danger ? colors.danger : colors.text} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '500' }, danger && { color: colors.danger }]}>{title}</Text>
        {subtitle ? <Small>{subtitle}</Small> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null)}
    </Pressable>
  );
}

/**
 * Tappable card that keeps both its shadow and its rounded corners: iOS drops the shadow of a view
 * that clips its children, so the shadow sits on an outer view and the clipping on an inner one.
 */
export function PressCard({ onPress, children, style, testID }: { onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [{ borderRadius: radius.lg, backgroundColor: colors.bg, transform: [{ scale: pressed ? 0.985 : 1 }] }, shadow, style]}>
      <View style={{ borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>{children}</View>
    </Pressable>
  );
}

/** Halt Coins mark: a small maroon coin with an "H" (not a crypto logo). */
export function CoinIcon({ size = 18 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: size > 20 ? 2 : 1.5, borderColor: '#E6C3CD' }}>
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.52, lineHeight: size * 0.62, includeFontPadding: false } as TextStyle}>H</Text>
    </View>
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
  seed,
}: {
  uri?: string | null;
  /** The spot's id: without a host photo, show a stand-in photo of this kind of place. */
  seed?: string;
  spotType?: string;
  height?: number | `${number}%`;
  rounded?: boolean;
  badge?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const tint = TYPE_TINT[spotType] ?? TYPE_TINT.other;
  if (!uri && seed) uri = stockPhoto(seed, spotType);
  return (
    <View style={[{ height, borderRadius: rounded ? radius.md : 0, overflow: 'hidden', backgroundColor: tint.bg }, style, uri ? { paddingTop: 0 } : null]}>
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
  wideRow: { width: '100%', alignSelf: 'center', paddingHorizontal: space.xl, paddingTop: space.xl },
  // Web only: CSS sticky keeps the action card in view while the page scrolls.
  aside: { width: 380, alignSelf: 'flex-start', position: 'sticky' as 'relative', top: space.xl },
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
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  pillTab: {
    minHeight: 36,
    paddingHorizontal: 14,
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
  inputWrap: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1.5,
    borderColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: 50,
    fontSize: 16,
    color: colors.text,
    paddingVertical: Platform.OS === 'android' ? 8 : 12,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  segTrack: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 4, gap: 4 },
  segItem: { flex: 1, minHeight: 42, borderRadius: radius.sm + 2, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.bg },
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
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: 'transparent' },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  statusScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  group: { backgroundColor: colors.bg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  groupDivider: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.border, marginLeft: space.lg + 34 + space.md },
  groupTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: space.sm, marginLeft: space.xs },
  photoBadge: { position: 'absolute', top: 12, left: 12, backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
});
