CREATE TABLE "RailwayStation" (
  "station_code" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "country_code" TEXT NOT NULL,
  "network" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT false,
  "verification_status" TEXT NOT NULL DEFAULT 'UNVERIFIED', "source" TEXT NOT NULL,
  "verification_date" TEXT NOT NULL, "verified_by" TEXT NOT NULL, "valid_until" TEXT
);
CREATE TABLE "IntakeRule" (
  "rule_id" TEXT PRIMARY KEY, "authority_id" TEXT NOT NULL, "channel_id" TEXT NOT NULL,
  "issue_type" TEXT NOT NULL, "criteria" JSONB NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false, "verification_status" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  "source" TEXT NOT NULL, "verification_date" TEXT NOT NULL, "verified_by" TEXT NOT NULL, "valid_until" TEXT,
  CONSTRAINT "IntakeRule_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "Authority"("authority_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "IntakeRule_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "SubmissionChannel"("channel_id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "IntakeRule_issue_type_active_verification_status_idx" ON "IntakeRule"("issue_type", "active", "verification_status");
ALTER TABLE "Complaint" ADD COLUMN "station_code" TEXT;
ALTER TABLE "Complaint" ADD COLUMN "station_confirmation" JSONB;
