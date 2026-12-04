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
    }),
    {
      name: 'halt-app',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ mode: s.mode, language: s.language, displayCurrency: s.displayCurrency, hostSpotId: s.hostSpotId }),
    },
  ),
);
