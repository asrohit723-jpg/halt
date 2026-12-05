import { Pressable, View } from 'react-native';
import { Text } from '@/lib/text';
import { useTranslation } from 'react-i18next';

import i18n from '@/i18n';
import { approxOnly, money, time } from '@/lib/format';
import type { SpotCardData } from '@/lib/planner';
import { colors, space, type } from '@/lib/theme';
import { Button, Rating, Row, SpotPhoto } from './ui';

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

/** Short price for a map pill. */
export function pillPrice(c: SpotCardData, currency: string) {
  return money(c.price, currency);
}

/** Listing card: big photo, name + rating, grey detail lines, bold total, Reserve. */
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
  const hours = c.is_24h ? t('results.open247') : c.closes_at ? t('results.openUntil', { time: time(c.closes_at, c.timezone) }) : '';
  const badge = c.is_featured ? t('results.featured') : rank === 1 ? t('results.bestMatch') : null;
  // Hours are already on their own line, so hours-type reasons are not repeated here.
  const shown = { ...c, reasons: c.reasons.filter((r) => r !== 'open_24_7' && r !== 'open_late') };
  const reasons = shown.reasons.length ? reasonLine(shown, ctx) : null;
  return (
    <View style={{ marginBottom: space.xxl }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={c.name}>
        {/* A real photo gets room; a spot without one gets a short tinted strip instead of a big empty box. */}
        <SpotPhoto uri={c.storefront_url} seed={c.id} spotType={c.type} height={210} badge={badge} />
        <View style={{ marginTop: space.md, gap: 2 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>
              {c.name}
            </Text>
            <Rating avg={c.rating_avg} count={c.rating_count} size={14} />
          </Row>
          <Text style={type.small}>
            {t(`spotType.${c.type}`)} · {anchor}
          </Text>
          <Text style={type.small}>
            {[hours, t('results.freeSlots', { count: c.free_slots })].filter(Boolean).join(' · ')}
          </Text>
          {reasons ? <Text style={[type.small, { color: colors.text, fontWeight: '500' }]}>{reasons}</Text> : null}
          {c.ai_summary ? (
            <Text style={[type.small, { fontStyle: 'italic' }]} numberOfLines={2}>
              “{c.ai_summary}”
            </Text>
          ) : null}
          {c.offer_text ? <Text style={[type.small, { color: colors.accent, fontWeight: '600' }]}>🎁 {c.offer_text}</Text> : null}
        </View>
      </Pressable>
      <Row style={{ marginTop: space.md, justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, color: colors.text }}>
            <Text style={{ fontWeight: '700' }}>{money(c.price, currency)}</Text> {t('results.totalSuffix')}
          </Text>
          <Text style={type.tiny}>
            {[approxOnly(c.price, currency, display), t('results.collectByShort', { time: time(c.collect_by, c.timezone) })].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {onReserve ? <Button title={t('results.reserve')} onPress={onReserve} style={{ minHeight: 44, paddingHorizontal: space.lg }} /> : null}
      </Row>
    </View>
  );
}
