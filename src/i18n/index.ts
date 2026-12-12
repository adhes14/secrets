import { VaultCryptoError } from '../crypto/vaultCrypto';
import { RemoteKeyWrapChangedError } from '../sync/syncManager';
import type { LanguagePreference, ResolvedLanguage } from '../types/vault';
import { en, type TranslationDict, type TranslationKey } from './en';
import { es } from './es';
import { it } from './it';

export type { TranslationDict, TranslationKey };

export const TRANSLATIONS: Record<ResolvedLanguage, TranslationDict> = {
  en,
  es,
  it,
};

export const LANGUAGE_STORAGE_KEY = 'secrets-lang-pref';

export function isLanguagePreference(value: unknown): value is LanguagePreference {
  return value === 'system' || value === 'en' || value === 'es' || value === 'it';
}

export function readCachedLanguagePreference(): LanguagePreference {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'system';
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguagePreference(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function writeCachedLanguagePreference(pref: LanguagePreference): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, pref);
    }
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

export function getSystemLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return ['en'];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return navigator.languages;
  }
  return navigator.language ? [navigator.language] : ['en'];
}

export function detectSystemLanguage(languages: readonly string[] = getSystemLanguages()): ResolvedLanguage {
  for (const tag of languages) {
    if (!tag) continue;
    const primary = tag.trim().toLowerCase().split(/[-_]/)[0];
    if (primary === 'es') return 'es';
    if (primary === 'it') return 'it';
    if (primary === 'en') return 'en';
  }
  return 'en';
}

export function resolveLanguage(
  preference: LanguagePreference,
  systemLanguages?: readonly string[]
): ResolvedLanguage {
  if (preference === 'en' || preference === 'es' || preference === 'it') {
    return preference;
  }
  return detectSystemLanguage(systemLanguages);
}

export function translate(
  lang: ResolvedLanguage,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const dict = TRANSLATIONS[lang] ?? TRANSLATIONS.en;
  let template = dict[key] ?? TRANSLATIONS.en[key] ?? key;
  if (!params) return template;

  for (const [paramKey, paramValue] of Object.entries(params)) {
    template = template.replaceAll(`{${paramKey}}`, String(paramValue));
  }
  return template;
}

export function formatCrackTimeLocalized(entropyBits: number, lang: ResolvedLanguage): string {
  if (entropyBits <= 0) return translate(lang, 'crackTime.instant');
  const seconds = Math.pow(2, Math.max(0, entropyBits - 1)) / 1e10;
  if (seconds < 1) return translate(lang, 'crackTime.lessThanSecond');
  if (seconds < 60) return translate(lang, 'crackTime.seconds', { count: Math.round(seconds) });
  const minutes = seconds / 60;
  if (minutes < 60) return translate(lang, 'crackTime.minutes', { count: Math.round(minutes) });
  const hours = minutes / 60;
  if (hours < 24) return translate(lang, 'crackTime.hours', { count: Math.round(hours) });
  const days = hours / 24;
  if (days < 365) return translate(lang, 'crackTime.days', { count: Math.round(days) });
  const years = days / 365.25;
  if (years < 1000) return translate(lang, 'crackTime.years', { count: Math.round(years) });
  if (years < 1e6) return translate(lang, 'crackTime.kYears', { count: Math.round(years / 1000) });
  if (years < 1e9) return translate(lang, 'crackTime.mYears', { count: Math.round(years / 1e6) });
  return translate(lang, 'crackTime.centuries');
}

export function translateStrengthLabel(
  score: 0 | 1 | 2 | 3 | 4,
  lang: ResolvedLanguage
): string {
  switch (score) {
    case 0:
      return translate(lang, 'strength.veryWeak');
    case 1:
      return translate(lang, 'strength.weak');
    case 2:
      return translate(lang, 'strength.fair');
    case 3:
      return translate(lang, 'strength.strong');
    case 4:
      return translate(lang, 'strength.veryStrong');
  }
}

export function translateError(
  err: unknown,
  lang: ResolvedLanguage,
  fallbackKey: TranslationKey
): string {
  if (err instanceof VaultCryptoError) {
    switch (err.code) {
      case 'INVALID_PASSWORD':
        return translate(lang, 'error.invalidPassword');
      case 'CORRUPTED_VAULT':
        return translate(lang, 'error.corruptedVault');
      case 'INVALID_FORMAT':
        return translate(lang, 'error.invalidFormat');
      case 'VAULT_MISMATCH':
        return translate(lang, 'error.vaultMismatch');
    }
  }
  if (err instanceof RemoteKeyWrapChangedError) {
    return translate(lang, 'error.remoteKeyWrapChanged');
  }
  if (err instanceof Error && err.message) {
    switch (err.message) {
      case 'Vault is locked.':
        return translate(lang, 'error.vaultLocked');
      case 'No local vault found.':
        return translate(lang, 'error.noLocalVault');
      case 'No Secrets vault was found in your Google Drive appDataFolder.':
        return translate(lang, 'error.noDriveVault');
      case 'Google Drive authorization is required to sync.':
        return translate(lang, 'error.needsReauth');
      case 'Sync retried 3 times due to concurrent remote updates. Please try again.':
        return translate(lang, 'error.syncRetryLimit');
      case 'Your master password was changed on another device. Unlock with your updated master password to sync.':
        return translate(lang, 'error.remoteKeyWrapChanged');
      default:
        return err.message;
    }
  }
  return translate(lang, fallbackKey);
}
