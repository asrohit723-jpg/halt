import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';

import en from './en';
import de from './de';
import hi from './hi';
import ta from './ta';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ta', label: 'தமிழ்' },
] as const;

export type Lang = (typeof LANGUAGES)[number]['code'];

export function deviceLanguage(): Lang {
  const code = getLocales()[0]?.languageCode ?? 'en';
  return (LANGUAGES.some((l) => l.code === code) ? code : 'en') as Lang;
}

export function deviceRegion(): string | null {
  return getLocales()[0]?.regionCode ?? null;
}

// eslint-disable-next-line import/no-named-as-default-member -- the default export is the i18next instance; .use() on it is the documented setup
i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, de: { translation: de }, hi: { translation: hi }, ta: { translation: ta } },
  lng: deviceLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
