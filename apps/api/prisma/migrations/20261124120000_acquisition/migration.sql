-- CreateEnum
CREATE TYPE "AcquisitionMethod" AS ENUM ('MANUAL_UPLOAD', 'API_IMPORT');

-- CreateEnum
CREATE TYPE "AcquisitionStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'FAILED');

-- AlterTable VerificationItem
ALTER TABLE "VerificationItem" ADD COLUMN IF NOT EXISTS "issuerName" TEXT;
ALTER TABLE "VerificationItem" ADD COLUMN IF NOT EXISTS "officialIssueUrl" TEXT;
ALTER TABLE "VerificationItem" ADD COLUMN IF NOT EXISTS "documentLabel" TEXT;
ALTER TABLE "VerificationItem" ADD COLUMN IF NOT EXISTS "submissionGuide" TEXT;
ALTER TABLE "VerificationItem" ADD COLUMN IF NOT EXISTS "acquisitionMethod" "AcquisitionMethod" NOT NULL DEFAULT 'MANUAL_UPLOAD';
ALTER TABLE "VerificationItem" ADD COLUMN IF NOT EXISTS "futureAcquisitionMethod" "AcquisitionMethod";

-- AlterTable Submission
ALTER TABLE "Submission" ADD COLUMN IF NOT EXISTS "acquisitionStatus" "AcquisitionStatus" NOT NULL DEFAULT 'NOT_STARTED';
ALTER TABLE "Submission" ADD COLUMN IF NOT EXISTS "acquisitionMethod" "AcquisitionMethod";
ALTER TABLE "Submission" ADD COLUMN IF NOT EXISTS "acquiredAt" TIMESTAMP(3);

-- Backfill acquisition from existing submission status
UPDATE "Submission"
SET
  "acquisitionStatus" = 'SUBMITTED',
  "acquisitionMethod" = 'MANUAL_UPLOAD',
  "acquiredAt" = COALESCE("submittedAt", "updatedAt")
WHERE "status" NOT IN ('NOT_SUBMITTED', 'NEEDS_REVISION')
  AND ("storedFileKey" IS NOT NULL OR "submittedAt" IS NOT NULL);
