import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { badRequest, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { generateUniqueShortId, isShortId } from "@/lib/short-id";
import { findDuplicateQuestion } from "@/lib/question-deduplication";
import { parseDifficultyStars } from "@/lib/question-schema";
import { resolveNotebookScope } from "@/lib/notebook-scope";
import { sanitizeFigureGgb, sanitizeFigureSvg } from "@/lib/figure-svg";
import { getDefaultPaperLevel } from "@/lib/paper-level";
import { EXAM_DIFFICULTIES, summarizePaperStatus } from "@/lib/exam";

const logger = createLogger("api:import");

interface ImportData {
    version: number;
    exportedAt?: string;
    user?: {
        id?: string;
        email?: string;
        name?: string | null;
        educationStage?: string | null;
        enrollmentYear?: number | null;
        questionDuplicateThreshold?: number;
    };
    subjects?: Array<{
        id: string;
        name: string;
        stage?: string | null;
        subjectKey?: string | null;
    }>;
    customTags?: Array<{
        id: string;
        name: string;
        subject: string;
        parentId: string | null;
        order: number;
        code: string | null;
    }>;
    errorItems: Array<{
        id: string;
        shortId?: string | null;
        subjectId: string | null;
        originalImageUrl?: string;
        questionText?: string | null;
        answerText?: string | null;
        analysis?: string | null;
        knowledgePoints?: string | null;
        userNotes?: string | null;
        gradeSemester?: string | null;
        paperLevel?: string | null;
        difficultyStars?: number | null;
        questionType?: string | null;
        hasFigure?: boolean;
        figureSvg?: string | null;
        figureGgb?: string | null;
        options?: string | null;
        geogebraCommands?: string | null;
        createdAt?: string;
        updatedAt?: string;
        tags?: Array<{ id: string; name: string; subject: string }>;
    }>;
    examPapers?: Array<{
        id: string;
        title: string;
        status?: string;
        difficulty?: string;
        requestedCount?: number;
        subjectIds?: string;
        tagNames?: string | null;
        blueprintConfig?: string | null;
        createdAt?: string;
        updatedAt?: string;
        questions?: Array<{
            id: string;
            order: number;
            errorItemId: string | null;
            sourceShortId: string;
            questionType?: string | null;
            status?: string;
            questionText?: string | null;
            answerText?: string | null;
            analysis?: string | null;
            figureSvg?: string | null;
            options?: string | null;
            error?: string | null;
        }>;
    }>;
}

function safeParseDate(dateStr: string | undefined | null): Date | undefined {
    if (!dateStr) return undefined;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? undefined : d;
}

function mapSubjectIds(raw: string | null | undefined, subjectIdMap: Map<string, string>): string {
    try {
        const ids: unknown = JSON.parse(raw || "[]");
        if (!Array.isArray(ids)) return "[]";
        return JSON.stringify(ids.flatMap((id) => (typeof id === "string" && subjectIdMap.has(id) ? [subjectIdMap.get(id)!] : [])));
    } catch {
        return "[]";
    }
}

export async function POST(req: Request) {
    try {
        const user = await getLocalUser();
        const contentLength = req.headers.get("content-length");
        if (contentLength && parseInt(contentLength, 10) > 50 * 1024 * 1024) {
            return badRequest("Request body too large (max 50MB)");
        }

        const body = (await req.json()) as ImportData;
        if (!body.version || !Array.isArray(body.errorItems)) {
            return badRequest("Invalid import data format");
        }

        const stats = {
            subjectsCreated: 0,
            tagsCreated: 0,
            errorItemsCreated: 0,
            examPapersCreated: 0,
            tagsLinked: 0,
            duplicateErrorItems: 0,
            preferencesRestored: false,
        };

        await prisma.$transaction(async (tx) => {
            const thresholdParsed = z.number().min(1).max(100).safeParse(body.user?.questionDuplicateThreshold);
            if (thresholdParsed.success) {
                await tx.user.update({
                    where: { id: user.id },
                    data: { questionDuplicateThreshold: thresholdParsed.data },
                });
                stats.preferencesRestored = true;
            }

            const subjectIdMap = new Map<string, string>();
            for (const subject of body.subjects || []) {
                const existing = await tx.subject.findFirst({ where: { name: subject.name, userId: user.id } });
                if (existing) {
                    subjectIdMap.set(subject.id, existing.id);
                } else {
                    const scope = resolveNotebookScope(subject);
                    const created = await tx.subject.create({
                        data: { name: subject.name, stage: scope.stage, subjectKey: scope.subject, userId: user.id },
                    });
                    subjectIdMap.set(subject.id, created.id);
                    stats.subjectsCreated++;
                }
            }

            const tagIdMap = new Map<string, string>();
            for (const tag of body.customTags || []) {
                const existing = await tx.knowledgeTag.findFirst({
                    where: { name: tag.name, userId: user.id, isSystem: false },
                });
                if (existing) {
                    tagIdMap.set(tag.id, existing.id);
                } else {
                    const newParentId = tag.parentId && tagIdMap.has(tag.parentId) ? tagIdMap.get(tag.parentId) : undefined;
                    const created = await tx.knowledgeTag.create({
                        data: {
                            name: tag.name,
                            subject: tag.subject || "math",
                            isSystem: false,
                            userId: user.id,
                            parentId: newParentId,
                            order: tag.order || 0,
                            code: tag.code,
                        },
                    });
                    tagIdMap.set(tag.id, created.id);
                    stats.tagsCreated++;
                }
            }

            const allTagNames = new Set<string>();
            for (const item of body.errorItems) {
                for (const tag of item.tags || []) allTagNames.add(tag.name);
            }
            const preloadedTags = await tx.knowledgeTag.findMany({
                where: {
                    name: { in: Array.from(allTagNames) },
                    OR: [{ isSystem: true }, { userId: user.id }],
                },
            });
            const tagNameMap = new Map<string, string>();
            for (const tag of preloadedTags) {
                if (!tagNameMap.has(tag.name) || tag.userId === user.id) {
                    tagNameMap.set(tag.name, tag.id);
                }
            }

            const errorItemIdMap = new Map<string, string>();
            for (const item of body.errorItems) {
                const newSubjectId = item.subjectId ? subjectIdMap.get(item.subjectId) : undefined;
                const duplicate = await findDuplicateQuestion(tx, user.id, item);
                if (duplicate) {
                    errorItemIdMap.set(item.id, duplicate.id);
                    stats.duplicateErrorItems++;
                    continue;
                }

                const keepShortId = isShortId(item.shortId)
                    && !(await tx.errorItem.findUnique({ where: { shortId: item.shortId }, select: { id: true } }));
                const difficultyStars = parseDifficultyStars(item.difficultyStars);
                const figureSvg = sanitizeFigureSvg(item.figureSvg);
                const figureGgb = figureSvg ? sanitizeFigureGgb(item.figureGgb) : null;

                const created = await tx.errorItem.create({
                    data: {
                        shortId: keepShortId ? item.shortId : await generateUniqueShortId(tx),
                        userId: user.id,
                        subjectId: newSubjectId || undefined,
                        originalImageUrl: item.originalImageUrl || "",
                        questionText: item.questionText,
                        answerText: item.answerText,
                        analysis: item.analysis,
                        knowledgePoints: item.knowledgePoints,
                        userNotes: item.userNotes,
                        gradeSemester: item.gradeSemester,
                        paperLevel: item.paperLevel ?? getDefaultPaperLevel(difficultyStars),
                        difficultyStars,
                        questionType: item.questionType || "solution",
                        hasFigure: item.hasFigure === true || figureSvg !== null,
                        figureSvg,
                        figureGgb,
                        options: typeof item.options === "string" && item.options ? item.options : null,
                        geogebraCommands: typeof item.geogebraCommands === "string" && item.geogebraCommands ? item.geogebraCommands : null,
                        createdAt: safeParseDate(item.createdAt),
                        updatedAt: safeParseDate(item.updatedAt),
                    },
                });
                errorItemIdMap.set(item.id, created.id);
                stats.errorItemsCreated++;

                if (item.tags && item.tags.length > 0) {
                    const tagConnections: { id: string }[] = [];
                    for (const tag of item.tags) {
                        if (tagIdMap.has(tag.id)) tagConnections.push({ id: tagIdMap.get(tag.id)! });
                        else if (tagNameMap.has(tag.name)) tagConnections.push({ id: tagNameMap.get(tag.name)! });
                    }
                    if (tagConnections.length > 0) {
                        await tx.errorItem.update({
                            where: { id: created.id },
                            data: { tags: { connect: tagConnections } },
                        });
                        stats.tagsLinked += tagConnections.length;
                    }
                }
            }

            for (const paper of body.examPapers || []) {
                const questions = Array.isArray(paper.questions) ? paper.questions : [];
                const createdAt = safeParseDate(paper.createdAt);
                const existing = createdAt && await tx.examPaper.findFirst({
                    where: { userId: user.id, title: paper.title, createdAt },
                    select: { id: true },
                });
                if (existing) continue;

                const statuses = questions.map((q) => (q.status === "ready" ? "ready" : "failed"));
                const created = await tx.examPaper.create({
                    data: {
                        userId: user.id,
                        title: String(paper.title || ""),
                        status: statuses.length > 0 ? summarizePaperStatus(statuses) : "failed",
                        difficulty: (EXAM_DIFFICULTIES as readonly string[]).includes(paper.difficulty || "") ? paper.difficulty! : "medium",
                        requestedCount: Number.isInteger(paper.requestedCount) && (paper.requestedCount ?? 0) > 0 ? paper.requestedCount! : questions.length,
                        subjectIds: mapSubjectIds(paper.subjectIds, subjectIdMap),
                        tagNames: typeof paper.tagNames === "string" ? paper.tagNames : null,
                        blueprintConfig: typeof paper.blueprintConfig === "string" ? paper.blueprintConfig : null,
                        createdAt,
                        updatedAt: safeParseDate(paper.updatedAt),
                    },
                });
                for (const [index, question] of questions.entries()) {
                    const errorItemId = question.errorItemId ? errorItemIdMap.get(question.errorItemId) : undefined;
                    await tx.examQuestion.create({
                        data: {
                            paperId: created.id,
                            order: Number.isInteger(question.order) ? question.order : index,
                            errorItemId,
                            sourceShortId: String(question.sourceShortId || ""),
                            questionType: question.questionType || null,
                            status: statuses[index],
                            questionText: question.questionText,
                            answerText: question.answerText,
                            analysis: question.analysis,
                            figureSvg: sanitizeFigureSvg(question.figureSvg),
                            options: typeof question.options === "string" && question.options ? question.options : null,
                            error: question.error,
                        },
                    });
                }
                stats.examPapersCreated++;
            }
        }, { timeout: 60000 });

        logger.info({ ...stats }, "Data import completed");
        return NextResponse.json({ success: true, stats });
    } catch (error) {
        logger.error({ error }, "Import failed");
        return internalError("Failed to import data");
    }
}
