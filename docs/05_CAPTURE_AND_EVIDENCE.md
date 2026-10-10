# Camera, GPS and Evidence

## Flow
Report Issue → camera permission → location permission → live preview → photo capture → metadata → upload → **server hash & validation** → analysis

## Store
evidence_id, media reference, capture time (device), server received time, latitude/longitude, accuracy, location source (gps|map_pin), client hash (advisory), **server hash (authoritative)**, device/browser metadata, processing status

## Integrity wording
Use "Captured in-app" / "Live-capture workflow". Do NOT claim proof of authenticity or tamper-proofing. Browser camera and GPS can be spoofed; the hash shows the file was not changed after upload, not that the scene is genuine.

## Robustness
- HTTPS required (camera/GPS need a secure context). Test iOS Safari and Android Chrome.
- Permission denied → clear guidance + fallback: upload/select a photo (flagged as "not live-captured") and pin location on a map.
- Poor GPS accuracy → show accuracy, allow retry, allow map pin.
- Client-side image preparation: photos are resized in-browser via `createImageBitmap`/`canvas` (longest side at most 1600 px, JPEG quality ~0.8, target size < 1 MB, hard limit 4 MB).
- Re-encoding through canvas strips EXIF and GPS tags from image bytes. Location is carried only via explicit GPS/map-pin fields.
- Evidence capture is strictly photo-only.
- Check magic bytes server-side (JPEG, PNG, WebP).
- Resumable/retry upload for poor networks; idempotent evidence upload.

## Storage
- Database: metadata, relationships, coordinates, accuracy, and client advisory hash.
- Object storage: **stored evidence is the client-resized, re-encoded copy, not the untouched original** camera capture. Stored media must not be described as an untouched original.
- The server computes and stores an authoritative SHA-256 hash on the uploaded file upon receipt (tamper evidence after upload, not proof of real-world scene authenticity). Create redacted copies (face/number-plate blur) for any shared public view.

## Retention
Define retention period and deletion process (see 13).
