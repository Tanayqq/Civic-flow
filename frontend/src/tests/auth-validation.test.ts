import { describe, expect, it } from 'vitest';
import { validateIndianPhone, validatePassword } from '../features/auth/auth-validation';

describe('mobile number', () => {
  it.each(['9876543210', '+91 98765-43210', '919876543210', '09876543210', ' (98765) 43210 '])('accepts "%s" and stores one format', phone => {
    expect(validateIndianPhone(phone)).toEqual({ isValid: true, normalized: '+919876543210' });
  });
  it.each([undefined, null, '', '   '])('may be left out: %s', phone => {
    expect(validateIndianPhone(phone)).toEqual({ isValid: true });
  });
  it.each(['5876543210', '987654321', '98765432100', '+1 9876543210', '+44 7911123456', '98765x3210', '٩٨٧٦٥٤٣٢١٠', '+', '+91'])('refuses "%s"', phone => {
    expect(validateIndianPhone(phone)).toEqual({ isValid: false, errorKey: 'auth.invalidPhone' });
  });
});

describe('password', () => {
  it.each([
    ['14 characters', 'abcdefgh ijklm', 'auth.passwordMinLength'], ['nothing', '', 'auth.passwordMinLength'],
    ['14 emoji, though each counts double in JavaScript', '🙂🙃😀😁😂😃😄😅😆😇😈😉😊😋', 'auth.passwordMinLength'],
    ['73 bytes', 'river '.repeat(12) + 'x', 'auth.passwordTooLong'], ['Kannada over 72 bytes', 'ಬೆಂಗಳೂರು ನಗರದ ರಸ್ತೆಗಳು ಹಾಳಾಗಿವೆ', 'auth.passwordTooLong'],
    ['a common one, whatever the capitals', 'CorrectHorseBatteryStaple', 'auth.passwordCommon'],
    ['one repeated letter', 'a'.repeat(15), 'auth.passwordCommon'], ['a repeated group', 'abc'.repeat(5), 'auth.passwordCommon'],
  ])('refuses %s', (_name, password, errorKey) => {
    expect(validatePassword(password)).toEqual({ isValid: false, errorKey });
  });
  it.each([['15 characters', 'abcdefgh ijklmn'], ['exactly 72 bytes', 'river '.repeat(11) + 'bank x'], ['spaces and words', 'my lake is very quiet']])('accepts %s', (_name, password) => {
    expect(validatePassword(password)).toEqual({ isValid: true });
  });
});
