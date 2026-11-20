import { api } from './api';
import { uploadComplaintEvidence } from './evidence-upload';

/** Saves a draft and its real evidence. This never requests an official handoff. */
export async function saveComplaintDraft(payload: Record<string, unknown>, evidence: Parameters<typeof uploadComplaintEvidence>[1]) {
  if (!evidence.image) throw new Error('A captured or selected photo is required.');
  const identity = await api.getMe();
  const userId = identity.data?.user?.id;
  if (!userId) throw Object.assign(new Error('Please sign in before saving a draft.'), {status:401});
  const bytes = new TextEncoder().encode(JSON.stringify({ userId, payload, evidence }));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  const photoDigest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(evidence.image));
  const photoHash = Array.from(new Uint8Array(photoDigest), b => b.toString(16).padStart(2, '0')).join('');
  let pending;
  try { pending = JSON.parse(sessionStorage.getItem('pending_draft') || 'null'); } catch { /* No recovery context. */ }
  const sameContent = pending?.userId === userId && pending?.photoHash === photoHash &&
    ['categoryId', 'description', 'locationLat', 'locationLng', 'locationAddress','landmark','stationCode','stationName','stationConfirmed'].every(field =>
      (pending.payload?.[field] ?? '') === (payload[field] ?? '')) &&
    JSON.stringify(pending.payload?.routingAnswers ?? []) === JSON.stringify(payload.routingAnswers ?? []) &&
    ['isLiveCaptured', 'locationSource', 'gpsLat', 'gpsLng', 'gpsAccuracy'].every(field =>
      (pending.evidenceMetadata?.[field] ?? null) === ((evidence as any)[field] ?? null));
  const idempotencyKey = sameContent && typeof pending.idempotencyKey === 'string' ? pending.idempotencyKey : `draft-${key}`;
  const storageKey = sameContent && typeof pending.storageKey === 'string' ? pending.storageKey : `draft-evidence:${key}`;
  // Recovery targets the owner-authorized original record, never a newly reconstructed draft.
  const response = sameContent
    ? await api.getComplaint(pending.complaintId)
    : await api.createComplaint(payload, idempotencyKey);
  const complaint = response.data?.complaint;
  if (!complaint?.id || (sameContent && (complaint.id !== pending.complaintId || complaint.status !== 'DRAFT'))) {
    throw new Error('Draft could not be recovered.');
  }
  let checkpoint;
  try { checkpoint = JSON.parse(sessionStorage.getItem(storageKey) || 'null') || undefined; } catch { /* Start a fresh upload checkpoint. */ }
  let analysis;
  try { analysis = JSON.parse(sessionStorage.getItem('current_analysis') || 'null'); } catch { /* Optional recovery context. */ }
  const { image: _image, ...evidenceMetadata } = evidence;
  sessionStorage.setItem('pending_draft', JSON.stringify({userId, complaintId: complaint.id, idempotencyKey, storageKey, payload, photoHash, evidenceMetadata, analysis}));
  try {
    await uploadComplaintEvidence(complaint.id, evidence, {
      checkpoint,
      onCheckpoint: value => sessionStorage.setItem(storageKey, JSON.stringify(value)),
    });
  } catch (error: any) {
    // Surface partial persistence honestly without exposing provider error text.
    throw Object.assign(new Error('PHOTO_SAVE_INCOMPLETE'), { code: error?.code || 'PHOTO_SAVE_INCOMPLETE', complaintId: complaint.id });
  }
  sessionStorage.removeItem('pending_draft');
  return complaint;
}
