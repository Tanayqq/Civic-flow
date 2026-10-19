import { API_BASE, apiRequest } from './api';

export interface ComplaintPhoto {
  image: string;
  isLiveCaptured: boolean;
  locationSource: 'live_gps' | 'map_pin' | 'unknown';
  gpsLat?: number | null;
  gpsLng?: number | null;
  gpsAccuracy?: number | null;
}

export interface EvidenceUploadCheckpoint {
  identity: string;
  evidenceId: string;
  uploadUrl: string;
  phase: 'initialized' | 'uploaded' | 'complete';
  expiresAt?: number;
  evidence?: any;
}

function failure(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

export async function uploadComplaintEvidence(
  complaintId: string,
  photo: ComplaintPhoto,
  options: {
    checkpoint?: EvidenceUploadCheckpoint;
    onCheckpoint?: (checkpoint: EvidenceUploadCheckpoint) => void;
  } = {},
): Promise<any> {
  // Only the processed image is uploaded; arbitrary URLs must never be fetched here.
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo.image || '');
  if (!complaintId || !match || match[2].length > 4 * Math.ceil(5 * 1024 * 1024 / 3)) throw failure('INVALID_EVIDENCE');
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(match[2]), (character) => character.charCodeAt(0));
  } catch {
    throw failure('INVALID_EVIDENCE');
  }
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw failure('INVALID_EVIDENCE');
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer)))
    .map((value) => value.toString(16).padStart(2, '0')).join('');
  const metadata = {
    complaintId,
    mimeType: match[1],
    fileSize: bytes.length,
    clientSha256: hash,
    isLiveCaptured: photo.isLiveCaptured,
    locationSource: photo.locationSource === 'map_pin' ? 'citizen_pinned' : photo.locationSource,
    ...(photo.locationSource !== 'unknown' && photo.gpsLat != null && photo.gpsLng != null
      ? { gpsLat: photo.gpsLat, gpsLng: photo.gpsLng } : {}),
    ...(photo.locationSource === 'live_gps' && photo.gpsAccuracy != null
      ? { gpsAccuracy: photo.gpsAccuracy } : {}),
  };
  const identity = JSON.stringify(metadata);
  let checkpoint = options.checkpoint?.identity === identity ? options.checkpoint : undefined;
  const save = (next: EvidenceUploadCheckpoint) => {
    checkpoint = next;
    options.onCheckpoint?.(next);
  };
  if (checkpoint?.phase === 'complete') return checkpoint.evidence;
  if (!checkpoint) {
    const initialized = await apiRequest('/evidence/init', { method: 'POST', body: JSON.stringify(metadata) });
    const { evidence, uploadUrl, expiresInSeconds } = initialized.data || {};
    if (!initialized.success || !evidence?.id || typeof uploadUrl !== 'string') throw failure('EVIDENCE_INIT_FAILED');
    save({ identity, evidenceId: evidence.id, uploadUrl, phase: 'initialized',
      ...(typeof expiresInSeconds === 'number' ? { expiresAt: Date.now() + expiresInSeconds * 1000 } : {}),
    });
  }
  if (checkpoint!.phase === 'initialized') {
    // Authenticated proxy avoids browser bucket CORS and expired signed URLs on retry.
    const target = `${API_BASE}/evidence/${encodeURIComponent(checkpoint!.evidenceId)}/upload`;
    const response = await fetch(target, {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': match[1],
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: new Blob([bytes.buffer as ArrayBuffer], { type: match[1] }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const code = payload?.error?.code;
      throw failure(['EVIDENCE_STORAGE_UNAVAILABLE', 'INVALID_MAGIC_BYTES', 'INVALID_FILE_SIZE', 'EVIDENCE_HASH_MISMATCH'].includes(code)
        ? code : response.status === 401 ? 'SESSION_EXPIRED' : 'EVIDENCE_UPLOAD_FAILED');
    }
    save({ ...checkpoint!, phase: 'uploaded' });
  }
  const completed = await apiRequest(`/evidence/${encodeURIComponent(checkpoint!.evidenceId)}/complete`, { method: 'POST' });
  if (!completed.success || completed.data?.valid !== true || completed.data?.evidence?.id !== checkpoint!.evidenceId
    || !/^[a-f0-9]{64}$/i.test(completed.data?.server_sha256 || '')) throw failure('EVIDENCE_FINALIZE_FAILED');
  save({ ...checkpoint!, phase: 'complete', evidence: completed.data.evidence });
  return completed.data.evidence;
}
