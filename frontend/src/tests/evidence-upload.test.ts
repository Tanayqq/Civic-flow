import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { uploadComplaintEvidence, EvidenceUploadCheckpoint } from '../services/evidence-upload';
import { apiRequest } from '../services/api';
vi.mock('../services/api', () => ({ API_BASE: 'https://backend.test/api', apiRequest: vi.fn() }));
const photo = { image: 'data:image/jpeg;base64,/9j/AA==', isLiveCaptured: false, locationSource: 'map_pin' as const, gpsLat: 13.3, gpsLng: 77.1 };
const finalized = { success: true, data: { valid: true, server_sha256: 'a'.repeat(64), evidence: { id: 'e1' } } };
const init = (uploadUrl = 'https://storage.test/signed') => ({ success: true, data: { evidence: { id: 'e1' }, uploadUrl } });
describe('uploadComplaintEvidence', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset();
    vi.stubGlobal('crypto', { subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer) } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  });
  afterEach(() => vi.unstubAllGlobals());
  it('uploads processed photo with provenance, omits credentials for storage, then finalizes', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce(init()).mockResolvedValueOnce(finalized);
    const phases: string[] = [];
    await uploadComplaintEvidence('c1', photo, { onCheckpoint: (value) => phases.push(value.phase) });
    expect(JSON.parse(vi.mocked(apiRequest).mock.calls[0][1]!.body as string)).toMatchObject({ complaintId: 'c1', fileSize: 4, locationSource: 'citizen_pinned', gpsLat: 13.3, isLiveCaptured: false });
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://storage.test/signed');
    expect(options).toMatchObject({ method: 'PUT', credentials: 'omit' });
    expect((options!.body as Blob).size).toBe(4);
    const uploaded = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(options!.body as Blob);
    });
    expect(Array.from(new Uint8Array(uploaded))).toEqual([255, 216, 255, 0]);
    expect(apiRequest).toHaveBeenLastCalledWith('/evidence/e1/complete', { method: 'POST' });
    expect(phases).toEqual(['initialized', 'uploaded', 'complete']);
  });
  it('uses the actual authenticated local upload route', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce(init('/api/evidence/upload/file.jpg')).mockResolvedValueOnce(finalized);
    await uploadComplaintEvidence('c1', photo);
    expect(fetch).toHaveBeenCalledWith('https://backend.test/api/evidence/e1/upload', expect.objectContaining({ credentials: 'include', headers: { 'Content-Type': 'image/jpeg', 'X-Requested-With': 'XMLHttpRequest' } }));
  });
  it('retries finalize without duplicate init or upload', async () => {
    let checkpoint: EvidenceUploadCheckpoint | undefined;
    vi.mocked(apiRequest).mockResolvedValueOnce(init()).mockRejectedValueOnce(new Error('offline'));
    await expect(uploadComplaintEvidence('c1', photo, { onCheckpoint: (value) => { checkpoint = value; } })).rejects.toThrow('offline');
    expect(checkpoint?.phase).toBe('uploaded');
    vi.mocked(apiRequest).mockResolvedValueOnce(finalized);
    await uploadComplaintEvidence('c1', photo, { checkpoint });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledTimes(3);
  });
  it('keeps initialized checkpoint after upload fails and retries the same evidence', async () => {
    let checkpoint: EvidenceUploadCheckpoint | undefined;
    vi.mocked(apiRequest).mockResolvedValueOnce(init());
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false } as Response);
    await expect(uploadComplaintEvidence('c1', photo, { onCheckpoint: (value) => { checkpoint = value; } })).rejects.toMatchObject({ code: 'EVIDENCE_UPLOAD_FAILED' });
    expect(checkpoint?.phase).toBe('initialized');
    expect(apiRequest).toHaveBeenCalledTimes(1);
    vi.mocked(apiRequest).mockResolvedValueOnce(finalized);
    await uploadComplaintEvidence('c1', photo, { checkpoint });
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });
  it('does not reuse a checkpoint for another complaint or changed location', async () => {
    let checkpoint: EvidenceUploadCheckpoint | undefined;
    vi.mocked(apiRequest).mockResolvedValueOnce(init()).mockResolvedValueOnce(finalized);
    await uploadComplaintEvidence('c1', photo, { onCheckpoint: (value) => { checkpoint = value; } });
    vi.mocked(apiRequest).mockResolvedValueOnce(init()).mockResolvedValueOnce(finalized);
    await uploadComplaintEvidence('c2', { ...photo, gpsLat: 14 }, { checkpoint });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(vi.mocked(apiRequest).mock.calls[2][1]!.body as string)).toMatchObject({ complaintId: 'c2', gpsLat: 14 });
  });
  it('rejects arbitrary image URLs without requests', async () => {
    await expect(uploadComplaintEvidence('c1', { ...photo, image: 'https://other.test/image' })).rejects.toMatchObject({ code: 'INVALID_EVIDENCE' });
    expect(fetch).not.toHaveBeenCalled();
    expect(apiRequest).not.toHaveBeenCalled();
  });
  it('fails expired upload retry explicitly without creating another pending record', async () => {
    let checkpoint: EvidenceUploadCheckpoint | undefined;
    vi.mocked(apiRequest).mockResolvedValueOnce({ ...init(), data: { ...init().data, expiresInSeconds: 0 } });
    await expect(uploadComplaintEvidence('c1', photo, { onCheckpoint: (value) => { checkpoint = value; } })).rejects.toMatchObject({ code: 'EVIDENCE_UPLOAD_EXPIRED' });
    await expect(uploadComplaintEvidence('c1', photo, { checkpoint })).rejects.toMatchObject({ code: 'EVIDENCE_UPLOAD_EXPIRED' });
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('does not upload twice when the completed checkpoint is reused', async () => {
    let checkpoint: EvidenceUploadCheckpoint | undefined;
    vi.mocked(apiRequest).mockResolvedValueOnce(init()).mockResolvedValueOnce(finalized);
    await uploadComplaintEvidence('c1', photo, { onCheckpoint: (value) => { checkpoint = value; } });
    await uploadComplaintEvidence('c1', photo, { checkpoint });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });
  it('requires valid server finalization', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce(init()).mockResolvedValueOnce({ success: true, data: { valid: false } });
    await expect(uploadComplaintEvidence('c1', photo)).rejects.toMatchObject({ code: 'EVIDENCE_FINALIZE_FAILED' });
  });
});
