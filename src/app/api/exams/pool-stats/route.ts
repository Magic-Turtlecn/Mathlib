import { NextResponse } from "next/server";
import { getLocalUser } from "@/lib/local-user";
import { internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { getExamPoolStats } from "@/lib/exam";

const logger = createLogger("api:exams:pool-stats");

export async function GET(req: Request) {
    try {
        const user = await getLocalUser();
        const { searchParams } = new URL(req.url);
        const subjectIdsRaw = searchParams.get("subjectIds");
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

        const stats = await getExamPoolStats(user.id, subjectIds);
        return NextResponse.json(stats);
    } catch (error) {
        logger.error({ error }, "Error fetching exam pool stats");
        return internalError("Failed to fetch exam pool stats");
    }
}
