-- CreateEnum
CREATE TYPE "DocumentReviewStatus" AS ENUM ('PENDING', 'DOCUMENT_TYPE_PASSED', 'AI_REVIEW_PASSED', 'NEEDS_REVIEW', 'REJECTED');

-- AlterTable
ALTER TABLE "VerificationItem" ADD COLUMN "allowedDocuments" JSONB;

-- AlterTable
ALTER TABLE "VerificationRecord" ADD COLUMN "documentReviewStatus" "DocumentReviewStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "VerificationRecord" ADD COLUMN "detectedDocumentType" TEXT;
ALTER TABLE "VerificationRecord" ADD COLUMN "reviewDecisionNote" TEXT;
ALTER TABLE "VerificationRecord" ADD COLUMN "ruleVersion" TEXT;
ALTER TABLE "VerificationRecord" ADD COLUMN "tempFileKey" TEXT;
