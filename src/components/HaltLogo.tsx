import Svg, { Circle, Rect } from 'react-native-svg';

import { colors } from '@/lib/theme';

/**
 * Halt's logo: a suitcase with two straps and wheels on a rounded tile. Same shapes as the app icon
 * (scripts/make-icons.py), in a 1024 x 1024 design square. `inverted` draws a white tile with a
 * maroon suitcase, for use on the maroon sign-in header.
 */
export default function HaltLogo({ size = 40, inverted = false }: { size?: number; inverted?: boolean }) {
  const tile = inverted ? '#ffffff' : colors.accent;
  const bag = inverted ? colors.accent : '#ffffff';
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityLabel="Halt">
      <Rect width={1024} height={1024} rx={230} fill={tile} />
      <Rect x={402} y={214} width={220} height={150} rx={56} fill="none" stroke={bag} strokeWidth={48} />
      <Rect x={252} y={310} width={520} height={440} rx={96} fill={bag} />
      <Rect x={398} y={310} width={60} height={440} fill={tile} />
      <Rect x={566} y={310} width={60} height={440} fill={tile} />
      <Circle cx={352} cy={800} r={34} fill={bag} />
      <Circle cx={672} cy={800} r={34} fill={bag} />
    </Svg>
  );
}
