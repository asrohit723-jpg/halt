// Text and TextInput for every screen. On Android they stop growing past 1.2× when the phone's font
// size is set large (Android's settings go up to 2×, which pushes labels out of buttons, chips and
// cards sized for normal text). On iPhone these are React Native's own components, unchanged.
import type { ComponentProps } from 'react';
import { Platform, Text as RNText, TextInput as RNTextInput } from 'react-native';

const MAX_SCALE = 1.2;

function ScaledText(props: ComponentProps<typeof RNText>) {
  return <RNText maxFontSizeMultiplier={MAX_SCALE} {...props} />;
}

function ScaledTextInput(props: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput maxFontSizeMultiplier={MAX_SCALE} {...props} />;
}

export const Text: typeof RNText = Platform.OS === 'android' ? (ScaledText as unknown as typeof RNText) : RNText;
export const TextInput: typeof RNTextInput =
  Platform.OS === 'android' ? (Object.assign(ScaledTextInput, RNTextInput) as unknown as typeof RNTextInput) : RNTextInput;
