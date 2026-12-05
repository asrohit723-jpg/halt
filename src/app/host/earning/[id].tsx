// One earning: the booking behind it, what the guest paid, Halt's fee and the host's share.
import { ScrollView, View } from 'react-native';
import { Text } from '@/lib/text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Chip, ErrorState, IconButton, SkeletonList } from '@/components/ui';
import { useEarnings } from '@/lib/earnings';
import { dateTime, money } from '@/lib/format';
import { useHostSpots } from '@/lib/queries';
import { colors, radius, space, type } from '@/lib/theme';

function Line({ k, v, strong, last }: { k: string; v: string; strong?: boolean; last?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: space.lg,
        paddingVertical: space.md,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.surfaceAlt,
      }}>
      <Text style={[type.small, strong && { color: colors.text, fontWeight: '700' }]}>{k}</Text>
      <Text
        style={[
          type.body,
          {
            flexShrink: 1,
            textAlign: 'right',
            fontWeight: strong ? '800' : '500',
          },
        ]}>
        {v}
      </Text>
    </View>
  );
}

export default function EarningDetail() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useEarnings();
  const spots = useHostSpots().data ?? [];
  const e = (q.data ?? []).find((r) => r.id === id);
  const b = e?.booking;
  const fee = e && b?.final_amount != null ? Math.max(0, b.final_amount - e.amount) : null;
  const tone = e?.status === 'available' ? 'success' : e?.status === 'paid' ? 'info' : 'warning';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
        }}>
        <IconButton icon="chevron-back" label={t('hostMoney.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(host)/earnings'))} />
        <Text style={type.h3}>{t('hostMoney.detailTitle')}</Text>
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: space.xl,
          paddingBottom: space.xxxl,
          width: '100%',
          maxWidth: 720,
          alignSelf: 'center',
        }}
        showsVerticalScrollIndicator={false}>
        {q.isLoading ? <SkeletonList count={2} /> : null}
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
        {!q.isLoading && !q.error && !e ? <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>{t('hostMoney.notFound')}</Text> : null}
        {e ? (
          <>
            <View
              style={{
                backgroundColor: colors.accent,
                borderRadius: radius.xl,
                padding: space.xl,
                gap: 6,
                alignItems: 'flex-start',
              }}>
              <Text
                style={{
                  color: 'rgba(255,255,255,0.8)',
                  fontSize: 14,
                  fontWeight: '600',
                }}>
                {t('hostMoney.yourShare')}
              </Text>
              <Text
                style={{
                  color: '#fff',
                  fontSize: 44,
                  lineHeight: 52,
                  fontWeight: '800',
                  letterSpacing: -1,
                }}>
                {money(e.amount, e.currency)}
              </Text>
              <Chip label={t(`earnings.${e.status}`)} tone={tone} />
              {e.available_at && e.status === 'on_hold' ? (
                <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>
                  {t('hostMoney.availableOn', {
                    date: dateTime(e.available_at),
                  })}
                </Text>
              ) : null}
            </View>

            <View
              style={{
                marginTop: space.lg,
                backgroundColor: colors.bg,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.border,
                paddingHorizontal: space.lg,
              }}>
              {b?.final_amount != null ? <Line k={t('hostMoney.gross')} v={money(b.final_amount, b.currency)} /> : null}
              {fee != null ? <Line k={t('hostMoney.haltFee')} v={`− ${money(fee, e.currency)}`} /> : null}
              <Line k={t('hostMoney.yourShare')} v={money(e.amount, e.currency)} strong last />
            </View>

            <View
              style={{
                marginTop: space.lg,
                backgroundColor: colors.bg,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.border,
                paddingHorizontal: space.lg,
              }}>
              <Line k={t('hostMoney.guest')} v={b?.traveller_first_name || '—'} />
              <Line k={t('hostMoney.bags')} v={String(b?.bag_count ?? '—')} />
              {b?.booking_code ? <Line k={t('hostMoney.code')} v={b.booking_code} /> : null}
              {spots.length > 1 && b ? <Line k={t('hostMoney.store')} v={spots.find((s) => s.id === b.spot_id)?.name ?? '—'} /> : null}
              <Line k={t('hostMoney.droppedOff')} v={dateTime(b?.checked_in_at ?? b?.drop_at)} />
              <Line k={t('hostMoney.collected')} v={dateTime(b?.released_at)} />
              <Line k={t('hostMoney.status')} v={t(`earnings.${e.status}`)} last />
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
