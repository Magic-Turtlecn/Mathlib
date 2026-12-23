import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { isShortId } from "@/lib/short-id";

const logger = createLogger("api:error-items:short");

/** 按短 ID 定位题目 */
export async function GET(
    _req: Request,
    { params }: { params: Promise<{ shortId: string }> },
) {
    const { shortId } = await params;

    try {
        if (!isShortId(shortId)) {
            return notFound("Item not found");
        }

        const item = await prisma.errorItem.findUnique({
            where: { shortId },
            select: { id: true, subjectId: true, shortId: true },
        });
        if (!item) {
            return notFound("Item not found");
        }

        return NextResponse.json(item);
    } catch (error) {
        logger.error({ error }, "Error locating item by short ID");
        return internalError("Failed to locate error item");
    }
}
