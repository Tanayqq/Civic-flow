import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../services/api';
import { uploadComplaintEvidence } from '../services/evidence-upload';
import { saveComplaintDraft } from '../services/save-complaint-draft';
vi.mock('../services/evidence-upload', () => ({ uploadComplaintEvidence: vi.fn() }));
const payload = { categoryId: 'cat-garbage', description: 'Test draft only', locationLat: 13.34, locationLng: 77.1 };
const evidence = { image: 'data:image/jpeg;base64,/9j/AA==', isLiveCaptured: false, locationSource: 'map_pin' as const, gpsLat: 13.34, gpsLng: 77.1 };
describe('Draft persistence and actual evidence orchestration', () => {
 beforeEach(() => { vi.restoreAllMocks(); vi.mocked(uploadComplaintEvidence).mockReset(); sessionStorage.clear();
  vi.spyOn(api,'getMe').mockResolvedValue({data:{user:{id:'citizen-1'}}});
  vi.spyOn(api,'createComplaint').mockResolvedValue({data:{complaint:{id:'complaint-1',status:'DRAFT'}}});
 });
 it('saves photo against the returned draft and never prepares official handoff', async () => {
  const prepare = vi.spyOn(api,'prepareHandoff');
  const result = await saveComplaintDraft(payload,evidence);
  expect(uploadComplaintEvidence).toHaveBeenCalledWith('complaint-1', evidence, expect.any(Object));
  expect(result.status).toBe('DRAFT'); expect(prepare).not.toHaveBeenCalled();
 });
 it('reuses the same creation key and upload checkpoint after a failed upload', async () => {
  vi.mocked(uploadComplaintEvidence).mockImplementationOnce(async (_id,_e,options) => {
   options?.onCheckpoint?.({ marker: 'pending' } as never); throw new Error('network');
  });
  await expect(saveComplaintDraft(payload,evidence)).rejects.toThrow('network');
  await saveComplaintDraft(payload,evidence);
  expect(vi.mocked(api.createComplaint).mock.calls[0][1]).toBe(vi.mocked(api.createComplaint).mock.calls[1][1]);
  expect(vi.mocked(uploadComplaintEvidence).mock.calls[1][2]?.checkpoint).toEqual({marker:'pending'});
 });
 it('does not create a complaint when the photo is missing', async () => {
  await expect(saveComplaintDraft(payload,{...evidence,image:''})).rejects.toThrow();
  expect(api.createComplaint).not.toHaveBeenCalled();
 });
 it('separates retry identity between citizens', async () => {
  await saveComplaintDraft(payload,evidence);
  vi.mocked(api.getMe).mockResolvedValue({data:{user:{id:'citizen-2'}}});
  await saveComplaintDraft(payload,evidence);
  expect(vi.mocked(api.createComplaint).mock.calls[0][1]).not.toBe(vi.mocked(api.createComplaint).mock.calls[1][1]);
 });
});
