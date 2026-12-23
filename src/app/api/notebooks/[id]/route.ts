import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { badRequest, internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:notebooks:id");

export async function GET(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const notebook = await prisma.subject.findUnique({
            where: { id },
            include: { _count: { select: { errorItems: true } } },
        });
        if (!notebook) {
            return notFound("Notebook not found");
        }
        return NextResponse.json(notebook);
    } catch (error) {
        logger.error({ error }, "Error fetching notebook");
        return internalError("Failed to fetch notebook");
    }
}

export async function PUT(
    req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const notebook = await prisma.subject.findUnique({ where: { id }, select: { id: true } });
        if (!notebook) {
            return notFound("Notebook not found");
        }

        const body = await req.json();
        const { name } = body;
        if (!name || typeof name !== "string" || !name.trim()) {
            return badRequest("Notebook name is required");
        }

        const updated = await prisma.subject.update({
            where: { id },
            data: { name: name.trim() },
            include: { _count: { select: { errorItems: true } } },
        });

        return NextResponse.json(updated);
    } catch (error) {
        logger.error({ error }, "Error updating notebook");
        return internalError("Failed to update notebook");
    }
}

export async function DELETE(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const notebook = await prisma.subject.findUnique({
            where: { id },
            include: { _count: { select: { errorItems: true } } },
        });
        if (!notebook) {
            return notFound("Notebook not found");
        }
        if (notebook._count.errorItems > 0) {
            return badRequest("Cannot delete notebook with items. Please move or delete all items first.");
        }

        await prisma.subject.delete({ where: { id } });
        return NextResponse.json({ message: "Notebook deleted successfully" });
    } catch (error) {
        logger.error({ error }, "Error deleting notebook");
        return internalError("Failed to delete notebook");
    }
}
