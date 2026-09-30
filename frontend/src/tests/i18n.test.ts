import { describe, it, expect } from 'vitest';
import en from '../i18n/en.json';
import kn from '../i18n/kn.json';

function getKeys(obj: any, prefix = ''): string[] {
  let keys: string[] = [];
  for (const key of Object.keys(obj)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    if (typeof obj[key] === 'object' && obj[key] !== null && !Array.isArray(obj[key])) {
      keys = keys.concat(getKeys(obj[key], fullPath));
    } else {
      keys.push(fullPath);
    }
  }
  return keys.sort();
}

describe('Bilingual i18n Dictionary Parity (English & Kannada)', () => {
  const enKeys = getKeys(en);
  const knKeys = getKeys(kn);

  it('contains English translation bundle', () => {
    expect(enKeys.length).toBeGreaterThan(20);
  });

  it('contains Kannada translation bundle with 100% key parity', () => {
    expect(knKeys).toEqual(enKeys);
  });

  it('includes honest status translations (no fake submitted state)', () => {
    expect(en.status.READY_TO_FILE).toBe('Ready to File');
    expect(en.status.FILED_BY_CITIZEN).toBe('Filed by You');
    expect(kn.status.READY_TO_FILE).toBe('ಸಲ್ಲಿಸಲು ಸಿದ್ಧವಾಗಿದೆ');
    expect(kn.status.FILED_BY_CITIZEN).toBe('ನೀವು ಸಲ್ಲಿಸಿದ್ದೀರಿ');
  });
});
