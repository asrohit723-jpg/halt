import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import BookingCard from '@/components/BookingCard';
import PreviewBanner from '@/components/PreviewBanner';
import { Button, EmptyState, ErrorState, Hero, Screen, SkeletonList, Small, SpotPhoto } from '@/components/ui';
import { dateTime, money } from '@/lib/format';
import { useMyBookings, type Booking } from '@/lib/queries';
import { colors, space, type } from '@/lib/theme';
import GuestPrompt from '@/components/GuestPrompt';
import { useAuth } from '@/lib/auth';

const ACTIVE = ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay', 'payment_failed'];

function Past({ b }: { b: Booking }) {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={() => router.push(`/booking/${b.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', gap: space.lg, alignItems: 'center', paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
      <SpotPhoto seed={b.spot_id} spotType={b.spots.type} height={56} style={{ width: 56 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h3} numberOfLines={1}>
          {b.spots.name}
        </Text>
        <Small>
          {dateTime(b.drop_at, b.spots.timezone)}
          {b.final_amount != null ? ` · ${money(b.final_amount, b.currency)}` : ''}
        </Small>
        <Small>{t(`status.${b.status}`)}</Small>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

function Bookings() {
  const { t } = useTranslation();
  const q = useMyBookings();
  const all = q.data ?? [];
  const active = all.filter((b) => ACTIVE.includes(b.status));
  const past = all.filter((b) => !ACTIVE.includes(b.status));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
        <PreviewBanner />
        <Hero>{t('tabs.bookings')}</Hero>
        {q.isLoading ? <SkeletonList count={3} height={104} /> : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
        {!q.isLoading && !all.length ? (
          <EmptyState
            icon="briefcase-outline"
            title={t('bookings.emptyTitle')}
            text={t('bookings.empty')}
            action={<Button title={t('bookings.startSearching')} variant="secondary" onPress={() => router.push('/(traveller)/home')} />}
          />
        ) : null}
        {active.length ? <Text style={[type.h2, { marginVertical: space.lg }]}>{t('bookings.active')}</Text> : null}
        {active.map((b) => (
          <BookingCard key={b.id} b={b} />
        ))}
        {past.length ? <Text style={[type.h2, { marginVertical: space.lg }]}>{t('bookings.past')}</Text> : null}
        {past.map((b) => (
          <Past key={b.id} b={b} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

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
