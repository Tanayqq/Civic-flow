import { api } from './api';
import { uploadComplaintEvidence } from './evidence-upload';

/** Saves a draft and its real evidence. This never requests an official handoff. */
export async function saveComplaintDraft(payload: Record<string, unknown>, evidence: Parameters<typeof uploadComplaintEvidence>[1]) {
  if (!evidence.image) throw new Error('A captured or selected photo is required.');
  const identity = await api.getMe();
  const userId = identity.data?.user?.id;
  if (!userId) throw new Error('Please sign in before saving a draft.');
  const bytes = new TextEncoder().encode(JSON.stringify({ userId, payload, evidence }));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  const storageKey = `draft-evidence:${key}`;
  // Server idempotency is scoped to the signed-in citizen, even after a failed upload.
  const response = await api.createComplaint(payload, `draft-${key}`);
  const complaint = response.data?.complaint;
  if (!complaint?.id) throw new Error('Draft could not be saved.');
  let checkpoint;
  try { checkpoint = JSON.parse(sessionStorage.getItem(storageKey) || 'null') || undefined; } catch { /* Start a fresh upload checkpoint. */ }
  await uploadComplaintEvidence(complaint.id, evidence, {
    checkpoint,
    onCheckpoint: value => sessionStorage.setItem(storageKey, JSON.stringify(value)),
  });
  return complaint;
}
