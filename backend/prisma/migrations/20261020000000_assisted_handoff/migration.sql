-- Additive only: no authority data, category mapping or verification is populated.
ALTER TABLE "SubmissionChannel"
  ADD COLUMN "max_chars" INTEGER,
  ADD COLUMN "instructions_en" TEXT,
  ADD COLUMN "instructions_kn" TEXT,
  ADD COLUMN "exact_category_label" TEXT,
  ADD COLUMN "evidence_ref" TEXT,
  ADD COLUMN "link_checked_at" TEXT,
  ADD CONSTRAINT "SubmissionChannel_max_chars_positive" CHECK ("max_chars" IS NULL OR "max_chars" > 0);
ALTER TABLE "Complaint"
  ADD COLUMN "followup_reminder_opt_in" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "followup_due_at" TIMESTAMP(3);
