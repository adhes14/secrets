import { describe, expect, it } from 'vitest';
import { VaultCryptoError } from '../crypto/vaultCrypto';
import { RemoteKeyWrapChangedError } from '../sync/syncManager';
import {
  detectSystemLanguage,
  formatCrackTimeLocalized,
  resolveLanguage,
  TRANSLATIONS,
  translate,
  translateError,
  translateStrengthLabel,
} from './index';

describe('i18n', () => {
  it('detects Spanish, Italian, and English from browser language lists', () => {
    expect(detectSystemLanguage(['es-BO', 'en-US'])).toBe('es');
    expect(detectSystemLanguage(['es'])).toBe('es');
    expect(detectSystemLanguage(['it-IT', 'en-US'])).toBe('it');
    expect(detectSystemLanguage(['it-CH'])).toBe('it');
    expect(detectSystemLanguage(['en-US', 'es-ES'])).toBe('en');
    expect(detectSystemLanguage(['fr-FR', 'es-MX'])).toBe('es');
    expect(detectSystemLanguage(['fr-FR', 'it'])).toBe('it');
    expect(detectSystemLanguage(['fr-FR', 'de-DE'])).toBe('en');
    expect(detectSystemLanguage([])).toBe('en');
  });

  it('resolves explicit language preferences over system language', () => {
    expect(resolveLanguage('es', ['en-US'])).toBe('es');
    expect(resolveLanguage('it', ['es-ES'])).toBe('it');
    expect(resolveLanguage('en', ['es-BO'])).toBe('en');
    expect(resolveLanguage('system', ['es-AR'])).toBe('es');
    expect(resolveLanguage('system', ['it-IT'])).toBe('it');
  });

  it('has complete non-empty key parity across en, es, and it dictionaries', () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    const esKeys = Object.keys(TRANSLATIONS.es).sort();
    const itKeys = Object.keys(TRANSLATIONS.it).sort();

    expect(esKeys).toEqual(enKeys);
    expect(itKeys).toEqual(enKeys);

    for (const key of enKeys) {
      const k = key as keyof typeof TRANSLATIONS.en;
      expect(TRANSLATIONS.en[k].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.es[k].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.it[k].trim().length).toBeGreaterThan(0);
    }
  });

  it('interpolates parameters across languages', () => {
    expect(translate('en', 'toast.folderCreated', { name: 'Bank' })).toBe('Folder "Bank" created.');
    expect(translate('es', 'toast.folderCreated', { name: 'Banco' })).toBe(
      'Carpeta "Banco" creada.'
    );
    expect(translate('it', 'toast.folderCreated', { name: 'Banca' })).toBe(
      'Cartella "Banca" creata.'
    );
  });

  it('localizes password strength labels and crack time estimates', () => {
    expect(translateStrengthLabel(4, 'en')).toBe('Very Strong');
    expect(translateStrengthLabel(4, 'es')).toBe('Muy fuerte');
    expect(translateStrengthLabel(4, 'it')).toBe('Molto forte');

    expect(formatCrackTimeLocalized(0, 'es')).toBe('Instantáneo');
    expect(formatCrackTimeLocalized(0, 'it')).toBe('Istantaneo');
    expect(formatCrackTimeLocalized(120, 'es')).toBe('Siglos+');
    expect(formatCrackTimeLocalized(120, 'it')).toBe('Secoli+');
  });

  it('translates known domain and crypto errors', () => {
    const invalidPw = new VaultCryptoError('INVALID_PASSWORD', 'raw');
    expect(translateError(invalidPw, 'es', 'unlock.errorUnlockFailed')).toContain('incorrecta');
    expect(translateError(invalidPw, 'it', 'unlock.errorUnlockFailed')).toContain('errata');

    const keyWrapErr = new RemoteKeyWrapChangedError();
    expect(translateError(keyWrapErr, 'es', 'sidebar.syncStatus.error')).toContain('dispositivo');
    expect(translateError(keyWrapErr, 'it', 'sidebar.syncStatus.error')).toContain('dispositivo');

    const persistedKeyWrapErr = new Error(keyWrapErr.message);
    expect(translateError(persistedKeyWrapErr, 'es', 'sidebar.syncStatus.error')).toContain('dispositivo');
    expect(translateError(persistedKeyWrapErr, 'it', 'sidebar.syncStatus.error')).toContain('dispositivo');
  });
});
