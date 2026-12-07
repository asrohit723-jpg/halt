import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type Mode = 'traveller' | 'host';

export interface PlanDraft {
  sentence: string;
  plan: any | null; // last plan response from the `plan` function
  mode: 'near_departure' | 'near_last_stop' | null;
  selected?: any | null; // the spot card chosen for Reserve
  collectOverride?: number | null; // "Collect by X instead" from the spot page
}

interface AppState {
  mode: Mode;
  setMode: (m: Mode) => void;
  language: string | null;
  setLanguage: (l: string | null) => void;
  displayCurrency: string | null;
  setDisplayCurrency: (c: string | null) => void;
  /** The host's selected store (host mode); null = the first one. */
  hostSpotId: string | null;
  setHostSpotId: (id: string | null) => void;
  draft: PlanDraft;
  setDraft: (d: Partial<PlanDraft>) => void;
  /** The city the traveller last picked on Home (remembered for when location is off); null = never picked. */
  browseCity: string | null;
  /** True while the traveller browses a picked city even though we know where they are. */
  cityMode: boolean;
  chooseCity: (city: string | null) => void;
  /** Home's optional filters: bags and a pick-up time (ms). Not remembered between launches. */
  nearbyBags: number | null;
  nearbyUntil: number | null;
  setNearbyFilters: (f: { bags?: number | null; until?: number | null }) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      mode: 'traveller',
      setMode: (mode) => set({ mode }),
      language: null,
      setLanguage: (language) => set({ language }),
      displayCurrency: null,
      setDisplayCurrency: (displayCurrency) => set({ displayCurrency }),
      hostSpotId: null,
      setHostSpotId: (hostSpotId) => set({ hostSpotId }),
      draft: { sentence: '', plan: null, mode: null },
      setDraft: (d) => set((s) => ({ draft: { ...s.draft, ...d } })),
      browseCity: null,
      cityMode: false,
      // Picking a city remembers it; null goes back to "near me" (the remembered city stays for next time).
      chooseCity: (city) => set((s) => (city ? { browseCity: city, cityMode: true } : { browseCity: s.browseCity, cityMode: false })),
      nearbyBags: null,
      nearbyUntil: null,
      setNearbyFilters: (f) => set((s) => ({ nearbyBags: f.bags !== undefined ? f.bags : s.nearbyBags, nearbyUntil: f.until !== undefined ? f.until : s.nearbyUntil })),
    }),
    {
      name: 'halt-app',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ mode: s.mode, language: s.language, displayCurrency: s.displayCurrency, hostSpotId: s.hostSpotId, browseCity: s.browseCity }),
    },
  ),
);
