import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { inferQuestionType, normalizeQuestionType } from "@/lib/question-type";

export { inferQuestionType, normalizeQuestionType };

export const EXAM_DIFFICULTIES = ["easy", "medium", "hard", "harder"] as const;
export const MAX_EXAM_QUESTIONS = 50;

export interface ExamSelection {
    subjectIds: string[];
    tagNames?: string[];
    count: number;
}

export interface BlueprintTagQuota {
    tagName: string;
    count: number;
}

export interface BlueprintSection {
    type: "choice" | "fill_in" | "solution";
    totalCount: number;
    tagQuotas: BlueprintTagQuota[];
}

export interface BlueprintSelection {
    subjectIds: string[];
    sections: BlueprintSection[];
}

export interface SelectedExamQuestionItem {
    id: string;
    shortId: string;
    questionType: "choice" | "fill_in" | "solution";
    questionText: string | null;
    answerText: string | null;
    analysis: string | null;
    figureSvg: string | null;
    options?: string | null;
}

/** 构造抽题条件：限定题库与可选知识点 */
export function buildSourceWhere(userId: string, selection: ExamSelection): Prisma.ErrorItemWhereInput {
    const where: Prisma.ErrorItemWhereInput = {
        userId,
        subjectId: { in: selection.subjectIds },
        shortId: { not: null },
    };
    if (selection.tagNames && selection.tagNames.length > 0) {
        where.tags = { some: { name: { in: selection.tagNames } } };
    }
    return where;
}

/** Fisher-Yates 洗牌后取前 count 个 */
export function sampleItems<T>(items: T[], count: number, random: () => number = Math.random): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, count);
}

/** 从题库随机抽取原题 */
export async function selectSourceItems(userId: string, selection: ExamSelection): Promise<SelectedExamQuestionItem[]> {
    const candidates = await prisma.errorItem.findMany({
        where: buildSourceWhere(userId, selection),
        select: {
            id: true,
            shortId: true,
            questionType: true,
            questionText: true,
            answerText: true,
            analysis: true,
            figureSvg: true,
            options: true,
        },
    });
    const picked = sampleItems(candidates, selection.count);
    return picked.map((item) => ({
        id: item.id,
        shortId: item.shortId!,
        questionType: normalizeQuestionType(item.questionType, item.questionText, item.answerText, item.analysis),
        questionText: item.questionText,
        answerText: item.answerText,
        analysis: item.analysis,
        figureSvg: item.figureSvg,
        options: item.options,
    }));
}

/** 按题型与必选知识点蓝图规则随机抽取原题 */
export async function selectSourceItemsByBlueprint(
    userId: string,
    selection: BlueprintSelection,
): Promise<SelectedExamQuestionItem[]> {
    const rawCandidates = await prisma.errorItem.findMany({
        where: {
            userId,
            subjectId: { in: selection.subjectIds },
            shortId: { not: null },
        },
        select: {
            id: true,
            shortId: true,
            questionType: true,
            questionText: true,
            answerText: true,
            analysis: true,
            figureSvg: true,
            options: true,
            tags: { select: { name: true } },
            knowledgePoints: true,
        },
    });

    const candidates = rawCandidates.map((c) => ({
        ...c,
        effectiveType: normalizeQuestionType(c.questionType, c.questionText, c.answerText, c.analysis),
        tagNamesSet: new Set(parseTagNames(c)),
    }));

    const result: SelectedExamQuestionItem[] = [];
    const usedIds = new Set<string>();

    for (const section of selection.sections) {
        if (section.totalCount <= 0) continue;
        const pool = candidates.filter((c) => c.effectiveType === section.type && !usedIds.has(c.id));
        const sectionSelected: typeof pool = [];

        for (const quota of section.tagQuotas) {
            if (quota.count <= 0) continue;
            const matched = pool.filter((c) => c.tagNamesSet.has(quota.tagName) && !sectionSelected.some((s) => s.id === c.id));
            if (matched.length < quota.count) {
                const typeName = section.type === "choice" ? "选择题" : section.type === "fill_in" ? "填空题" : "解答题";
                throw new Error(`INSUFFICIENT_TAG_QUESTIONS:${typeName}:${quota.tagName}:${matched.length}:${quota.count}`);
            }
            sectionSelected.push(...sampleItems(matched, quota.count));
        }

        const remainingCount = section.totalCount - sectionSelected.length;
        if (remainingCount > 0) {
            const availableRemaining = pool.filter((c) => !sectionSelected.some((s) => s.id === c.id));
            if (availableRemaining.length < remainingCount) {
                const typeName = section.type === "choice" ? "选择题" : section.type === "fill_in" ? "填空题" : "解答题";
                const totalAvailable = sectionSelected.length + availableRemaining.length;
                throw new Error(`INSUFFICIENT_TYPE_QUESTIONS:${typeName}:${totalAvailable}:${section.totalCount}`);
            }
            sectionSelected.push(...sampleItems(availableRemaining, remainingCount));
        }

        for (const item of sectionSelected) {
            usedIds.add(item.id);
            result.push({
                id: item.id,
                shortId: item.shortId!,
                questionType: section.type,
                questionText: item.questionText,
                answerText: item.answerText,
                analysis: item.analysis,
                figureSvg: item.figureSvg,
                options: item.options,
            });
        }
    }

    return result;
}

/** 统计指定题库的题型与知识点分布 */
export async function getExamPoolStats(userId: string, subjectIds: string[]) {
    const items = await prisma.errorItem.findMany({
        where: {
            userId,
            subjectId: { in: subjectIds },
            shortId: { not: null },
        },
        select: {
            id: true,
            questionType: true,
            questionText: true,
            answerText: true,
            tags: { select: { name: true } },
            knowledgePoints: true,
        },
    });

    const counts: Record<"choice" | "fill_in" | "solution", number> = { choice: 0, fill_in: 0, solution: 0 };
    const tagCounts: Record<"choice" | "fill_in" | "solution", Record<string, number>> = { choice: {}, fill_in: {}, solution: {} };

    for (const item of items) {
        const type = normalizeQuestionType(item.questionType, item.questionText, item.answerText);
        counts[type] = (counts[type] || 0) + 1;
        for (const tag of parseTagNames(item)) {
            tagCounts[type][tag] = (tagCounts[type][tag] || 0) + 1;
        }
    }

    return { total: items.length, counts, tagCounts };
}

export function summarizePaperStatus(statuses: string[]): "ready" | "partial" | "failed" {
    const ready = statuses.filter((status) => status === "ready").length;
    if (ready === statuses.length) return "ready";
    return ready === 0 ? "failed" : "partial";
}

function parseTagNames(item: { tags: { name: string }[]; knowledgePoints: string | null }): string[] {
    if (item.tags.length > 0) {
        return item.tags.map((tag) => tag.name);
    }
    try {
        const parsed = JSON.parse(item.knowledgePoints || "[]");
        return Array.isArray(parsed) ? parsed.filter((tag): tag is string => typeof tag === "string") : [];
    } catch {
        return [];
    }
}
