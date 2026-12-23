import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { getAppTimeZone } from "@/lib/config";
import { shiftCalendarDate } from "@/lib/date-time";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MIN_PAGE_SIZE } from "@/lib/constants/pagination";
import { isShortId } from "@/lib/short-id";
import { normalizeQuestionType } from "@/lib/question-type";

const logger = createLogger("api:error-items:list");

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const subjectId = searchParams.get("subjectId");
    const query = searchParams.get("query");
    const timeRange = searchParams.get("timeRange");
    const tag = searchParams.get("tag");

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, parseInt(searchParams.get("pageSize") || String(DEFAULT_PAGE_SIZE), 10)));

    try {
        const user = await getLocalUser();
        const whereClause: Prisma.ErrorItemWhereInput = { userId: user.id };

        if (subjectId) {
            whereClause.subjectId = subjectId;
        }

        const andConditions: Prisma.ErrorItemWhereInput[] = [];

        if (query) {
            andConditions.push({
                OR: [
                    { questionText: { contains: query } },
                    { analysis: { contains: query } },
                    { knowledgePoints: { contains: query } },
                    ...(isShortId(query.trim()) ? [{ shortId: query.trim() }] : []),
                ],
            });
        }

        if (timeRange && timeRange !== "all") {
            const now = new Date();
            const timeZone = getAppTimeZone();
            let startDate = now;
            if (timeRange === "week") {
                startDate = shiftCalendarDate(now, timeZone, -7);
            } else if (timeRange === "month") {
                startDate = shiftCalendarDate(now, timeZone, 0, -1);
            }
            whereClause.createdAt = { gte: startDate };
        }

        const chapter = searchParams.get("chapter");
        if (chapter) {
            const chapterTagIds = await findChapterDescendantTagIds(chapter, user.id);
            if (chapterTagIds.length > 0) {
                whereClause.tags = { some: { id: { in: chapterTagIds } } };
            } else {
                whereClause.id = "__IMPOSSIBLE_ID__";
            }
        }

        if (tag && !chapter) {
            whereClause.knowledgePoints = { contains: tag };
        } else if (tag && chapter) {
            whereClause.tags = { some: { name: tag } };
        }

        const gradeSemester = searchParams.get("gradeSemester");
        if (gradeSemester) {
            Object.assign(whereClause, buildGradeFilter(gradeSemester));
        }

        const paperLevel = searchParams.get("paperLevel");
        if (paperLevel && paperLevel !== "all") {
            whereClause.paperLevel = paperLevel;
        }

        const questionType = searchParams.get("questionType");
        if (questionType && questionType !== "all") {
            whereClause.questionType = questionType;
        }

        if (andConditions.length > 0) {
            whereClause.AND = andConditions;
        }

        const total = await prisma.errorItem.count({ where: whereClause });
        const errorItems = await prisma.errorItem.findMany({
            where: whereClause,
            orderBy: { createdAt: "desc" },
            include: {
                subject: true,
                tags: true,
            },
            skip: (page - 1) * pageSize,
            take: pageSize,
        });

        const totalPages = Math.ceil(total / pageSize);

        return NextResponse.json({
            items: errorItems.map((item) => ({
                ...item,
                questionType: normalizeQuestionType(item.questionType, item.questionText, item.answerText, item.analysis),
            })),
            total,
            page,
            pageSize,
            totalPages,
        });
    } catch (error) {
        logger.error({ error }, "Error fetching items");
        return internalError("Failed to fetch error items");
    }
}

function buildGradeFilter(gradeSemester: string): Prisma.ErrorItemWhereInput {
    const gradeMap: Record<string, string[]> = {
        "七年级": ["七年级", "初一", "7年级", "七"],
        "八年级": ["八年级", "初二", "8年级", "八"],
        "九年级": ["九年级", "初三", "9年级", "九"],
        "高一": ["高一", "10年级"],
        "高二": ["高二", "11年级"],
        "高三": ["高三", "12年级"],
    };

    let targetGrades: string[] = [gradeSemester];
    let targetSemester = "";

    let foundKey = "";
    if (gradeSemester.includes("七年级") || gradeSemester.includes("初一")) foundKey = "七年级";
    else if (gradeSemester.includes("八年级") || gradeSemester.includes("初二")) foundKey = "八年级";
    else if (gradeSemester.includes("九年级") || gradeSemester.includes("初三")) foundKey = "九年级";
    else if (gradeSemester.includes("高一")) foundKey = "高一";
    else if (gradeSemester.includes("高二")) foundKey = "高二";
    else if (gradeSemester.includes("高三")) foundKey = "高三";
    else {
        const match = gradeSemester.match(/^(.+?)[上下]/);
        if (match) {
            targetGrades = [match[1]];
        } else {
            return { gradeSemester: { contains: gradeSemester } };
        }
    }

    if (foundKey) {
        targetGrades = gradeMap[foundKey];
    }

    if (gradeSemester.includes("上")) targetSemester = "上";
    else if (gradeSemester.includes("下")) targetSemester = "下";

    const orConditions: Prisma.ErrorItemWhereInput[] = [];
    targetGrades.forEach((grade) => {
        if (!targetSemester) {
            orConditions.push({ gradeSemester: { contains: grade } });
        } else {
            orConditions.push({ gradeSemester: { contains: `${grade}${targetSemester}` } });
            orConditions.push({ gradeSemester: { contains: `${grade}，${targetSemester}` } });
            orConditions.push({ gradeSemester: { contains: `${grade},${targetSemester}` } });
            orConditions.push({ gradeSemester: { contains: `${grade} ${targetSemester}` } });
            const semesterTerm = targetSemester === "上" ? "上期" : "下期";
            orConditions.push({ gradeSemester: { contains: `${grade}，${semesterTerm}` } });
        }
    });

    return orConditions.length === 0 ? { gradeSemester: { contains: gradeSemester } } : { OR: orConditions };
}

async function findChapterDescendantTagIds(chapterName: string, userId: string): Promise<string[]> {
    const chapterTag = await prisma.knowledgeTag.findFirst({
        where: {
            name: chapterName,
            OR: [{ isSystem: true }, { userId }],
        },
        select: { id: true },
    });
    if (!chapterTag) return [];

    const descendantIds: string[] = [chapterTag.id];
    const queue: string[] = [chapterTag.id];
    while (queue.length > 0) {
        const parentId = queue.shift()!;
        const children = await prisma.knowledgeTag.findMany({
            where: { parentId },
            select: { id: true },
        });
        for (const child of children) {
            descendantIds.push(child.id);
            queue.push(child.id);
        }
    }
    return descendantIds;
}
