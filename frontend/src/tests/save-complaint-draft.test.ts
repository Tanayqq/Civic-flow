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
  vi.spyOn(api,'getComplaint').mockResolvedValue({data:{complaint:{id:'complaint-1',status:'DRAFT'}}});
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
  await expect(saveComplaintDraft(payload,evidence)).rejects.toMatchObject({code:'PHOTO_SAVE_INCOMPLETE',complaintId:'complaint-1'});
  await saveComplaintDraft(payload,evidence);
  expect(api.createComplaint).toHaveBeenCalledTimes(1);
  expect(api.getComplaint).toHaveBeenCalledWith('complaint-1');
  expect(vi.mocked(uploadComplaintEvidence).mock.calls[1][2]?.checkpoint).toEqual({marker:'pending'});
 });
 it.each([['Gate 2'], ['']])('resumes the original draft and checkpoint after the saved landmark changes to %j', async (saved) => {
  vi.mocked(uploadComplaintEvidence).mockImplementationOnce(async (_id,_e,options) => {
   options?.onCheckpoint?.({ marker: 'pending' } as never); throw new Error('network');
  });
  await expect(saveComplaintDraft({...payload,landmark:'Gate 1'},evidence)).rejects.toMatchObject({code:'PHOTO_SAVE_INCOMPLETE'});
  // Resume (ComplaintDetailView) puts the saved landmark into both the review and the recovery snapshot.
  const pending = JSON.parse(sessionStorage.getItem('pending_draft')!);
  sessionStorage.setItem('pending_draft', JSON.stringify({ ...pending, payload: { ...pending.payload, landmark: saved } }));
  await saveComplaintDraft({...payload,landmark:saved},evidence);
  expect(api.createComplaint).toHaveBeenCalledTimes(1);
  expect(api.getComplaint).toHaveBeenCalledWith('complaint-1');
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
 it('preserves the original complaint and checkpoint after return with entered address and changed AI category', async () => {
  const entered = {...payload,locationAddress:'Citizen landmark'};
  sessionStorage.setItem('current_analysis', JSON.stringify({classification:{category:'pothole_road_damage',source:'model'}}));
  vi.mocked(uploadComplaintEvidence).mockImplementationOnce(async (_id,_e,options) => {
   options?.onCheckpoint?.({marker:'original-evidence'} as never); throw new Error('network');
  });
  await expect(saveComplaintDraft(entered,evidence)).rejects.toThrow('PHOTO_SAVE_INCOMPLETE');
  const pending = JSON.parse(sessionStorage.getItem('pending_draft')!);
  expect(pending.idempotencyKey).toMatch(/^draft-/);
  expect(pending.storageKey).toMatch(/^draft-evidence:/);
  await saveComplaintDraft({...entered,routingConfidence:'MANUAL_CHECK'}, evidence);
  expect(api.createComplaint).toHaveBeenCalledTimes(1);
  expect(api.getComplaint).toHaveBeenCalledWith(pending.complaintId);
  expect(vi.mocked(uploadComplaintEvidence).mock.calls[1][2]?.checkpoint).toEqual({marker:'original-evidence'});
 });
 it('never creates a duplicate if original recovery authorization fails', async () => {
  vi.mocked(uploadComplaintEvidence).mockRejectedValueOnce(new Error('network'));
  await expect(saveComplaintDraft(payload,evidence)).rejects.toThrow();
  vi.mocked(api.getComplaint).mockRejectedValueOnce(new Error('not found'));
  await expect(saveComplaintDraft(payload,evidence)).rejects.toThrow('not found');
  expect(api.createComplaint).toHaveBeenCalledTimes(1);
 });
 it('does not reuse a pending draft when the citizen changes clarification answers',async()=>{
  vi.mocked(uploadComplaintEvidence).mockRejectedValueOnce(new Error('network'));
  await expect(saveComplaintDraft({...payload,routingAnswers:[{questionId:'premises',value:'public_road'}]},evidence)).rejects.toThrow();
  await saveComplaintDraft({...payload,routingAnswers:[{questionId:'premises',value:'unsure'}]},evidence);
  expect(api.createComplaint).toHaveBeenCalledTimes(2);
  expect(vi.mocked(api.createComplaint).mock.calls[0][1]).not.toBe(vi.mocked(api.createComplaint).mock.calls[1][1]);
 });

});
