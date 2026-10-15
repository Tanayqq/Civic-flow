/**
 * Password Policy & Blocklist Validator for CivicFlow Registration
 *
 * Requirements:
 * 1. Minimum 15 characters (NIST SP 800-63B passphrase guideline).
 * 2. Allow spaces, paste, autofill, and password managers.
 * 3. Do NOT require complex combinations (no mandatory uppercase, lowercase, digit, or symbol).
 * 4. Maximum 72 bytes (UTF-8) to explicitly prevent silent truncation by bcrypt.
 *    Multibyte UTF-8 characters (e.g. Kannada script, emoji) count as 2-4 bytes each.
 * 5. Documented local blocklist of common weak passwords/phrases (case-insensitive).
 */

/**
 * Documented Blocklist of Common Passwords and Phrases
 * Each entry or pattern is documented below with its origin/rationale:
 */
export const COMMON_PASSWORDS_BLOCKLIST: string[] = [
  // Repeated English dictionary words & phrases
  'passwordpassword',          // 16 chars: doubling of the word "password"
  'password1234567',          // 15 chars: base word "password" + 7 sequential digits
  'password12345678',         // 16 chars: base word "password" + 8 sequential digits
  'password123456789',        // 17 chars: base word "password" + 9 sequential digits
  'adminadminadmin',          // 15 chars: tripling of "admin"
  'administrator123',         // 16 chars: role word + sequence
  'letmeinletmein1',          // 15 chars: repeated phrase + digit
  'welcome12345678',          // 16 chars: greeting + digits
  'changeme1234567',          // 15 chars: default template credential + digits
  'trustnoone12345',          // 15 chars: common cultural phrase + digits
  'iloveyouiloveyou',         // 16 chars: doubled phrase
  'correcthorsebatterystaple', // 25 chars: famous XKCD #936 passphrase commonly targeted in wordlists
  'bengaluru123456',          // 15 chars: pilot city name + sequence
  'civicflow123456',          // 15 chars: application name + sequence

  // Common sequential key walks and numeric loops
  '123456789012345',          // 15 chars: sequential number loop
  '1234567890123456',         // 16 chars: sequential numbers
  '0123456789012345',         // 16 chars: 0-prefixed sequence
  'qwertyuiopasdfg',          // 15 chars: top two keyboard rows
  'asdfghjklzxcvbn',          // 15 chars: home and bottom keyboard rows
  'abcdefghijklmno',          // 15 chars: alphabetical sequence
];

/**
 * Checks whether a password consists of repetitive single characters or simple 2-3 char cycles
 * (e.g. "aaaaaaaaaaaaaaa" or "abcabcabcabcabc")
 */
function isRepetitiveSequence(pwd: string): boolean {
  // All identical characters: e.g. "111111111111111" or "aaaaaaaaaaaaaaa"
  if (/^(.)\1+$/.test(pwd)) {
    return true;
  }
  // Repeated 2-character cycle: e.g. "abababababababa"
  if (/^(.{2})\1+$/.test(pwd)) {
    return true;
  }
  // Repeated 3-character cycle: e.g. "abcabcabcabcabc"
  if (/^(.{3})\1+$/.test(pwd)) {
    return true;
  }
  return false;
}

export interface PasswordValidationResult {
  isValid: boolean;
  error?: string;
  code?: 'MIN_LENGTH' | 'BYTE_LIMIT' | 'COMMON_PASSWORD' | 'REPETITIVE';
}

export function getUnicodeLength(str: string): number {
  return [...str].length;
}

export function validateNewPassword(password: string): PasswordValidationResult {
  // 1. Minimum Unicode code points check (spaces allowed, no trimming)
  const codePointsCount = getUnicodeLength(password || '');
  if (codePointsCount < 15) {
    return {
      isValid: false,
      code: 'MIN_LENGTH',
      error: 'Password must be at least 15 characters long.',
    };
  }

  // 2. Explicit UTF-8 byte limit check (bcrypt's 72-byte limit)
  const byteLength = Buffer.byteLength(password, 'utf8');
  if (byteLength > 72) {
    return {
      isValid: false,
      code: 'BYTE_LIMIT',
      error: 'Password exceeds the 72-byte limit (multibyte characters use multiple bytes). Please choose a shorter password.',
    };
  }

  // 3. Blocklist check (normalized lowercase, ignoring edge whitespace)
  const normalized = password.toLowerCase().trim();
  if (COMMON_PASSWORDS_BLOCKLIST.includes(normalized)) {
    return {
      isValid: false,
      code: 'COMMON_PASSWORD',
      error: 'This password is too common or easily guessable. Please choose a more unique passphrase.',
    };
  }

  // 4. Repetitive sequence check
  if (isRepetitiveSequence(normalized)) {
    return {
      isValid: false,
      code: 'REPETITIVE',
      error: 'Password cannot consist solely of repetitive characters or cycles.',
    };
  }

  return { isValid: true };
}
