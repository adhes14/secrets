import React, { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { useVault } from '../state/VaultContext';
import type { LanguagePreference, ResolvedLanguage } from '../types/vault';
import {
  translate,
  translateError as translateErrorWithLang,
  type TranslationKey,
} from './index';

interface I18nContextValue {
  language: ResolvedLanguage;
  preference: LanguagePreference;
  setLanguage: (pref: LanguagePreference) => Promise<void>;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  formatDateTime: (iso: string) => string;
  formatTime: (iso: string) => string;
  translateError: (err: unknown, fallbackKey: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { appPrefs, resolvedLanguage, updatePreferences } = useVault();

  useEffect(() => {
    document.documentElement.lang = resolvedLanguage;
    document.title = translate(resolvedLanguage, 'app.documentTitle');
  }, [resolvedLanguage]);

  const setLanguage = useCallback(
    async (pref: LanguagePreference) => {
      await updatePreferences({ language: pref });
    },
    [updatePreferences]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(resolvedLanguage, key, params),
    [resolvedLanguage]
  );

  const formatDateTime = useCallback(
    (iso: string) => {
      try {
        return new Date(iso).toLocaleString(resolvedLanguage);
      } catch {
        return iso;
      }
    },
    [resolvedLanguage]
  );

  const formatTime = useCallback(
    (iso: string) => {
      try {
        return new Date(iso).toLocaleTimeString(resolvedLanguage);
      } catch {
        return iso;
      }
    },
    [resolvedLanguage]
  );

  const translateError = useCallback(
    (err: unknown, fallbackKey: TranslationKey) =>
      translateErrorWithLang(err, resolvedLanguage, fallbackKey),
    [resolvedLanguage]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      language: resolvedLanguage,
      preference: appPrefs.language,
      setLanguage,
      t,
      formatDateTime,
      formatTime,
      translateError,
    }),
    [appPrefs.language, formatDateTime, formatTime, resolvedLanguage, setLanguage, t, translateError]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider.');
  }
  return ctx;
}
