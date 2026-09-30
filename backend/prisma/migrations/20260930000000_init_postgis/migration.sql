-- Enable PostGIS Extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "role" TEXT NOT NULL DEFAULT 'citizen',
    "consent_given_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consent_version" TEXT NOT NULL DEFAULT 'dpdp_2023_v1',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "State" (
    "state_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "State_pkey" PRIMARY KEY ("state_id")
);

-- CreateTable
CREATE TABLE "District" (
    "district_id" TEXT NOT NULL,
    "state_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "District_pkey" PRIMARY KEY ("district_id")
);

-- CreateTable
CREATE TABLE "ApexBody" (
    "apex_id" TEXT NOT NULL,
    "state_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "official_website" TEXT NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "ApexBody_pkey" PRIMARY KEY ("apex_id")
);

-- CreateTable
CREATE TABLE "LocalBody" (
    "local_body_id" TEXT NOT NULL,
    "apex_id" TEXT NOT NULL,
    "district_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "region_code" TEXT NOT NULL,
    "official_website" TEXT NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "LocalBody_pkey" PRIMARY KEY ("local_body_id")
);

-- CreateTable
CREATE TABLE "Ward" (
    "ward_id" TEXT NOT NULL,
    "local_body_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "boundary" geometry(Polygon, 4326),
    "verification_status" TEXT NOT NULL DEFAULT 'SAMPLE',
    "source" TEXT NOT NULL,
    "source_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "Ward_pkey" PRIMARY KEY ("ward_id")
);

-- CreateTable
CREATE TABLE "Authority" (
    "authority_id" TEXT NOT NULL,
    "local_body_id" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "official_website" TEXT NOT NULL,
    "contact_ref" TEXT NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "Authority_pkey" PRIMARY KEY ("authority_id")
);

-- CreateTable
CREATE TABLE "Department" (
    "department_id" TEXT NOT NULL,
    "authority_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "supported_issue_types" JSONB NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("department_id")
);

-- CreateTable
CREATE TABLE "ServiceArea" (
    "service_area_id" TEXT NOT NULL,
    "authority_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "geometry" geometry(Polygon, 4326),
    "issue_types" JSONB NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'SAMPLE',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "ServiceArea_pkey" PRIMARY KEY ("service_area_id")
);

-- CreateTable
CREATE TABLE "SubmissionChannel" (
    "channel_id" TEXT NOT NULL,
    "authority_id" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "endpoint_ref" TEXT NOT NULL,
    "supported_issue_types" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,
    "permission_note" TEXT,

    CONSTRAINT "SubmissionChannel_pkey" PRIMARY KEY ("channel_id")
);

-- CreateTable
CREATE TABLE "IssueCategory" (
    "category_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_kn" TEXT NOT NULL,
    "description_en" TEXT NOT NULL,
    "description_kn" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "regional_availability" JSONB NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "IssueCategory_pkey" PRIMARY KEY ("category_id")
);

-- CreateTable
CREATE TABLE "RoutingRule" (
    "rule_id" TEXT NOT NULL,
    "region_code" TEXT NOT NULL,
    "local_body_id" TEXT,
    "issue_type" TEXT NOT NULL,
    "authority_id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "condition" TEXT NOT NULL DEFAULT 'default',
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL,
    "verification_date" TEXT NOT NULL,
    "verified_by" TEXT NOT NULL,

    CONSTRAINT "RoutingRule_pkey" PRIMARY KEY ("rule_id")
);

-- CreateTable
CREATE TABLE "Complaint" (
    "id" TEXT NOT NULL,
    "civicflow_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "routing_confidence" TEXT NOT NULL DEFAULT 'HIGH',
    "official_reference" TEXT,
    "location_lat" DOUBLE PRECISION NOT NULL,
    "location_lng" DOUBLE PRECISION NOT NULL,
    "location_address" TEXT,
    "local_body_id" TEXT,
    "ward_id" TEXT,
    "ward_source" TEXT NOT NULL DEFAULT 'citizen_selected',
    "ai_confidence" DOUBLE PRECISION,
    "ai_raw_result" JSONB,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evidence" (
    "id" TEXT NOT NULL,
    "complaint_id" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "client_sha256" TEXT,
    "server_sha256" TEXT NOT NULL,
    "server_received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "location_source" TEXT NOT NULL DEFAULT 'live_gps',
    "is_live_captured" BOOLEAN NOT NULL DEFAULT true,
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gps_lat" DOUBLE PRECISION,
    "gps_lng" DOUBLE PRECISION,
    "gps_accuracy" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "complaint_id" TEXT NOT NULL,
    "channel_id" TEXT NOT NULL,
    "idempotency_key" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionAttempt" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "adapter_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "response" JSONB,
    "attempted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubmissionAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusHistory" (
    "id" TEXT NOT NULL,
    "complaint_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "State_code_key" ON "State"("code");
CREATE UNIQUE INDEX "IssueCategory_code_key" ON "IssueCategory"("code");
CREATE UNIQUE INDEX "Complaint_civicflow_id_key" ON "Complaint"("civicflow_id");
CREATE UNIQUE INDEX "Complaint_user_id_idempotency_key_key" ON "Complaint"("user_id", "idempotency_key");

-- AddForeignKeys
ALTER TABLE "District" ADD CONSTRAINT "District_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "State"("state_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ApexBody" ADD CONSTRAINT "ApexBody_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "State"("state_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LocalBody" ADD CONSTRAINT "LocalBody_apex_id_fkey" FOREIGN KEY ("apex_id") REFERENCES "ApexBody"("apex_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LocalBody" ADD CONSTRAINT "LocalBody_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "District"("district_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Ward" ADD CONSTRAINT "Ward_local_body_id_fkey" FOREIGN KEY ("local_body_id") REFERENCES "LocalBody"("local_body_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Authority" ADD CONSTRAINT "Authority_local_body_id_fkey" FOREIGN KEY ("local_body_id") REFERENCES "LocalBody"("local_body_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Department" ADD CONSTRAINT "Department_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "Authority"("authority_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceArea" ADD CONSTRAINT "ServiceArea_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "Authority"("authority_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubmissionChannel" ADD CONSTRAINT "SubmissionChannel_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "Authority"("authority_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutingRule" ADD CONSTRAINT "RoutingRule_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "Authority"("authority_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutingRule" ADD CONSTRAINT "RoutingRule_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("department_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "IssueCategory"("category_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_local_body_id_fkey" FOREIGN KEY ("local_body_id") REFERENCES "LocalBody"("local_body_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_ward_id_fkey" FOREIGN KEY ("ward_id") REFERENCES "Ward"("ward_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "SubmissionChannel"("channel_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SubmissionAttempt" ADD CONSTRAINT "SubmissionAttempt_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Spatial GiST Indexes for PostGIS
CREATE INDEX IF NOT EXISTS ward_boundary_gist_idx ON "Ward" USING GIST (boundary);
CREATE INDEX IF NOT EXISTS service_area_geometry_gist_idx ON "ServiceArea" USING GIST (geometry);
