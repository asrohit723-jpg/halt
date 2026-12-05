import { View } from 'react-native';
import { Text } from '@/lib/text';

import { colors, space } from '@/lib/theme';

/** Tiny markdown renderer for headings, lists and bold text (enough for POLICIES.md). */
export function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <View style={{ gap: 6 }}>
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line) return <View key={i} style={{ height: 6 }} />;
        if (line.startsWith('# ')) return <Text key={i} style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>{line.slice(2)}</Text>;
        if (line.startsWith('## ')) return <Text key={i} style={{ fontSize: 20, fontWeight: '700', marginTop: space.md, color: colors.text }}>{line.slice(3)}</Text>;
        const bullet = /^(\s*)(- |\d+\. )/.exec(line);
        const body = bullet ? line.slice(bullet[0].length) : line;
        return (
          <Text key={i} style={{ fontSize: 16, lineHeight: 23, color: colors.text, paddingLeft: bullet ? space.md : 0 }}>
            {bullet ? (bullet[2] === '- ' ? '•  ' : bullet[2]) : ''}
            {inline(body)}
          </Text>
        );
      })}
    </View>
  );
}

function inline(s: string) {
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith('**') ? (
      <Text key={i} style={{ fontWeight: '700' }}>{p.slice(2, -2)}</Text>
    ) : p.startsWith('`') ? (
      <Text key={i} style={{ fontFamily: 'Courier' }}>{p.slice(1, -1)}</Text>
    ) : (
      p
    ),
  );
}
