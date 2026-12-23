import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { badRequest, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:error-items:batch-delete");

/** 批量删除题目 */
export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { ids } = body;

        if (!Array.isArray(ids) || ids.length === 0) {
            return badRequest("ids must be a non-empty array");
        }
        if (ids.length > 100) {
            return badRequest("Cannot delete more than 100 items at once");
        }

        const result = await prisma.errorItem.deleteMany({
            where: { id: { in: ids } },
        });

        logger.info({ deletedCount: result.count, requestedCount: ids.length }, "Batch delete completed");

        return NextResponse.json({
            deleted: result.count,
            failed: [],
        });
    } catch (error) {
        logger.error({ error }, "Error in batch delete");
        return internalError("Failed to delete items");
    }
}
