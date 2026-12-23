-- DropIndex
DROP INDEX IF EXISTS "AiUsage_userId_createdAt_idx";

-- DropIndex
DROP INDEX IF EXISTS "PracticeRecord_examQuestionId_idx";

-- DropIndex
DROP INDEX IF EXISTS "PracticeRecord_errorItemId_createdAt_idx";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE IF EXISTS "AiUsage";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE IF EXISTS "PracticeRecord";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE IF EXISTS "ReviewSchedule";
PRAGMA foreign_keys=on;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ErrorItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shortId" TEXT,
    "userId" TEXT NOT NULL,
    "subjectId" TEXT,
    "originalImageUrl" TEXT NOT NULL,
    "questionText" TEXT,
    "answerText" TEXT,
    "analysis" TEXT,
    "knowledgePoints" TEXT,
    "geogebraCommands" TEXT,
    "userNotes" TEXT,
    "gradeSemester" TEXT,
    "paperLevel" TEXT,
    "difficultyStars" INTEGER,
    "questionType" TEXT DEFAULT 'solution',
    "hasFigure" BOOLEAN NOT NULL DEFAULT false,
    "figureSvg" TEXT,
    "figureGgb" TEXT,
    "options" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ErrorItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ErrorItem_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ErrorItem" ("analysis", "answerText", "createdAt", "difficultyStars", "figureGgb", "figureSvg", "geogebraCommands", "gradeSemester", "hasFigure", "id", "knowledgePoints", "options", "originalImageUrl", "paperLevel", "questionText", "questionType", "shortId", "subjectId", "updatedAt", "userId", "userNotes") SELECT "analysis", "answerText", "createdAt", "difficultyStars", "figureGgb", "figureSvg", "geogebraCommands", "gradeSemester", "hasFigure", "id", "knowledgePoints", "options", "originalImageUrl", "paperLevel", "questionText", "questionType", "shortId", "subjectId", "updatedAt", "userId", "userNotes" FROM "ErrorItem";
DROP TABLE "ErrorItem";
ALTER TABLE "new_ErrorItem" RENAME TO "ErrorItem";
CREATE UNIQUE INDEX "ErrorItem_shortId_key" ON "ErrorItem"("shortId");
CREATE TABLE "new_ExamPaper" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "difficulty" TEXT NOT NULL,
    "requestedCount" INTEGER NOT NULL,
    "subjectIds" TEXT NOT NULL,
    "tagNames" TEXT,
    "blueprintConfig" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ExamPaper_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ExamPaper" ("blueprintConfig", "createdAt", "difficulty", "id", "requestedCount", "status", "subjectIds", "tagNames", "title", "updatedAt", "userId") SELECT "blueprintConfig", "createdAt", "difficulty", "id", "requestedCount", "status", "subjectIds", "tagNames", "title", "updatedAt", "userId" FROM "ExamPaper";
DROP TABLE "ExamPaper";
ALTER TABLE "new_ExamPaper" RENAME TO "ExamPaper";
CREATE INDEX "ExamPaper_userId_createdAt_idx" ON "ExamPaper"("userId", "createdAt");
CREATE TABLE "new_ExamQuestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "paperId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "errorItemId" TEXT,
    "sourceShortId" TEXT NOT NULL,
    "questionType" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "questionText" TEXT,
    "answerText" TEXT,
    "analysis" TEXT,
    "figureSvg" TEXT,
    "options" TEXT,
    "error" TEXT,
    CONSTRAINT "ExamQuestion_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "ExamPaper" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamQuestion_errorItemId_fkey" FOREIGN KEY ("errorItemId") REFERENCES "ErrorItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ExamQuestion" ("analysis", "answerText", "error", "errorItemId", "figureSvg", "id", "options", "order", "paperId", "questionText", "questionType", "sourceShortId", "status") SELECT "analysis", "answerText", "error", "errorItemId", "figureSvg", "id", "options", "order", "paperId", "questionText", "questionType", "sourceShortId", "status" FROM "ExamQuestion";
DROP TABLE "ExamQuestion";
ALTER TABLE "new_ExamQuestion" RENAME TO "ExamQuestion";
CREATE INDEX "ExamQuestion_paperId_order_idx" ON "ExamQuestion"("paperId", "order");
CREATE TABLE "new_Subject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'junior_high',
    "subjectKey" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Subject_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Subject" ("createdAt", "id", "name", "stage", "subjectKey", "updatedAt", "userId") SELECT "createdAt", "id", "name", "stage", "subjectKey", "updatedAt", "userId" FROM "Subject";
DROP TABLE "Subject";
ALTER TABLE "new_Subject" RENAME TO "Subject";
CREATE UNIQUE INDEX "Subject_name_userId_key" ON "Subject"("name", "userId");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "educationStage" TEXT,
    "enrollmentYear" INTEGER,
    "questionDuplicateThreshold" REAL NOT NULL DEFAULT 90
);
INSERT INTO "new_User" ("createdAt", "educationStage", "email", "enrollmentYear", "id", "name", "questionDuplicateThreshold", "updatedAt") SELECT "createdAt", "educationStage", "email", "enrollmentYear", "id", "name", "questionDuplicateThreshold", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
