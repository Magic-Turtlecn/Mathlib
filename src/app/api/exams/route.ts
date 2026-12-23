import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { badRequest, internalError, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { EXAM_DIFFICULTIES, MAX_EXAM_QUESTIONS, selectSourceItems, selectSourceItemsByBlueprint } from "@/lib/exam";
import { getAppTimeZone } from "@/lib/config";
import { formatDateTime } from "@/lib/date-time";

const logger = createLogger("api:exams");

const sectionSchema = z.object({
    type: z.enum(["choice", "fill_in", "solution"]),
    totalCount: z.number().int().min(1).max(50),
    tagQuotas: z.array(z.object({
        tagName: z.string().trim().min(1),
        count: z.number().int().min(1).max(50),
    })).default([]),
});

const createSchema = z.object({
    subjectIds: z.array(z.string().min(1)).min(1).max(50),
    tagNames: z.array(z.string().trim().min(1)).max(50).optional(),
    count: z.number().int().min(1).max(MAX_EXAM_QUESTIONS).optional(),
    sections: z.array(sectionSchema).optional(),
    difficulty: z.enum(EXAM_DIFFICULTIES).default("medium"),
    title: z.string().trim().max(100).optional(),
});

export async function GET() {
    try {
        const user = await getLocalUser();
        const papers = await prisma.examPaper.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                title: true,
                status: true,
                difficulty: true,
                requestedCount: true,
                createdAt: true,
                questions: { select: { status: true } },
            },
        });

        return NextResponse.json(papers.map(({ questions, ...paper }) => ({
            ...paper,
            questionCount: questions.length,
            readyCount: questions.filter((q) => q.status === "ready").length,
        })));
    } catch (error) {
        logger.error({ error }, "Error listing exam papers");
        return internalError("Failed to list exam papers");
    }
}

export async function POST(req: Request) {
    try {
        const user = await getLocalUser();
        const parsed = createSchema.safeParse(await req.json());
        if (!parsed.success) {
            return validationError("Invalid exam options", parsed.error.issues);
        }
        const { subjectIds, tagNames, count: rawCount, sections, difficulty } = parsed.data;

        const notebooks = await prisma.subject.findMany({
            where: { id: { in: subjectIds }, userId: user.id },
            select: { id: true, name: true },
        });
        if (notebooks.length === 0) {
            return badRequest("NO_SOURCE_ITEMS");
        }

        const notebookIds = notebooks.map((n) => n.id);
        const hasSections = Array.isArray(sections) && sections.length > 0;
        const requestedCount = hasSections
            ? sections.reduce((sum, s) => sum + s.totalCount, 0)
            : (rawCount || 10);

        let sources;
        try {
            sources = hasSections
                ? await selectSourceItemsByBlueprint(user.id, { subjectIds: notebookIds, sections: sections! })
                : await selectSourceItems(user.id, { subjectIds: notebookIds, tagNames, count: requestedCount });
        } catch (pickError: unknown) {
            const errStr = pickError instanceof Error ? pickError.message : String(pickError);
            if (errStr.startsWith("INSUFFICIENT_TAG_QUESTIONS:")) {
                const [, typeName, tagName, available, needed] = errStr.split(":");
                return badRequest(`题库中【${typeName}】包含知识点【${tagName}】的题目仅有 ${available} 道，不足设定的 ${needed} 道`);
            }
            if (errStr.startsWith("INSUFFICIENT_TYPE_QUESTIONS:")) {
                const [, typeName, available, needed] = errStr.split(":");
                return badRequest(`题库中【${typeName}】可用题目仅有 ${available} 道，不足设定的 ${needed} 道`);
            }
            throw pickError;
        }

        if (sources.length === 0) {
            return badRequest("NO_SOURCE_ITEMS");
        }

        const title = parsed.data.title
            || `${notebooks.map((n) => n.name).join("、")} ${formatDateTime(new Date(), "yyyy-MM-dd HH:mm", getAppTimeZone())}`;

        const paper = await prisma.examPaper.create({
            data: {
                userId: user.id,
                title,
                status: "ready",
                difficulty,
                requestedCount,
                subjectIds: JSON.stringify(notebookIds),
                tagNames: tagNames && tagNames.length > 0 ? JSON.stringify(tagNames) : null,
                blueprintConfig: hasSections ? JSON.stringify({ sections }) : null,
                questions: {
                    create: sources.map((source, index) => ({
                        order: index + 1,
                        errorItemId: source.id,
                        sourceShortId: source.shortId,
                        questionType: source.questionType,
                        questionText: source.questionText,
                        answerText: source.answerText,
                        analysis: source.analysis,
                        figureSvg: source.figureSvg,
                        options: source.options,
                        status: "ready",
                    })),
                },
            },
            select: { id: true, title: true, requestedCount: true, _count: { select: { questions: true } } },
        });

        logger.info({ paperId: paper.id, count: sources.length, requested: requestedCount }, "Exam paper created");
        return NextResponse.json({
            id: paper.id,
            title: paper.title,
            requestedCount: paper.requestedCount,
            questionCount: paper._count.questions,
            status: "ready",
        }, { status: 201 });
    } catch (error) {
        logger.error({ error }, "Error creating exam paper");
        return internalError("Failed to create exam paper");
    }
}
