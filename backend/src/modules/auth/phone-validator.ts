/**
 * Indian Mobile Phone Validator & Normalizer
 *
 * Requirements:
 * 1. Indian mobile numbers consist of 10 digits starting with 6, 7, 8, or 9.
 * 2. Formats accepted:
 *    - 10 digits: "9876543210"
 *    - +91 prefix: "+91 98765 43210", "+919876543210", "+91-9876543210"
 *    - 91 prefix without plus: "919876543210"
 *    - Leading zero trunk prefix: "09876543210"
 * 3. Normalization target:
 *    - Standard E.164 format: "+91XXXXXXXXXX" (e.g. "+919876543210")
 * 4. Malformed numbers:
 *    - Non-numeric characters (except leading +, spaces, hyphens, parentheses)
 *    - Incorrect digit count (< 10 or > 10 mobile digits)
 *    - Starting with invalid mobile digits (0-5)
 *    - Non-Indian country codes
 */

export interface PhoneValidationResult {
  isValid: boolean;
  normalized?: string | null;
  error?: string;
}

export function validateAndNormalizeIndianPhone(phone?: string | null): PhoneValidationResult {
  if (phone === undefined || phone === null) {
    return { isValid: true, normalized: null };
  }

  const trimmed = phone.trim();
  if (trimmed === '') {
    return { isValid: true, normalized: null };
  }

  // Reject any characters other than digits, +, spaces, hyphens, and parentheses
  if (/[^0-9+\s\-()]/.test(trimmed)) {
    return {
      isValid: false,
      error: 'Phone number contains invalid characters.',
    };
  }

  // Strip formatting: spaces, hyphens, parentheses
  const cleaned = trimmed.replace(/[\s\-()]/g, '');

  let mobileDigits = cleaned;

  if (cleaned.startsWith('+91')) {
    mobileDigits = cleaned.substring(3);
  } else if (cleaned.startsWith('+')) {
    return {
      isValid: false,
      error: 'Only Indian (+91) mobile numbers are supported.',
    };
  } else if (cleaned.length === 12 && cleaned.startsWith('91')) {
    mobileDigits = cleaned.substring(2);
  } else if (cleaned.length === 11 && cleaned.startsWith('0')) {
    mobileDigits = cleaned.substring(1);
  }

  // Validate exactly 10 digits starting with 6, 7, 8, or 9
  if (!/^[6-9]\d{9}$/.test(mobileDigits)) {
    return {
      isValid: false,
      error: 'Invalid Indian mobile number. Must be a 10-digit number starting with 6, 7, 8, or 9.',
    };
  }

  return {
    isValid: true,
    normalized: `+91${mobileDigits}`,
  };
}
