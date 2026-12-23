import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { getAppTimeZone } from "@/lib/config";
import { formatDateTime } from "@/lib/date-time";

const logger = createLogger("api:export");

export async function GET() {
    try {
        const user = await getLocalUser();

        const subjects = await prisma.subject.findMany({ where: { userId: user.id } });
        const customTags = await prisma.knowledgeTag.findMany({ where: { userId: user.id, isSystem: false } });
        const errorItems = await prisma.errorItem.findMany({ where: { userId: user.id }, include: { tags: true } });
        const examPapers = await prisma.examPaper.findMany({
            where: { userId: user.id },
            include: { questions: { orderBy: { order: "asc" } } },
        });

        const exportData = {
            version: 3,
            exportedAt: new Date().toISOString(),
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                educationStage: user.educationStage,
                enrollmentYear: user.enrollmentYear,
                questionDuplicateThreshold: user.questionDuplicateThreshold,
            },
            subjects,
            customTags,
            errorItems,
            examPapers,
        };

        logger.info({
            subjectsCount: subjects.length,
            customTagsCount: customTags.length,
            errorItemsCount: errorItems.length,
            examPapersCount: examPapers.length,
        }, "Data export completed");

        const filename = `mathlib-export-${formatDateTime(new Date(), "yyyy-MM-dd", getAppTimeZone())}.json`;
        return new NextResponse(JSON.stringify(exportData, null, 2), {
            headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Content-Disposition": `attachment; filename="${filename}"`,
            },
        });
    } catch (error) {
        logger.error({ error }, "Export failed");
        return internalError("Failed to export data");
    }
}
