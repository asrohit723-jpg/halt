import type Ionicons from '@expo/vector-icons/Ionicons';

import type { SpotType } from './nearby';

/** Spot categories for Explore and its map; labels are explore.<key> strings. */
export type Cat = 'all' | Exclude<SpotType, 'other'>;
export const CATS: { key: Cat; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'all', icon: 'apps-outline' },
  { key: 'cafe', icon: 'cafe-outline' },
  { key: 'restaurant', icon: 'restaurant-outline' },
  { key: 'hotel', icon: 'bed-outline' },
  { key: 'shop', icon: 'storefront-outline' },
];
