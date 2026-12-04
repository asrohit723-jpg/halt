import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';

/**
 * Apple's Liquid Glass (iOS 26 and later). Android and older iOS have no such material, so there a
 * near-white surface with a hairline edge stands in. Use it for controls that float over content
 * (buttons on photos and maps), not for content cards: glass shows whatever is behind it.
 */
export const hasLiquidGlass = (() => {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable();
  } catch {
    return false; // some iOS 26 betas lack the API; see expo/expo#40911
  }
})();

export default function Glass({
  interactive,
  tint,
  style,
  children,
  ...rest
}: ViewProps & { interactive?: boolean; tint?: string }) {
  if (hasLiquidGlass) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} tintColor={tint} style={style} {...rest}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[styles.fallback, style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: 'rgba(255,255,255,0.94)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.1)' },
});
