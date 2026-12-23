import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { badRequest, internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:error-items:notes");

export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const { userNotes } = await req.json();
        if (userNotes !== null && typeof userNotes !== "string") {
            return badRequest("userNotes must be a string");
        }

        const existing = await prisma.errorItem.findUnique({ where: { id }, select: { id: true } });
        if (!existing) {
            return notFound("Item not found");
        }

        const errorItem = await prisma.errorItem.update({
            where: { id },
            data: { userNotes },
        });

        return NextResponse.json(errorItem);
    } catch (error) {
        logger.error({ error }, "Error updating notes");
        return internalError("Failed to update notes");
    }
}
