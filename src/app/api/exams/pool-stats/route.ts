import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/current-user";
import { unauthorized, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { getExamPoolStats } from "@/lib/exam";
import type { ExamScope } from "@/types/api";

const logger = createLogger('api:exams:pool-stats');

/**
 * GET /api/exams/pool-stats?subjectIds=id1,id2&scope=all
 * 查询指定题库分类中各题型以及各题型下知识点的题目储备量，供组卷抽屉规则面板实时预检
 */
export async function GET(req: Request) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return unauthorized("Authentication required");
        }

        const { searchParams } = new URL(req.url);
        const subjectIdsRaw = searchParams.get("subjectIds");
        const scope = (searchParams.get("scope") as ExamScope) || "all";

        const subjectIds = subjectIdsRaw
            ? subjectIdsRaw.split(",").map((s) => s.trim()).filter(Boolean)
            : [];

        if (subjectIds.length === 0) {
            return NextResponse.json({
                total: 0,
                counts: { choice: 0, fill_in: 0, solution: 0 },
                tagCounts: { choice: {}, fill_in: {}, solution: {} },
            });
        }

        const stats = await getExamPoolStats(user.id, subjectIds, scope);
        return NextResponse.json(stats);
    } catch (error) {
        logger.error({ error }, 'Error fetching exam pool stats');
        return internalError("Failed to fetch exam pool stats");
    }
}
