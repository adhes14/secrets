import { PASSPHRASE_WORDLIST } from './wordlist';

const UPPERCASE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWERCASE_CHARS = 'abcdefghijklmnopqrstuvwxyz';
const NUMBER_CHARS = '0123456789';
const SYMBOL_CHARS = '!@#$%^&*()-_=+[]{};:,.?/';
const AMBIGUOUS_CHARS = new Set(['0', 'O', '1', 'l', 'I', '|']);

export interface RandomPasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

export interface PassphraseOptions {
  wordCount: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export interface PasswordStrengthReport {
  entropyBits: number;
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  crackTimeEstimate: string;
}

/**
 * Cryptographically unbiased uniform integer in [0, max).
 * Uses rejection sampling over 32-bit unsigned CSPRNG output.
 */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error('max must be a positive integer');
  }
  if (max === 1) {
    return 0;
  }
  const range = 0x100000000;
  const limit = Math.floor(range / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    const val = buf[0];
    if (val < limit) {
      return val % max;
    }
  }
}

export function secureShuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function filterAmbiguous(chars: string, excludeAmbiguous: boolean): string {
  if (!excludeAmbiguous) return chars;
  return [...chars].filter((ch) => !AMBIGUOUS_CHARS.has(ch)).join('');
}

export function generateRandomPassword(options: RandomPasswordOptions): string {
  const length = Math.max(8, Math.min(128, Math.round(options.length)));

  const pools: string[] = [];
  if (options.uppercase) pools.push(filterAmbiguous(UPPERCASE_CHARS, options.excludeAmbiguous));
  if (options.lowercase) pools.push(filterAmbiguous(LOWERCASE_CHARS, options.excludeAmbiguous));
  if (options.numbers) pools.push(filterAmbiguous(NUMBER_CHARS, options.excludeAmbiguous));
  if (options.symbols) pools.push(filterAmbiguous(SYMBOL_CHARS, options.excludeAmbiguous));

  const validPools = pools.filter((p) => p.length > 0);
  if (validPools.length === 0) {
    throw new Error('Select at least one character set to generate a password.');
  }

  const combinedPool = validPools.join('');
  const chars: string[] = [];

  // Guarantee at least one character from each enabled set when length permits
  for (const pool of validPools) {
    if (chars.length < length) {
      chars.push(pool[randomInt(pool.length)]);
    }
  }

  while (chars.length < length) {
    chars.push(combinedPool[randomInt(combinedPool.length)]);
  }

  return secureShuffle(chars).join('');
}

export function generatePassphrase(options: PassphraseOptions): string {
  const wordCount = Math.max(3, Math.min(12, Math.round(options.wordCount)));
  const words: string[] = [];
  for (let i = 0; i < wordCount; i += 1) {
    const raw = PASSPHRASE_WORDLIST[randomInt(PASSPHRASE_WORDLIST.length)];
    words.push(options.capitalize ? raw[0].toUpperCase() + raw.slice(1) : raw);
  }

  if (options.includeNumber && words.length > 0) {
    const targetIdx = randomInt(words.length);
    const num = randomInt(100);
    words[targetIdx] = `${words[targetIdx]}${num}`;
  }

  return words.join(options.separator);
}

export function calculateRandomConfigEntropy(options: RandomPasswordOptions): number {
  let poolSize = 0;
  if (options.uppercase) poolSize += filterAmbiguous(UPPERCASE_CHARS, options.excludeAmbiguous).length;
  if (options.lowercase) poolSize += filterAmbiguous(LOWERCASE_CHARS, options.excludeAmbiguous).length;
  if (options.numbers) poolSize += filterAmbiguous(NUMBER_CHARS, options.excludeAmbiguous).length;
  if (options.symbols) poolSize += filterAmbiguous(SYMBOL_CHARS, options.excludeAmbiguous).length;
  if (poolSize <= 1) return 0;
  const length = Math.max(1, Math.min(128, Math.round(options.length)));
  return Math.round(length * Math.log2(poolSize) * 10) / 10;
}

export function calculatePassphraseConfigEntropy(options: PassphraseOptions): number {
  const wordCount = Math.max(1, Math.min(12, Math.round(options.wordCount)));
  const wordBits = wordCount * Math.log2(PASSPHRASE_WORDLIST.length);
  const numberBits = options.includeNumber ? Math.log2(100) + Math.log2(wordCount) : 0;
  return Math.round((wordBits + numberBits) * 10) / 10;
}

