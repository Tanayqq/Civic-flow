# Camera, GPS and Evidence

## Flow
Report Issue → camera permission → location permission → live preview → capture (photo + 2-second clip) → metadata → upload → **server hash & validation** → analysis

## Store
evidence_id, media reference, capture time (device), server received time, latitude/longitude, accuracy, location source (gps|map_pin), client hash (advisory), **server hash (authoritative)**, device/browser metadata, processing status

## Integrity wording
Use "Captured in-app" / "Live-capture workflow". Do NOT claim proof of authenticity or tamper-proofing. Browser camera and GPS can be spoofed; the hash shows the file was not changed after upload, not that the scene is genuine.

## Robustness
- HTTPS required (camera/GPS need a secure context). Test iOS Safari and Android Chrome.
- Permission denied → clear guidance + fallback: upload/select a photo (flagged as "not live-captured") and pin location on a map.
- Poor GPS accuracy → show accuracy, allow retry, allow map pin.
- Compress client-side; limits: photo ≤ ~5 MB, clip ≤ ~5 MB (tune); accepted types image/jpeg, image/webp, video/mp4, video/webm; check magic bytes server-side.
- Resumable/retry upload for poor networks; idempotent evidence upload.

## Storage
Database: metadata & relationships. Object storage: original media (private, signed URLs). Keep the original; create redacted copies (face/number-plate blur) for any shared use.

## Retention
Define retention period and deletion process (see 13).
