# One-Way Architecture

Citizen → Web App → Evidence Service → Location/GIS Service → AI Issue Engine → Routing Engine → Complaint Builder → Authority Integration Layer → Authority

## Authority Integration Layer — adapters behind ONE interface
1. `ManualHandoffAdapter` (**default, build first**): produces package + instructions; citizen files in the official app; citizen confirms.
2. `EmailAdapter`: only if an authority officially accepts email complaints.
3. `OfficialApiAdapter` (e.g. Sahaaya): only after written permission/documentation. Sandbox first.
4. `MockAdapter`: for tests and local development (writes to a log).

Adapter contract: `prepare(complaint)`, `submit(complaint, idempotencyKey)` (may return NOT_SUPPORTED), `getStatus(ref)` (may return UNKNOWN).

If no supported integration exists, never claim automatic submission. Provide the correct authority, official channel and the prepared package.

## Future
Citizen ↔ CivicFlow ↔ Authority (see 09, 17).
