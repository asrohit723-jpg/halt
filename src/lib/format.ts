import i18n from '@/i18n';
import { approxConvert } from '@shared/pricing.ts';

const MINOR: Record<string, number> = { INR: 100, GBP: 100, EUR: 100, USD: 100 };

function locale() {
  const l = i18n.language || 'en';
  return l === 'en' ? 'en-IN' : l;
}

export function money(minor: number | null | undefined, currency: string): string {
  if (minor == null) return '—';
  const div = MINOR[currency] ?? 100;
  const major = minor / div;
  const whole = Number.isInteger(major);
  try {
    return new Intl.NumberFormat(locale(), {
      style: 'currency',
      currency,
      minimumFractionDigits: whole && currency === 'INR' ? 0 : 2,
      maximumFractionDigits: whole && currency === 'INR' ? 0 : 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(2)}`;
  }
}

/** "₹298 (≈ €3.30 approx.)" when the display currency differs. */
export function moneyWithApprox(minor: number | null | undefined, currency: string, display?: string | null): string {
  const base = money(minor, currency);
  if (minor == null || !display || display === currency) return base;
  const c = approxConvert(minor, currency, display);
  if (c == null) return base;
  return `${base} (≈ ${money(c, display)} ${i18n.t('common.approx')})`;
}

/** "≈ €3.30 approx." in the display currency, or null when it matches. */
export function approxOnly(minor: number | null | undefined, currency: string, display?: string | null): string | null {
  if (minor == null || !display || display === currency) return null;
  const c = approxConvert(minor, currency, display);
  return c == null ? null : `≈ ${money(c, display)} ${i18n.t('common.approx')}`;
}

export function time(t: string | number | Date | null | undefined, tz?: string): string {
  if (t == null) return '—';
  const d = new Date(t);
  try {
    return new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(d);
  } catch {
    return d.toLocaleTimeString();
  }
}

export function dateTime(t: string | number | Date | null | undefined, tz?: string): string {
  if (t == null) return '—';
  const d = new Date(t);
  try {
    return new Intl.DateTimeFormat(locale(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: tz,
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function cityOfTz(tz?: string | null): string {
  if (!tz) return '';
  const map: Record<string, string> = { 'Asia/Kolkata': 'Chennai', 'Europe/London': 'London' };
  return map[tz] ?? tz.split('/').pop()!.replace(/_/g, ' ');
}

export function durationMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}
