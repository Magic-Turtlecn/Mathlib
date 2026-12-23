import { NextResponse } from "next/server";
import { z } from "zod";
import { getLocalUser } from "@/lib/local-user";
import { calculateGrade } from "@/lib/grade-calculator";
import { internalError, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { resolveOrCreateKnowledgeTag } from "@/lib/tag-recognition";
import { inferSubjectFromName } from "@/lib/knowledge-tags";
import { generateUniqueShortId } from "@/lib/short-id";
import { resolveNotebookForSubject } from "@/lib/notebook-resolver";
import { findDuplicateQuestion, formatDuplicateQuestion, runQuestionImportTransaction } from "@/lib/question-deduplication";
import { MAX_FIGURE_GGB_LENGTH, MAX_FIGURE_SVG_LENGTH, sanitizeFigureGgb, sanitizeFigureSvg } from "@/lib/figure-svg";
import { sanitizeOptions } from "@/lib/question-schema";
import { getDefaultPaperLevel } from "@/lib/paper-level";
import { getAppTimeZone } from "@/lib/config";
import { inferQuestionType } from "@/lib/question-type";

const logger = createLogger("api:error-items");

const importSchema = z.object({
    questionText: z.string().max(20000).nullish(),
    answerText: z.string().max(20000).nullish(),
    analysis: z.string().max(50000).nullish(),
    knowledgePoints: z.preprocess(
        (value) => typeof value === "string" ? value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean) : value,
        z.array(z.string().trim().min(1).max(200)).max(100).optional(),
    ),
    originalImageUrl: z.string().max(20 * 1024 * 1024).default(""),
    subjectId: z.string().nullish(),
    subjectName: z.string().max(100).nullish(),
    gradeSemester: z.string().max(100).nullish(),
    paperLevel: z.string().max(30).nullish(),
    difficultyStars: z.number().int().min(1).max(5).nullish(),
    questionType: z.enum(["choice", "fill_in", "solution"]).nullish(),
    hasFigure: z.boolean().optional(),
    figureSvg: z.string().max(MAX_FIGURE_SVG_LENGTH).nullish(),
    figureGgb: z.string().max(MAX_FIGURE_GGB_LENGTH).nullish(),
    options: z.union([z.string(), z.array(z.any())]).nullish(),
    geogebraCommands: z.string().nullish(),
});

export async function POST(req: Request) {
    logger.info("POST /api/error-items called");

    try {
        const parsed = importSchema.safeParse(await req.json());
        if (!parsed.success) return validationError("Invalid question import", parsed.error.issues);
        const body = parsed.data;
        const {
            questionText,
            answerText,
            analysis,
            knowledgePoints,
            originalImageUrl,
            subjectId: requestedSubjectId,
            subjectName,
            gradeSemester,
            paperLevel,
            difficultyStars,
            geogebraCommands,
        } = body;

        const figureSvg = sanitizeFigureSvg(body.figureSvg);
        const figureGgb = figureSvg ? sanitizeFigureGgb(body.figureGgb) : null;
        const hasFigure = !!body.hasFigure || figureSvg !== null;
        const parsedOptions = sanitizeOptions(body.options);
        const optionsStr = parsedOptions ? JSON.stringify(parsedOptions) : null;

        const user = await getLocalUser();

        const result = await runQuestionImportTransaction(async (tx) => {
            const duplicate = await findDuplicateQuestion(tx, user.id, body);
            if (duplicate) return formatDuplicateQuestion(tx, user.id, duplicate);

            let subjectId: string | undefined = requestedSubjectId || undefined;
            if (!subjectId && typeof subjectName === "string" && subjectName.trim()) {
                subjectId = (await resolveNotebookForSubject(user.id, subjectName, tx)).id;
            }

            let finalGradeSemester = gradeSemester;
            if (!finalGradeSemester && user.educationStage && user.enrollmentYear) {
                finalGradeSemester = calculateGrade(user.educationStage, user.enrollmentYear, new Date(), "zh", getAppTimeZone());
            }

            const tagNames: string[] = Array.isArray(knowledgePoints)
                ? Array.from(new Set(knowledgePoints.map((t) => t.trim()).filter(Boolean)))
                : [];
            const tagConnections: { id: string }[] = [];

            const subject = subjectId ? await tx.subject.findUnique({ where: { id: subjectId } }) : null;
            const subjectKey = inferSubjectFromName(subject?.name ?? subjectName ?? null) || "math";

            for (const tagName of tagNames) {
                const tag = await resolveOrCreateKnowledgeTag(
                    tagName,
                    user.id,
                    subjectKey,
                    finalGradeSemester,
                    tx,
                );
                tagConnections.push({ id: tag.id });
            }

            return tx.errorItem.create({
                data: {
                    shortId: await generateUniqueShortId(tx),
                    userId: user.id,
                    subjectId: subjectId || undefined,
                    originalImageUrl,
                    questionText,
                    answerText,
                    analysis,
                    knowledgePoints: JSON.stringify(tagNames),
                    gradeSemester: finalGradeSemester,
                    paperLevel: paperLevel ?? getDefaultPaperLevel(difficultyStars),
                    difficultyStars: difficultyStars ?? null,
                    questionType: body.questionType || inferQuestionType(questionText, answerText, analysis),
                    hasFigure,
                    figureSvg,
                    figureGgb,
                    options: optionsStr,
                    geogebraCommands: geogebraCommands || null,
                    tags: {
                        connect: tagConnections,
                    },
                },
                include: {
                    tags: true,
                    subject: { select: { id: true, name: true } },
                },
            });
        });

        const duplicate = "duplicate" in result && result.duplicate;
        return NextResponse.json(result, { status: duplicate ? 200 : 201 });
    } catch (error) {
        logger.error({ error }, "Error saving item");
        return internalError("Failed to save error item");
    }
}
