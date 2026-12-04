import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { dateTime } from '@/lib/format';
import { colors, space } from '@/lib/theme';
import { Body, Small } from './ui';

const HIDDEN = new Set(['pickup_code_wrong', 'late_reminder', 'host_reminder', 'reviewed', 'demo_time_shift', 'flag_cleared', 'handover_set']);

export default function Timeline({ events, tz }: { events: { id: string; type: string; detail: any; created_at: string }[]; tz?: string }) {
  const { t } = useTranslation();
  const shown = events.filter((e) => !HIDDEN.has(e.type));
  return (
    <View style={{ gap: space.sm }}>
      {shown.map((e, i) => {
        let extra = '';
        if (e.type === 'bag_linked') extra = t('booking.bagStored', { n: e.detail?.position, tag: e.detail?.tag, desc: e.detail?.description ?? '—' });
        if (e.type === 'bag_released') extra = `${e.detail?.tag ?? ''} ${e.detail?.ai?.note ? `· ${e.detail.ai.note}` : ''}`;
        if (e.type === 'paid' && e.detail?.coins) extra = t('wallet.coins', { count: e.detail.coins });
        if (e.type === 'paid' && e.detail?.team) extra = e.detail.team;
        if (e.type === 'team_billed') extra = t('teams.hoursShort', { h: e.detail?.bag_hours ?? 0 });
        if (e.type === 'coins_refunded') extra = t('wallet.coins', { count: e.detail?.coins ?? 0 });
        if (e.type === 'host_wait') extra = e.detail?.reply === 'wait' ? t('booking.hostWaits', { time: dateTime(e.detail.until, tz) }) : t('booking.hostCantWait');
        return (
          <View key={e.id} style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ alignItems: 'center', width: 14 }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.ink, marginTop: 5 }} />
              {i < shown.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: colors.border }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: space.sm }}>
              <Body style={{ fontWeight: '600' }}>{e.type === 'bag_linked' ? extra : t(e.type === 'paid' && e.detail?.coins ? 'timeline.paidCoins' : e.type === 'paid' && e.detail?.team ? 'timeline.paidTeam' : `timeline.${e.type}`, { defaultValue: e.type })}</Body>
              {e.type !== 'bag_linked' && extra ? <Small>{extra}</Small> : null}
              <Small>{dateTime(e.created_at, tz)}</Small>
            </View>
          </View>
        );
      })}
    </View>
  );
}
