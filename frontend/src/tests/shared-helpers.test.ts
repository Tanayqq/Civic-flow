import { afterEach, describe, expect, it } from 'vitest';
import { contentLanguage } from '../i18n/content-language';
import { canSharePhoto, toPhotoFile } from '../services/photo-file';

afterEach(() => { delete (navigator as any).share; delete (navigator as any).canShare; });

describe('shared screen helpers', () => {
  it.each([['en', 'en'], ['kn', 'kn'], ['kn-IN', 'kn'], ['hi', 'en']])('shows %s readers the %s text', (language, expected) => expect(contentLanguage(language)).toBe(expected));
  it.each([['image/png', 'png'], ['image/webp', 'webp'], ['image/jpeg', 'jpg'], ['', 'jpg']])('names a %s photo with .%s', (type, extension) => {
    const file = toPhotoFile(new Blob(['x'], { type }));
    expect([file.name, file.type]).toEqual([`CivicFlow-photo.${extension}`, type]);
  });
  it('offers sharing only when the browser accepts the file', () => {
    const photo = toPhotoFile(new Blob(['x']));
    expect(canSharePhoto(photo)).toBe(false);
    Object.assign(navigator, { share: () => {}, canShare: () => true });
    expect(canSharePhoto(photo)).toBe(true);
    Object.assign(navigator, { canShare: () => { throw new Error(); } });
    expect(canSharePhoto(photo)).toBe(false);
  });
});
