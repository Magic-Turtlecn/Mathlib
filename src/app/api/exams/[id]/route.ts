import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:exams:id");

export async function GET(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const paper = await prisma.examPaper.findUnique({
            where: { id },
            include: {
                questions: {
                    orderBy: { order: "asc" },
                    include: {
                        errorItem: { select: { id: true, subject: { select: { name: true } } } },
                    },
                },
            },
        });
        if (!paper) {
            return notFound("Exam paper not found");
        }

        const { userId: _userId, questions, ...rest } = paper;
        return NextResponse.json({
            ...rest,
            questions: questions.map(({ errorItem, ...question }) => ({
                ...question,
                notebookName: errorItem?.subject?.name ?? null,
            })),
        });
    } catch (error) {
        logger.error({ error }, "Error fetching exam paper");
        return internalError("Failed to fetch exam paper");
    }
}

export async function DELETE(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const paper = await prisma.examPaper.findUnique({ where: { id }, select: { id: true } });
        if (!paper) {
            return notFound("Exam paper not found");
        }
        await prisma.examPaper.delete({ where: { id } });
        return NextResponse.json({ success: true });
    } catch (error) {
        logger.error({ error }, "Error deleting exam paper");
        return internalError("Failed to delete exam paper");
    }
}
