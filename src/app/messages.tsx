// Messages: every conversation the user has, as a traveller (with the store) or as a host (with a guest).
// Opened from the floating Messages button on the main screens; a row opens that booking's chat.
import { Pressable, StyleSheet, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Avatar, EmptyState, ErrorState, Screen, SkeletonList, SpotPhoto } from '@/components/ui';
import { type Conversation, useInbox } from '@/lib/chat';
import { dateTime, time } from '@/lib/format';
import { Text } from '@/lib/text';
import { colors, radius, space, type } from '@/lib/theme';

function when(iso: string, tz?: string) {
  const sameDay = new Date(iso).toDateString() === new Date().toDateString();
  return sameDay ? time(iso, tz) : dateTime(iso, tz);
}

function ConversationRow({ c }: { c: Conversation }) {
  const { t } = useTranslation();
  const b = c.booking;
  const tz = b.spots.timezone;
  const name = c.asTraveller ? b.spots.name : (b.traveller_first_name ?? t('chat.guest'));
  const context = c.asTraveller ? t('chat.dropoffAt', { when: when(b.drop_at, tz) }) : `${t('chat.bags', { count: b.bag_count })} · ${b.spots.name}`;
  const preview = !c.last ? t('chat.startHint') : c.lastMine ? t('chat.youSaid', { text: c.last.body }) : c.last.body;
  const bold = c.unread > 0;
  return (
    <Pressable
      onPress={() => router.push(`/chat/${b.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${preview}${bold ? `. ${t('chat.unread', { count: c.unread })}` : ''}`}
      style={(s) => [styles.row, (s.pressed || (s as { hovered?: boolean }).hovered) && { backgroundColor: colors.surface }]}
      testID={`conversation-${b.id}`}>
      {c.asTraveller ? (
        <SpotPhoto spotType={b.spots.type} seed={b.spots.id} height={52} style={{ width: 52, borderRadius: radius.sm }} />
      ) : (
        <Avatar name={name} size={52} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>
            {name}
          </Text>
          {c.last ? <Text style={[type.tiny, bold && { color: colors.accentBright, fontWeight: '700' }]}>{when(c.last.created_at, tz)}</Text> : null}
        </View>
        <Text style={type.tiny} numberOfLines={1}>
          {context}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={[type.small, { flex: 1 }, bold ? { color: colors.text, fontWeight: '600' } : !c.last && { fontStyle: 'italic' }]} numberOfLines={1}>
            {preview}
          </Text>
          {bold ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{c.unread > 9 ? '9+' : c.unread}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export default function Messages() {
  const { t } = useTranslation();
  const inbox = useInbox();
  const list = inbox.data ?? [];
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('chat.title') }} />
      {inbox.isLoading ? (
        <SkeletonList count={4} height={72} />
      ) : inbox.error ? (
        <ErrorState error={inbox.error} onRetry={() => inbox.refetch()} />
      ) : !list.length ? (
        <EmptyState icon="chatbubbles-outline" title={t('chat.inboxEmptyTitle')} text={t('chat.inboxEmptyText')} />
      ) : (
        <View style={{ marginHorizontal: -space.sm }}>
          {list.map((c) => (
            <ConversationRow key={c.booking.id} c={c} />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.sm, borderRadius: radius.md },
  badge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
