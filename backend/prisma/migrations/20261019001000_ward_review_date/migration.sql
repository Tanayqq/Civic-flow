-- The document publication/source date is not a verification date.
-- Leave historical records unreviewed; do not backfill from source_date.
ALTER TABLE "Ward" ADD COLUMN "verification_date" TEXT;
