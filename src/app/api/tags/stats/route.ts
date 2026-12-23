import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { createLogger } from "@/lib/logger";
import { normalizeQuestionType } from "@/lib/question-type";

const logger = createLogger("api:tags:stats");

export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const user = await getLocalUser();
        const errorItems = await prisma.errorItem.findMany({
            where: { userId: user.id },
            select: {
                knowledgePoints: true,
                questionType: true,
                questionText: true,
                analysis: true,
            },
        });

        const typeStats = { choice: 0, fill_in: 0, solution: 0, total: errorItems.length };
        const tagStats: Record<string, { count: number; choiceCount: number; fillInCount: number; solutionCount: number }> = {};

        errorItems.forEach((item) => {
            const qType = normalizeQuestionType(item.questionType, item.questionText, null, item.analysis);
            if (qType === "choice") typeStats.choice++;
            else if (qType === "fill_in") typeStats.fill_in++;
            else typeStats.solution++;

            if (item.knowledgePoints) {
                try {
                    const tags = JSON.parse(item.knowledgePoints);
                    if (Array.isArray(tags)) {
                        tags.forEach((tag: string) => {
                            if (tag && typeof tag === "string") {
                                if (!tagStats[tag]) {
                                    tagStats[tag] = { count: 0, choiceCount: 0, fillInCount: 0, solutionCount: 0 };
                                }
                                tagStats[tag].count++;
                                if (qType === "choice") tagStats[tag].choiceCount++;
                                else if (qType === "fill_in") tagStats[tag].fillInCount++;
                                else tagStats[tag].solutionCount++;
                            }
                        });
                    }
                } catch {
                    logger.warn({ knowledgePoints: item.knowledgePoints }, "Failed to parse knowledgePoints for item");
                }
            }
        });

        const sortedStats = Object.entries(tagStats)
            .map(([tag, data]) => ({ tag, ...data }))
            .sort((a, b) => b.count - a.count);

        return NextResponse.json({
            stats: sortedStats,
            typeStats,
            total: errorItems.length,
            uniqueTags: sortedStats.length,
        });
    } catch (error) {
        logger.error({ error }, "Error getting tag stats");
        return NextResponse.json({ message: "Failed to get tag statistics" }, { status: 500 });
    }
}
