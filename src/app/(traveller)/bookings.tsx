// Bookings: Upcoming / Past tabs, a small trip summary, and past trips grouped by month as photo cards.
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import BookingCard from '@/components/BookingCard';
import PreviewBanner from '@/components/PreviewBanner';
import { Button, EmptyState, ErrorState, Screen, Segmented, SkeletonList, SpotPhoto } from '@/components/ui';
import { cityOfTz, money, time } from '@/lib/format';
import { useMyBookings, type Booking } from '@/lib/queries';
import { colors, radius, shadowSm, space, type } from '@/lib/theme';
import GuestPrompt from '@/components/GuestPrompt';
import { useAuth } from '@/lib/auth';
import i18n from '@/i18n';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed'];

/** Badge colours by outcome: green for done, red for problems, grey for the rest. */
function tone(status: string) {
  if (status === 'released') return { bg: colors.successSoft, fg: colors.success };
  if (['cancelled', 'rejected', 'payment_failed', 'disputed'].includes(status)) return { bg: colors.dangerSoft, fg: colors.danger };
  return { bg: colors.surface, fg: colors.muted };
}

function monthOf(iso: string, tz: string) {
  try {
    return new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric', timeZone: tz }).format(new Date(iso));
  } catch {
    return iso.slice(0, 7);
  }
}

function dayOf(iso: string, tz: string) {
  try {
    return new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function PastCard({ b }: { b: Booking }) {
  const { t } = useTranslation();
  const tz = b.spots.timezone;
  const c = tone(b.status);
  return (
    <Pressable
      onPress={() => router.push(`/booking/${b.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, shadowSm, pressed && { transform: [{ scale: 0.98 }] }]}>
      <SpotPhoto seed={b.spot_id} spotType={b.spots.type} height={88} style={{ width: 88 }} />
      <View style={{ flex: 1, gap: 3, justifyContent: 'center' }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={1}>
          {b.spots.name}
        </Text>
        <Text style={{ fontSize: 13, color: colors.muted }} numberOfLines={1}>
          {dayOf(b.drop_at, tz)} · {time(b.drop_at, tz)}–{time(b.released_at ?? b.collect_by, tz)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 2 }}>
          <View style={[styles.badge, { backgroundColor: c.bg }]}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: c.fg }}>{t(`status.${b.status}`)}</Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.muted }}>
            <Ionicons name="briefcase-outline" size={12} color={colors.muted} /> {t('common.bags', { count: b.bag_count })}
          </Text>
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', justifyContent: 'space-between', paddingVertical: 2 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{b.final_amount != null ? money(b.final_amount, b.currency) : ' '}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </View>
    </Pressable>
  );
}

function Stat({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }} numberOfLines={2}>
        {text}
      </Text>
    </View>
  );
}

function Bookings() {
  const { t } = useTranslation();
  const q = useMyBookings();
  const all = q.data ?? [];
  const active = all.filter((b) => ACTIVE.includes(b.status));
  const past = all.filter((b) => !ACTIVE.includes(b.status));
  const [tab, setTab] = useState<'upcoming' | 'past' | null>(null);
  const shown = tab ?? (active.length ? 'upcoming' : 'past');
  const done = past.filter((b) => b.status === 'released');
  const bags = done.reduce((a, b) => a + b.bag_count, 0);
  const cities = new Set(done.map((b) => cityOfTz(b.spots.timezone))).size;

  // Past trips grouped by month, newest first.
  const groups: { month: string; items: Booking[] }[] = [];
  for (const b of [...past].sort((x, y) => Date.parse(y.drop_at) - Date.parse(x.drop_at))) {
    const m = monthOf(b.drop_at, b.spots.timezone);
    const g = groups[groups.length - 1];
    if (g && g.month === m) g.items.push(b);
    else groups.push({ month: m, items: [b] });
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, paddingBottom: 120, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}>
        <PreviewBanner />
        <Text style={type.hero}>{t('tabs.bookings')}</Text>
        <Text style={[type.small, { marginTop: 2 }]}>{t('bookings.sub')}</Text>

        {q.isLoading ? (
          <View style={{ marginTop: space.xl }}>
            <SkeletonList count={3} height={104} />
          </View>
        ) : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}

        {!q.isLoading && !all.length ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Ionicons name="briefcase" size={34} color={colors.accent} />
            </View>
            <Text style={[type.h2, { textAlign: 'center' }]}>{t('bookings.emptyTitle')}</Text>
            <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>{t('bookings.emptyText')}</Text>
            <Button title={t('bookings.findSpot')} icon="search" onPress={() => router.push('/(traveller)/home')} style={{ alignSelf: 'stretch', marginTop: space.md }} />
          </View>
        ) : null}

        {all.length ? (
          <>
            {done.length ? (
              <View style={styles.stats}>
                <Stat icon="airplane-outline" text={t('bookings.trips', { count: done.length })} />
                <Stat icon="briefcase-outline" text={t('bookings.bagsStored', { count: bags })} />
                <Stat icon="location-outline" text={t('bookings.cities', { count: cities })} />
              </View>
            ) : null}
            <View style={{ marginTop: space.xl, marginBottom: space.lg }}>
              <Segmented<'upcoming' | 'past'>
                items={[
                  { key: 'upcoming', label: `${t('bookings.upcoming')}${active.length ? ` · ${active.length}` : ''}` },
                  { key: 'past', label: `${t('bookings.past')}${past.length ? ` · ${past.length}` : ''}` },
                ]}
                value={shown}
                onChange={setTab}
              />
            </View>

            {shown === 'upcoming' ? (
              active.length ? (
                active.map((b) => <BookingCard key={b.id} b={b} />)
              ) : (
                <EmptyState
                  icon="calendar-outline"
                  text={t('bookings.emptyText')}
                  action={<Button title={t('bookings.findSpot')} variant="secondary" onPress={() => router.push('/(traveller)/home')} />}
                />
              )
            ) : (
              groups.map((g) => (
                <View key={g.month} style={{ marginBottom: space.lg }}>
                  <Text style={styles.month}>{g.month}</Text>
                  <View style={{ gap: space.md }}>
                    {g.items.map((b) => (
                      <PastCard key={b.id} b={b} />
                    ))}
                  </View>
                </View>
              ))
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.sm,
    paddingRight: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  stats: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  stat: { flex: 1, gap: 6, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
  month: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: space.sm },
  empty: { alignItems: 'center', gap: space.md, marginTop: space.xxxl, paddingHorizontal: space.lg },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
});

/** Guests see a sign-in prompt here; everything else needs an account. */
export default function BookingsScreen() {
  const { session } = useAuth();
  const { t } = useTranslation();
  if (!session)
    return (
      <Screen>
        <GuestPrompt icon="briefcase-outline" title={t('explore.guestBookingsTitle')} text={t('explore.guestBookingsText')} />
      </Screen>
    );
  return <Bookings />;
}
