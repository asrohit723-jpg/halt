// Bar chart of earnings per day or week, drawn with react-native-svg. Tap a bar to select it.
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import type { Bucket } from '@/lib/earnings';
import { colors } from '@/lib/theme';

const H = 190;
const TOP = 18;
const BOTTOM = 24;

const short = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export default function EarningsChart({
  buckets,
  selected,
  onSelect,
  maxLabel,
}: {
  buckets: Bucket[];
  selected: number | null;
  onSelect: (i: number | null) => void;
  maxLabel: string;
}) {
  const [w, setW] = useState(0);
  const max = Math.max(1, ...buckets.map((b) => b.amount));
  const n = buckets.length;
  const slot = w / n;
  const gap = Math.min(6, slot * 0.28);
  const barW = Math.max(3, slot - gap);
  const plot = H - TOP - BOTTOM;
  const ticks = [0, Math.floor((n - 1) / 2), n - 1];

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
      {w > 0 ? (
        <Svg width={w} height={H}>
          {[0, 0.5, 1].map((f) => (
            <Line
              key={f}
              x1={0}
              x2={w}
              y1={TOP + plot * (1 - f)}
              y2={TOP + plot * (1 - f)}
              stroke={f === 0 ? colors.border : colors.surfaceAlt}
              strokeWidth={1}
              strokeDasharray={f === 0 ? undefined : '3 4'}
            />
          ))}
          <SvgText x={0} y={11} fontSize={11} fill={colors.faint}>
            {maxLabel}
          </SvgText>
          {buckets.map((b, i) => {
            const h = b.amount > 0 ? Math.max(4, (b.amount / max) * plot) : 2;
            const x = i * slot + gap / 2;
            const on = selected === i;
            return (
              <Rect
                key={b.start}
                x={x}
                y={TOP + plot - h}
                width={barW}
                height={h}
                rx={Math.min(6, barW / 2)}
                fill={b.amount === 0 ? colors.surfaceAlt : on ? colors.accent : selected == null ? colors.accent : '#D9B8C0'}
              />
            );
          })}
          {ticks.map((i, k) => (
            <SvgText
              key={i}
              x={k === 0 ? 0 : k === 2 ? w : i * slot + slot / 2}
              y={H - 6}
              fontSize={11}
              fill={colors.faint}
              textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}>
              {short(buckets[i].start)}
            </SvgText>
          ))}
          {/* Full-height tap targets so thin bars are easy to hit. */}
          {buckets.map((b, i) => (
            <Rect key={`t${b.start}`} x={i * slot} y={0} width={slot} height={H - BOTTOM} fill="transparent" onPress={() => onSelect(selected === i ? null : i)} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}
