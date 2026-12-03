import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';

import i18n from '@/i18n';
import { moneyWithApprox, time } from '@/lib/format';
import type { SpotCardData } from '@/lib/planner';
import { colors, radius, space } from '@/lib/theme';
import { Button, Card, Chip, Row, Small } from './ui';

/** Reason line built in code from the reason codes and the spot's real fields. */
export function reasonLine(c: SpotCardData, ctx: { departure: string; lastStop: string | null }) {
  return c.reasons
    .map((r) => {
      switch (r) {
        case 'open_late':
          return c.closes_at ? i18n.t('reason.open_late', { time: time(c.closes_at, c.timezone) }) : null;
        case 'near_last_stop':
          return i18n.t('reason.near_last_stop', { min: c.from_last_stop_min, place: ctx.lastStop ?? ctx.departure });
        case 'near_departure':
          return i18n.t('reason.near_departure', { min: c.to_departure_min, place: ctx.departure });
        default:
          return i18n.t(`reason.${r}`);
      }
    })
    .filter(Boolean)
    .join(' · ');
}

export default function SpotCard({
  c,
  mode,
  ctx,
  currency,
  display,
  rank,
  onReserve,
  onOpen,
}: {
  c: SpotCardData;
  mode: 'near_departure' | 'near_last_stop';
  ctx: { departure: string; lastStop: string | null };
  currency: string;
  display?: string | null;
  rank?: number;
  onReserve?: () => void;
  onOpen?: () => void;
}) {
  const { t } = useTranslation();
  const anchor =
    mode === 'near_last_stop' && ctx.lastStop
      ? t('results.fromAnchor', { min: c.from_last_stop_min, place: ctx.lastStop })
      : t('reason.near_departure', { min: c.to_departure_min, place: ctx.departure });
  return (
    <Card>
      <Pressable onPress={onOpen} accessibilityRole="button" style={{ gap: space.sm }}>
        {c.storefront_url ? (
          <Image source={{ uri: c.storefront_url }} style={{ height: 140, borderRadius: radius.md }} contentFit="cover" />
        ) : null}
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>
              {rank ? `${rank}. ` : ''}
              {c.name}
            </Text>
            <Small>
              {t(`spotType.${c.type}`)} · {c.rating_count ? t('results.rating', { rating: Number(c.rating_avg).toFixed(1), count: c.rating_count }) : t('results.newSpot')}
            </Small>
          </View>
          {c.is_featured ? <Chip label={t('results.featured')} tone="success" /> : null}
        </Row>
        <Text style={{ fontSize: 16, color: colors.text, fontWeight: '600' }}>{anchor}</Text>
        <Small>{c.is_24h ? t('results.open247') : c.closes_at ? t('results.openUntil', { time: time(c.closes_at, c.timezone) }) : ''}</Small>
        {c.reasons.length ? <Text style={{ fontSize: 15, color: colors.accent, fontWeight: '600' }}>{reasonLine(c, ctx)}</Text> : null}
        {c.ai_summary ? <Text style={{ fontSize: 15, color: colors.muted, fontStyle: 'italic' }}>“{c.ai_summary}”</Text> : null}
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{t('results.price', { price: moneyWithApprox(c.price, currency, display) })}</Text>
          <Small>{t('results.freeSlots', { count: c.free_slots })}</Small>
        </Row>
        {c.offer_text ? <Chip label={c.offer_text} tone="info" icon="🎁" /> : null}
      </Pressable>
      {onReserve ? <Button title={t('results.reserve')} onPress={onReserve} /> : null}
    </Card>
  );
}
