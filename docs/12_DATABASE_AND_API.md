# Database and API

## Entities
User, Evidence, Complaint (includes issue fields: category, description, severity, AI result), Location, Authority, Department, Ward/LocalBody/ServiceArea, SubmissionChannel, Submission, SubmissionAttempt, StatusHistory, Notification, AuditLog.
(For MVP, Issue is merged into Complaint. Resolution is added with the two-way phase.)

## Relationships
User → Complaint → Evidence (1..n)
Complaint → Location, Authority → Department
Complaint → Submission → SubmissionAttempt (1..n)
Complaint → StatusHistory (source, verified flag)

## APIs (MVP)
POST /api/auth/register | login | logout
POST /api/evidence/init        → upload session
PUT  /api/evidence/:id/upload  → upload (validated, server hash)
POST /api/complaints/analyze   → AI classification (returns suggestion only)
POST /api/complaints           → create draft (Idempotency-Key)
GET  /api/complaints | /api/complaints/:id
PATCH /api/complaints/:id      → citizen edits category/description/location
GET  /api/authorities/resolve?lat=&lng=&issueType=   → routing result + explanation
POST /api/complaints/:id/prepare  → build package, state READY_TO_FILE
POST /api/complaints/:id/mark-filed  → citizen confirms (FILED_BY_CITIZEN)
POST /api/complaints/:id/reference   → citizen-entered reference
POST /api/complaints/:id/submit      → integrated adapter only (Idempotency-Key)
GET  /api/complaints/duplicates?lat=&lng=&issueType=
DELETE /api/me/data → account & data deletion request

Removed from v1: public GET /api/map/issues (needs privacy review first) and undefined POST /verify.
Future: GET /api/complaints/:id/status, POST /api/authority/webhooks/status.

Secrets in environment variables only. Consistent error format; pagination on lists; OpenAPI spec generated.
