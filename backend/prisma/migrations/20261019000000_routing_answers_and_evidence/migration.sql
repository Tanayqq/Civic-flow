-- Additive only: existing complaints have no citizen clarification answers.
ALTER TABLE "IssueCategory" ADD COLUMN "routing_questions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Complaint" ADD COLUMN "routing_answers" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Complaint" ADD COLUMN "routing_evidence" JSONB;
