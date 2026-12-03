// Booking QR payloads are cached on the device so "Show pickup code" works in airplane mode.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { callFn } from './api';

const key = (id: string) => `halt_qr_${id}`;

export function useOfflineQr(bookingId: string | undefined, enabled = true) {
  const [qr, setQr] = useState<{ qr: string; booking_code: string } | null>(null);
  useEffect(() => {
    if (!bookingId || !enabled) return;
    let alive = true;
    (async () => {
      try {
        const cached = await AsyncStorage.getItem(key(bookingId));
        if (cached && alive) setQr(JSON.parse(cached));
      } catch {
        /* ignore */
      }
      try {
        const fresh = await callFn<{ qr: string; booking_code: string }>('booking_qr', { booking_id: bookingId }, { mutating: false });
        if (!alive) return;
        setQr(fresh);
        await AsyncStorage.setItem(key(bookingId), JSON.stringify(fresh));
      } catch {
        /* offline: keep the cached one */
      }
    })();
    return () => {
      alive = false;
    };
  }, [bookingId, enabled]);
  return qr;
}
