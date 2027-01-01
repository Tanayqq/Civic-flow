import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import { storageProvider } from '../infrastructure/providers/storage.provider';
import { finalizedEvidence, finalizedPhotos } from '../modules/complaint/assisted-handoff';

const bytes = (n: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, n)]);
const photo = (n: number) => ({ file_path: `p${n}`, file_size: 64, mime_type: 'image/jpeg', server_sha256: createHash('sha256').update(bytes(n)).digest('hex') });

describe('checking saved photos', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('reads each photo once, at most three together, and keeps the good ones in order', async () => {
    let open = 0, most = 0;
    const read = vi.spyOn(storageProvider, 'getFileBuffer').mockImplementation(async path => {
      most = Math.max(most, ++open);
      const n = Number(path.slice(1));
      await new Promise(resolve => setTimeout(resolve, 20 - n * 2)); // later photos answer first
      open--;
      if (n === 2) throw new Error('storage down');
      return bytes(n === 4 ? 99 : n); // photo 4 was changed after it was recorded
    });
    const photos = [1, 2, 3, 4, 5].map(photo);
    expect((await finalizedPhotos(photos)).map(p => p.file_path)).toEqual(['p1', 'p3', 'p5']);
    expect([read.mock.calls.length, most]).toEqual([5, 3]);
    expect(await finalizedEvidence(photos)).toBe(false);
    expect(await finalizedEvidence([photos[0], photos[2]])).toBe(true);
    expect(await finalizedEvidence([])).toBe(false);
  });
});
