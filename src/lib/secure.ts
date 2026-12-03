// Pickup codes live only on the traveller's device, in secure storage (works offline).
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const key = (bookingId: string) => `pickup_${bookingId.replace(/[^a-zA-Z0-9]/g, '')}`;

export async function savePickupCode(bookingId: string, code: string) {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key(bookingId), code);
    } catch {
      /* storage blocked */
    }
    return;
  }
  await SecureStore.setItemAsync(key(bookingId), code);
}

export async function getPickupCode(bookingId: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key(bookingId));
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key(bookingId));
}

export async function clearPickupCode(bookingId: string) {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key(bookingId));
    } catch {
      /* ignore */
    }
    return;
  }
  await SecureStore.deleteItemAsync(key(bookingId));
}
