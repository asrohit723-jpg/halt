// In-app alerts: Supabase Realtime (RLS-filtered) + local notifications. Remote push is P2.
import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';

import i18n from '@/i18n';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { time } from './format';
import { isPreview } from './preview';

const native = Platform.OS !== 'web';

if (native) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function notifyNow(title: string, body?: string) {
  if (!native) return;
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) {
      const r = await Notifications.requestPermissionsAsync();
      if (!r.granted) return;
    }
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch {
    /* notifications unavailable */
  }
}

/** Reminders 3 h, 1 h and 30 min before the latest safe pickup time. */
export async function schedulePickupReminders(bookingId: string, leaveBy: number, tz?: string) {
  if (!native) return;
  try {
    const perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return;
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of existing) {
      if ((n.content.data as any)?.bookingId === bookingId) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    for (const before of [180, 60, 30]) {
      const at = leaveBy - before * 60_000;
      if (at <= Date.now()) continue;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: i18n.t('notify.leaveSoon'),
          body: i18n.t('notify.leaveBody', { time: time(leaveBy, tz) }),
          data: { bookingId },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
      });
    }
  } catch {
    /* ignore */
  }
}

/**
 * Subscribes to changes on bookings, bags and custody events the user can see (Realtime respects RLS)
 * and refreshes the screens. Status changes also raise a local notification.
 */
export function NotificationsBridge() {
  const { session } = useAuth();
  const qc = useQueryClient();
  useEffect(() => {
    if (!session || isPreview()) return;
    const ch = supabase
      .channel(`user-${session.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, (p: any) => {
        qc.invalidateQueries({ queryKey: ['bookings'] });
        qc.invalidateQueries({ queryKey: ['booking', p.new?.id] });
        qc.invalidateQueries({ queryKey: ['host'] });
        const was = p.old?.status;
        const now = p.new?.status;
        if (p.eventType === 'UPDATE' && was && now && was !== now) {
          if (p.new.traveller_id === session.user.id) notifyNow(i18n.t(`status.${now}`));
          else if (now === 'reserved') notifyNow(i18n.t('notify.newRequest'));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bags' }, (p: any) => {
        qc.invalidateQueries({ queryKey: ['booking', p.new?.booking_id] });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'custody_events' }, (p: any) => {
        qc.invalidateQueries({ queryKey: ['booking', p.new?.booking_id] });
        qc.invalidateQueries({ queryKey: ['host'] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [session, qc]);
  return null;
}
