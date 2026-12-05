// Pricing. All amounts are integers in the currency's minor unit (paise, pence).
// Prices are tax-inclusive. The server is the only place a price is computed for money;
// the app may call `estimate` only to display an estimate.

export interface MarketPricing {
  currency: string;
  first_block_price: number; // minor units, per bag
  first_block_hours: number;
  hourly_price: number; // minor units, per bag per further hour
  daily_cap: number; // minor units, per bag per 24 h block
  host_min_per_bag: number; // minor units
  tax_rate: number; // 0.18 = 18 %
  stripe_min_charge?: number; // minor units
}

/**
 * The market's prices with the spot's own price applied. A host sets the first-block price per bag;
 * the extra-hour rate, the daily cap and the host minimum scale by the same factor.
 */
export function spotPricing<M extends MarketPricing>(m: M, spot: { price_first_block?: number | null } | null | undefined): M {
  const p = spot?.price_first_block;
  if (!p || p === m.first_block_price) return m;
  const f = p / m.first_block_price;
  // Whole rupees in India (no paise on a price tag); pence elsewhere.
  const unit = m.currency === 'INR' ? 100 : 1;
  const r = (x: number) => Math.max(unit, Math.round((x * f) / unit) * unit);
  return { ...m, first_block_price: p, hourly_price: r(m.hourly_price), daily_cap: r(m.daily_cap), host_min_per_bag: r(m.host_min_per_bag) };
}

const HOUR = 3_600_000;
const DAY_HOURS = 24;

/** Billable whole hours: any part of an hour counts as a full hour, minimum 1. */
export function billableHours(ms: number): number {
  return Math.max(1, Math.ceil(Math.max(0, ms) / HOUR - 1e-9));
}

function blockPrice(m: MarketPricing, hours: number): number {
  if (hours <= 0) return 0;
  const extra = Math.max(0, hours - m.first_block_hours);
  return Math.min(m.daily_cap, m.first_block_price + extra * m.hourly_price);
}

/** Price for one bag stored for `ms` milliseconds. The cap applies per 24-hour block. */
export function priceForBag(m: MarketPricing, ms: number): number {
  const h = billableHours(ms);
  const fullDays = Math.floor(h / DAY_HOURS);
  const rest = h % DAY_HOURS;
  return fullDays * m.daily_cap + blockPrice(m, rest);
}

/** Estimate for `bags` bags from dropAt to collectBy (epoch ms). */
export function estimate(m: MarketPricing, bags: number, dropAt: number, collectBy: number): number {
  return bags * priceForBag(m, collectBy - dropAt);
}

/** Lowest possible price for `bags` bags (first block). */
export function fromPrice(m: MarketPricing, bags: number): number {
  return bags * m.first_block_price;
}

/** Card hold = daily cap × bags × (planned days + 1), at most 3 days. */
export function holdAmount(m: MarketPricing, bags: number, dropAt: number, collectBy: number): number {
  const plannedDays = Math.floor(Math.max(0, collectBy - dropAt) / (DAY_HOURS * HOUR));
  const days = Math.min(3, plannedDays + 1);
  return m.daily_cap * bags * days;
}

/** Tax included in a tax-inclusive amount. */
export function taxPortion(amount: number, taxRate: number): number {
  return amount - Math.round(amount / (1 + taxRate));
}

export interface Split {
  total: number;
  tax: number;
  net: number; // excluding tax
  host: number;
  platform: number;
}

/**
 * Halt's commission on the price excluding tax. The host keeps the rest (80 %), never below the
 * market's minimum per bag; Halt pays the card fees out of its commission.
 */
export const HALT_COMMISSION = 0.2;

export function revenueSplit(m: MarketPricing, total: number, bags: number): Split {
  const net = Math.round(total / (1 + m.tax_rate));
  const tax = total - net;
  const hostMin = m.host_min_per_bag * bags;
  const host = Math.min(net, Math.max(Math.round(net * (1 - HALT_COMMISSION)), hostMin));
  return { total, tax, net, host, platform: net - host };
}

/** Amount actually sent to Stripe for capture, respecting the currency minimum. */
export function captureAmount(m: MarketPricing, amount: number): { amount: number; raisedToMinimum: boolean } {
  const min = m.stripe_min_charge ?? 50;
  if (amount > 0 && amount < min) return { amount: min, raisedToMinimum: true };
  return { amount, raisedToMinimum: false };
}

/** Split a charge between credits (used first) and the card. */
export function applyCredits(amount: number, creditBalance: number): { fromCredits: number; fromCard: number } {
  const fromCredits = Math.max(0, Math.min(amount, creditBalance));
  return { fromCredits, fromCard: amount - fromCredits };
}

// ---------------------------------------------------------------- Halt Coins
// One coin is worth `coinValue` minor units of the market currency (₹1 = 100 paise, 1p = 1 penny).

/** Coins needed to cover `amount` (rounded up: part of a coin counts as a coin). */
export function coinsFor(amount: number, coinValue: number): number {
  return Math.max(0, Math.ceil(amount / coinValue));
}

/** Money value of `coins`, never more than `cap` when given. */
export function coinMoney(coins: number, coinValue: number, cap?: number): number {
  const v = Math.max(0, coins) * coinValue;
  return cap === undefined ? v : Math.min(v, cap);
}

/** Coins in a pack bought for `price`: 500+ coins get 5 % extra, 1000+ get 10 % extra. */
export function packCoins(price: number, coinValue: number): number {
  const base = Math.floor(price / coinValue);
  const bonus = base >= 1000 ? 0.1 : base >= 500 ? 0.05 : 0;
  return base + Math.floor(base * bonus);
}

export const REWARD_RATE = 0.05;

/** Reward for a stay: 5 % of what was paid by card, in whole coins. */
export function rewardCoins(paidByCard: number, coinValue: number): number {
  return Math.max(0, Math.floor((paidByCard * REWARD_RATE) / coinValue));
}

/** Very small static table for approximate display-currency figures. Not used for money. */
export const APPROX_RATES_PER_USD: Record<string, number> = {
  USD: 1,
  INR: 84,
  GBP: 0.79,
  EUR: 0.93,
};

export function approxConvert(amountMinor: number, from: string, to: string): number | null {
  const a = APPROX_RATES_PER_USD[from];
  const b = APPROX_RATES_PER_USD[to];
  if (!a || !b) return null;
  return Math.round((amountMinor / a) * b);
}
