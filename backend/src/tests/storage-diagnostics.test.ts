import { describe, expect, it } from 'vitest';
import { storageFailureCode } from '../infrastructure/providers/storage-diagnostics';

describe('safe storage diagnostics', () => {
  it('retains only fixed provider or connection codes', () => {
    expect(storageFailureCode({ name: 'AccessDenied', message: 'secret' })).toBe('AccessDenied');
    expect(storageFailureCode({ name: 'Error', code: 'ENOTFOUND' })).toBe('ENOTFOUND');
  });
  it('never echoes arbitrary messages, codes, or nested credentials', () => {
    for (const error of [null, 'secret', { name: 'secret', code: 'token', message: 'password', credentials: { key: 'private' } }]) {
      expect(storageFailureCode(error)).toBe('STORAGE_ERROR');
    }
  });
});
