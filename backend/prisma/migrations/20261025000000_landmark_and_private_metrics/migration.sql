ALTER TABLE "Complaint" ADD COLUMN "landmark" VARCHAR(200);
CREATE TABLE "ProductMetric" ("day" TEXT NOT NULL,"event" TEXT NOT NULL,"count" INTEGER NOT NULL DEFAULT 0,CONSTRAINT "ProductMetric_pkey" PRIMARY KEY ("day","event"));
