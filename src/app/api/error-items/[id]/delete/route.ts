import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:error-items:delete");

export async function DELETE(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const errorItem = await prisma.errorItem.findUnique({ where: { id }, select: { id: true } });
        if (!errorItem) {
            return notFound("Item not found");
        }

        await prisma.errorItem.delete({ where: { id } });
        return NextResponse.json({ message: "Deleted successfully" });
    } catch (error) {
        logger.error({ error }, "Error deleting item");
        return internalError("Failed to delete error item");
    }
}
