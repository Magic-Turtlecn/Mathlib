import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { unauthorized, badRequest, validationError, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { DEFAULT_EXAM_PICK_RULE, EXAM_DIFFICULTIES, EXAM_PICK_RULES, EXAM_SCOPES, MAX_EXAM_QUESTIONS, selectSourceItems, selectSourceItemsByBlueprint } from "@/lib/exam";
import { getAppTimeZone } from "@/lib/config";
import { formatDateTime } from "@/lib/date-time";

const logger = createLogger('api:exams');

const sectionSchema = z.object({
    type: z.enum(['choice', 'fill_in', 'solution']),
    totalCount: z.number().int().min(1).max(50),
    tagQuotas: z.array(z.object({
        tagName: z.string().trim().min(1),
        count: z.number().int().min(1).max(50),
    })).default([]),
});

const createSchema = z.object({
    subjectIds: z.array(z.string().min(1)).min(1).max(50),
    tagNames: z.array(z.string().trim().min(1)).max(50).optional(),
    scope: z.enum(EXAM_SCOPES).default('all'),
    count: z.number().int().min(1).max(MAX_EXAM_QUESTIONS).optional(),
    sections: z.array(sectionSchema).optional(),
    pickRule: z.enum(EXAM_PICK_RULES).default(DEFAULT_EXAM_PICK_RULE),
    difficulty: z.enum(EXAM_DIFFICULTIES).default('medium'),
    title: z.string().trim().max(100).optional(),
    language: z.enum(['zh', 'en']).optional(),
});

/**
 * GET /api/exams
 * 当前用户的试卷列表（按创建时间倒序）
 */
export async function GET() {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return unauthorized("Authentication required");
        }

        const papers = await prisma.examPaper.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                title: true,
                status: true,
                scope: true,
                difficulty: true,
                requestedCount: true,
                resultsRecordedAt: true,
                createdAt: true,
                questions: { select: { status: true, _count: { select: { practiceRecords: true } } } },
            },
        });

        return NextResponse.json(papers.map(({ questions, ...paper }) => ({
            ...paper,
            questionCount: questions.length,
            readyCount: questions.filter((question) => question.status === 'ready').length,
            recordedCount: questions.filter((question) => question._count.practiceRecords > 0).length,
        })));
    } catch (error) {
        logger.error({ error }, 'Error listing exam papers');
        return internalError("Failed to list exam papers");
    }
}

/**
 * POST /api/exams
 * 按条件与抽题规则（默认优先练习较少的题目）抽取错题，创建试卷并在后台生成举一反三题目
 */
export async function POST(req: Request) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return unauthorized("Authentication required");
        }

        const parsed = createSchema.safeParse(await req.json());
        if (!parsed.success) {
            return validationError("Invalid exam options", parsed.error.issues);
        }
        const { subjectIds, tagNames, scope, count: rawCount, sections, pickRule, difficulty } = parsed.data;

        // 只允许使用自己的题库
        const notebooks = await prisma.subject.findMany({
            where: { id: { in: subjectIds }, userId: user.id },
            select: { id: true, name: true },
        });
        if (notebooks.length === 0) {
            return badRequest("NO_SOURCE_ITEMS");
        }

        const notebookIds = notebooks.map((notebook) => notebook.id);
        const hasSections = Array.isArray(sections) && sections.length > 0;
        const requestedCount = hasSections
            ? sections.reduce((sum, s) => sum + s.totalCount, 0)
            : (rawCount || 10);

        let sources;
        try {
            if (hasSections) {
                sources = await selectSourceItemsByBlueprint(user.id, {
                    subjectIds: notebookIds,
                    scope,
                    pickRule,
                    sections: sections!,
                });
            } else {
                sources = await selectSourceItems(user.id, {
                    subjectIds: notebookIds,
                    tagNames,
                    scope,
                    count: requestedCount,
                    pickRule,
                });
            }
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
            || `${notebooks.map((notebook) => notebook.name).join('、')} ${formatDateTime(new Date(), 'yyyy-MM-dd HH:mm', getAppTimeZone())}`;

        // 纯本地原题组卷（零 API 消耗，直接就绪）
        const paper = await prisma.examPaper.create({
            data: {
                userId: user.id,
                title,
                status: 'ready',
                scope,
                difficulty,
                requestedCount,
                subjectIds: JSON.stringify(notebookIds),
                tagNames: tagNames && tagNames.length > 0 ? JSON.stringify(tagNames) : null,
                blueprintConfig: hasSections ? JSON.stringify({ sections, pickStrategy: pickRule }) : null,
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
                        status: 'ready',
                    })),
                },
            },
            select: { id: true, title: true, requestedCount: true, _count: { select: { questions: true } } },
        });

        logger.info({ paperId: paper.id, count: sources.length, requested: requestedCount }, 'Exam paper created offline from library');
        return NextResponse.json({
            id: paper.id,
            title: paper.title,
            requestedCount: paper.requestedCount,
            questionCount: paper._count.questions,
            status: 'ready',
        }, { status: 201 });
    } catch (error) {
        logger.error({ error }, 'Error creating exam paper');
        return internalError("Failed to create exam paper");
    }
}
