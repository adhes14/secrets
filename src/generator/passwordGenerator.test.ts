import { describe, expect, it } from 'vitest';
import {
  calculatePassphraseConfigEntropy,
  calculateRandomConfigEntropy,
  evaluatePasswordStrength,
  generatePassphrase,
  generateRandomPassword,
  randomInt,
} from './passwordGenerator';
import { PASSPHRASE_WORDLIST } from './wordlist';

describe('passwordGenerator', () => {
  it('has 512 unique lowercase words in the passphrase wordlist', () => {
    expect(PASSPHRASE_WORDLIST.length).toBe(512);
    const unique = new Set(PASSPHRASE_WORDLIST);
    expect(unique.size).toBe(512);
    for (const word of PASSPHRASE_WORDLIST) {
      expect(word).toMatch(/^[a-z]{3,9}$/);
    }
  });

  it('generates unbiased bounded random integers', () => {
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 1000; i += 1) {
      const value = randomInt(10);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(10);
      counts[value] += 1;
    }
    for (const count of counts) {
      expect(count).toBeGreaterThan(40);
    }
  });

  it('generates random passwords honoring exact length and character classes', () => {
    const pw = generateRandomPassword({
      length: 24,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
      excludeAmbiguous: false,
    });
    expect(pw).toHaveLength(24);
    expect(pw).toMatch(/[A-Z]/);
    expect(pw).toMatch(/[a-z]/);
    expect(pw).toMatch(/[0-9]/);
    expect(pw).toMatch(/[^A-Za-z0-9]/);
  });

  it('excludes ambiguous characters when requested', () => {
    for (let i = 0; i < 30; i += 1) {
      const pw = generateRandomPassword({
        length: 40,
        uppercase: true,
        lowercase: true,
        numbers: true,
        symbols: true,
        excludeAmbiguous: true,
      });
      expect(pw).not.toMatch(/[0O1lI|]/);
    }
  });

  it('throws if no character set is enabled', () => {
    expect(() =>
      generateRandomPassword({
        length: 16,
        uppercase: false,
        lowercase: false,
        numbers: false,
        symbols: false,
        excludeAmbiguous: false,
      })
    ).toThrow(/character set/i);
  });

  it('generates passphrases with configured word count, separator, capitalization, and number', () => {
    const phrase = generatePassphrase({
      wordCount: 5,
      separator: '-',
      capitalize: true,
      includeNumber: true,
    });
    const parts = phrase.split('-');
    expect(parts).toHaveLength(5);
    expect(parts.every((p) => /^[A-Z]/.test(p))).toBe(true);
    expect(parts.some((p) => /\d+$/.test(p))).toBe(true);
  });

  it('computes monotonic entropy and realistic strength ratings', () => {
    const weak = evaluatePasswordStrength('12345');
    const strong = evaluatePasswordStrength(
      generateRandomPassword({
        length: 20,
        uppercase: true,
        lowercase: true,
        numbers: true,
        symbols: true,
        excludeAmbiguous: false,
      })
    );
    expect(weak.score).toBe(0);
    expect(strong.score).toBeGreaterThanOrEqual(3);
    expect(strong.entropyBits).toBeGreaterThan(weak.entropyBits);

    const e12 = calculateRandomConfigEntropy({
      length: 12,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: false,
      excludeAmbiguous: false,
    });
    const e24 = calculateRandomConfigEntropy({
      length: 24,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: false,
      excludeAmbiguous: false,
    });
    expect(e24).toBeGreaterThan(e12);
    expect(
      calculatePassphraseConfigEntropy({
        wordCount: 6,
        separator: '-',
        capitalize: true,
        includeNumber: true,
      })
    ).toBeGreaterThan(50);
  });

  it('validates master passwords against minimum length, trivial patterns, and entropy', async () => {
    const { validateMasterPassword } = await import('./passwordGenerator');

    expect(validateMasterPassword('Short1!ab')).toMatchObject({
      valid: false,
      error: 'TOO_SHORT',
    });

    expect(validateMasterPassword('aaaaaaaaaaaa')).toMatchObject({
      valid: false,
      error: 'TRIVIAL_PATTERN',
    });

    expect(validateMasterPassword('123456789012')).toMatchObject({
      valid: false,
      error: 'TRIVIAL_PATTERN',
    });

    const strongPhrase = generatePassphrase({
      wordCount: 5,
      separator: '-',
      capitalize: true,
      includeNumber: true,
    });
    expect(validateMasterPassword(strongPhrase)).toMatchObject({
      valid: true,
      error: null,
      warning: null,
    });
  });
});