export function estimatePasswordEntropyBits(password: string): number {
  if (!password) return 0;
  let hasLower = false;
  let hasUpper = false;
  let hasDigit = false;
  let hasSymbol = false;

  for (const ch of password) {
    if (ch >= 'a' && ch <= 'z') hasLower = true;
    else if (ch >= 'A' && ch <= 'Z') hasUpper = true;
    else if (ch >= '0' && ch <= '9') hasDigit = true;
    else hasSymbol = true;
  }

  let poolSize = 0;
  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasDigit) poolSize += 10;
  if (hasSymbol) poolSize += 32;
  if (poolSize <= 1) return 0;

  const uniqueChars = new Set(password).size;
  const diversityFactor = password.length > 0 ? Math.min(1, (uniqueChars / password.length) * 1.15) : 1;
  return Math.round(password.length * Math.log2(poolSize) * diversityFactor * 10) / 10;
}

function formatCrackTime(entropyBits: number): string {
  if (entropyBits <= 0) return 'Instant';
  // Assume fast offline attacker at 10^10 guesses/sec (average 2^(entropy - 1) guesses)
  const seconds = Math.pow(2, Math.max(0, entropyBits - 1)) / 1e10;
  if (seconds < 1) return 'Less than 1 second';
  if (seconds < 60) return `${Math.round(seconds)} seconds`;
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.round(minutes)} minutes`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)} hours`;
  const days = hours / 24;
  if (days < 365) return `${Math.round(days)} days`;
  const years = days / 365.25;
  if (years < 1000) return `${Math.round(years)} years`;
  if (years < 1e6) return `${Math.round(years / 1000)}k years`;
  if (years < 1e9) return `${Math.round(years / 1e6)}M years`;
  return 'Centuries+';
}

export function evaluateEntropyReport(entropyBits: number): PasswordStrengthReport {
  let score: 0 | 1 | 2 | 3 | 4;
  let label: PasswordStrengthReport['label'];

  if (entropyBits < 36) {
    score = 0;
    label = 'Very Weak';
  } else if (entropyBits < 56) {
    score = 1;
    label = 'Weak';
  } else if (entropyBits < 75) {
    score = 2;
    label = 'Fair';
  } else if (entropyBits < 100) {
    score = 3;
    label = 'Strong';
  } else {
    score = 4;
    label = 'Very Strong';
  }

  return {
    entropyBits,
    score,
    label,
    crackTimeEstimate: formatCrackTime(entropyBits),
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthReport {
  return evaluateEntropyReport(estimatePasswordEntropyBits(password));
}

export const MASTER_PASSWORD_MIN_LENGTH = 12;
export const MASTER_PASSWORD_MIN_ENTROPY_BITS = 56;
export const MASTER_PASSWORD_RECOMMENDED_ENTROPY_BITS = 75;

export type MasterPasswordValidationError = 'TOO_SHORT' | 'TOO_WEAK' | 'TRIVIAL_PATTERN';

export interface MasterPasswordValidationResult {
  valid: boolean;
  error: MasterPasswordValidationError | null;
  warning: 'BELOW_RECOMMENDED' | null;
  report: PasswordStrengthReport;
}

function isTrivialPattern(password: string): boolean {
  const uniqueChars = new Set(password).size;
  if (uniqueChars <= 3) {
    return true;
  }
  // Check simple ascending/descending character runs covering the entire password
  let sequentialCount = 0;
  for (let i = 1; i < password.length; i += 1) {
    const diff = password.charCodeAt(i) - password.charCodeAt(i - 1);
    if (diff === 1 || diff === -1 || diff === 0) {
      sequentialCount += 1;
    }
  }
  if (sequentialCount >= password.length - 2) {
    return true;
  }
  return false;
}

export function validateMasterPassword(password: string): MasterPasswordValidationResult {
  const report = evaluatePasswordStrength(password);

  if (password.length < MASTER_PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      error: 'TOO_SHORT',
      warning: null,
      report,
    };
  }

  if (isTrivialPattern(password)) {
    return {
      valid: false,
      error: 'TRIVIAL_PATTERN',
      warning: null,
      report,
    };
  }

  if (report.entropyBits < MASTER_PASSWORD_MIN_ENTROPY_BITS) {
    return {
      valid: false,
      error: 'TOO_WEAK',
      warning: null,
      report,
    };
  }

  return {
    valid: true,
    error: null,
    warning:
      report.entropyBits < MASTER_PASSWORD_RECOMMENDED_ENTROPY_BITS ? 'BELOW_RECOMMENDED' : null,
    report,
  };
}
