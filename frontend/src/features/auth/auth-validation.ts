/**
 * Frontend Auth Validation Helpers for CivicFlow
 *
 * Requirements:
 * 1. Indian mobile numbers: optional; when supplied, validate and normalize (+91 format).
 * 2. Password: min 15 characters, max 72 bytes (UTF-8 byte length), spaces allowed, check common blocklist.
 */

export const COMMON_PASSWORDS_BLOCKLIST: string[] = [
  'passwordpassword',
  'password1234567',
  'password12345678',
  'password123456789',
  'adminadminadmin',
  'administrator123',
  'letmeinletmein1',
  'welcome12345678',
  'changeme1234567',
  'trustnoone12345',
  'iloveyouiloveyou',
  'correcthorsebatterystaple',
  'bengaluru123456',
  'civicflow123456',
  '123456789012345',
  '1234567890123456',
  '0123456789012345',
  'qwertyuiopasdfg',
  'asdfghjklzxcvbn',
  'abcdefghijklmno',
];

function isRepetitiveSequence(pwd: string): boolean {
  if (/^(.)\1+$/.test(pwd)) return true;
  if (/^(.{2})\1+$/.test(pwd)) return true;
  if (/^(.{3})\1+$/.test(pwd)) return true;
  return false;
}

export function validateIndianPhone(phone?: string | null): {
  isValid: boolean;
  normalized?: string;
  errorKey?: string;
} {
  if (!phone || phone.trim() === '') {
    return { isValid: true };
  }

  const trimmed = phone.trim();
  if (/[^0-9+\s\-()]/.test(trimmed)) {
    return { isValid: false, errorKey: 'auth.invalidPhone' };
  }

  const cleaned = trimmed.replace(/[\s\-()]/g, '');
  let mobileDigits = cleaned;

  if (cleaned.startsWith('+91')) {
    mobileDigits = cleaned.substring(3);
  } else if (cleaned.startsWith('+')) {
    return { isValid: false, errorKey: 'auth.invalidPhone' };
  } else if (cleaned.length === 12 && cleaned.startsWith('91')) {
    mobileDigits = cleaned.substring(2);
  } else if (cleaned.length === 11 && cleaned.startsWith('0')) {
    mobileDigits = cleaned.substring(1);
  }

  if (!/^[6-9]\d{9}$/.test(mobileDigits)) {
    return { isValid: false, errorKey: 'auth.invalidPhone' };
  }

  return { isValid: true, normalized: `+91${mobileDigits}` };
}

export function getUnicodeLength(str: string): number {
  return [...str].length;
}

export function validatePassword(password: string): {
  isValid: boolean;
  errorKey?: string;
} {
  const codePointsCount = getUnicodeLength(password || '');
  if (codePointsCount < 15) {
    return { isValid: false, errorKey: 'auth.passwordMinLength' };
  }

  const byteLength = new TextEncoder().encode(password).length;
  if (byteLength > 72) {
    return { isValid: false, errorKey: 'auth.passwordTooLong' };
  }

  const normalized = password.toLowerCase().trim();
  if (COMMON_PASSWORDS_BLOCKLIST.includes(normalized) || isRepetitiveSequence(normalized)) {
    return { isValid: false, errorKey: 'auth.passwordCommon' };
  }

  return { isValid: true };
}
