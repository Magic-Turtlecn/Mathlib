-- AlterTable
ALTER TABLE "ErrorItem" ADD COLUMN "questionType" TEXT DEFAULT 'solution';

-- AlterTable
ALTER TABLE "ExamPaper" ADD COLUMN "blueprintConfig" TEXT;

-- AlterTable
ALTER TABLE "ExamQuestion" ADD COLUMN "questionType" TEXT;
