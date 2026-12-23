import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { badRequest, internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { resolveOrCreateKnowledgeTag } from "@/lib/tag-recognition";
import { getDefaultPaperLevel } from "@/lib/paper-level";
import { normalizeQuestionType } from "@/lib/question-type";
import { sanitizeOptions } from "@/lib/question-schema";
import { MAX_FIGURE_GGB_LENGTH, MAX_FIGURE_SVG_LENGTH, sanitizeFigureGgb, sanitizeFigureSvg } from "@/lib/figure-svg";

const logger = createLogger("api:error-items:id");

export async function GET(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        await getLocalUser();

        const errorItem = await prisma.errorItem.findUnique({
            where: { id },
            include: {
                subject: true,
                tags: true,
            },
        });

        if (!errorItem) {
            return notFound("Item not found");
        }

        return NextResponse.json({
            ...errorItem,
            questionType: normalizeQuestionType(errorItem.questionType, errorItem.questionText, errorItem.answerText, errorItem.analysis),
        });
    } catch (error) {
        logger.error({ error }, "Error fetching item");
        return internalError("Failed to fetch error item");
    }
}

export async function PUT(
    req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const user = await getLocalUser();
        const body = await req.json();
        const {
            knowledgePoints,
            gradeSemester,
            paperLevel,
            questionText,
            answerText,
            analysis,
            subjectId,
            geogebraCommands,
            difficultyStars,
            questionType,
            options,
            hasFigure,
            figureSvg,
            figureGgb,
        } = body;

        if (
            difficultyStars !== undefined &&
            difficultyStars !== null &&
            !(Number.isInteger(difficultyStars) && difficultyStars >= 1 && difficultyStars <= 5)
        ) {
            return badRequest("difficultyStars must be an integer from 1 to 5");
        }

        const errorItem = await prisma.errorItem.findUnique({
            where: { id },
            include: { subject: true },
        });

        if (!errorItem) {
            return notFound("Item not found");
        }

        const updateData: Prisma.ErrorItemUpdateInput = {};
        if (gradeSemester !== undefined) updateData.gradeSemester = gradeSemester;
        if (paperLevel !== undefined) updateData.paperLevel = paperLevel;
        else if (!errorItem.paperLevel) {
            const defaultPaperLevel = getDefaultPaperLevel(difficultyStars);
            if (defaultPaperLevel) updateData.paperLevel = defaultPaperLevel;
        }
        if (questionText !== undefined) updateData.questionText = questionText;
        if (answerText !== undefined) updateData.answerText = answerText;
        if (analysis !== undefined) updateData.analysis = analysis;
        if (subjectId !== undefined) {
            if (subjectId === "" || subjectId === null) {
                updateData.subject = { disconnect: true };
            } else {
                const targetSubject = await prisma.subject.findUnique({ where: { id: subjectId } });
                if (!targetSubject) {
                    return notFound("Notebook not found");
                }
                updateData.subject = { connect: { id: subjectId } };
            }
        }
        if (geogebraCommands !== undefined) updateData.geogebraCommands = geogebraCommands || null;
        if (difficultyStars !== undefined) updateData.difficultyStars = difficultyStars;
        if (options !== undefined) {
            const parsed = sanitizeOptions(options);
            updateData.options = parsed ? JSON.stringify(parsed) : null;
        }
        if (questionType !== undefined && (questionType === null || ["choice", "fill_in", "solution"].includes(questionType))) {
            updateData.questionType = questionType;
        }
        if (figureSvg !== undefined) {
            if (figureSvg === null || (typeof figureSvg === "string" && !figureSvg.trim())) {
                updateData.figureSvg = null;
                updateData.figureGgb = null;
                updateData.hasFigure = false;
            } else if (typeof figureSvg === "string") {
                if (figureSvg.length > MAX_FIGURE_SVG_LENGTH) {
                    return badRequest("Figure SVG exceeds maximum length");
                }
                const sanitized = sanitizeFigureSvg(figureSvg);
                if (!sanitized) {
                    return badRequest("Invalid figure SVG");
                }
                updateData.figureSvg = sanitized;
                updateData.hasFigure = hasFigure !== undefined ? Boolean(hasFigure) : true;
            } else {
                return badRequest("Invalid figure SVG");
            }
        } else if (hasFigure !== undefined) {
            updateData.hasFigure = Boolean(hasFigure);
        }
        if (figureGgb !== undefined) {
            if (figureGgb === null || (typeof figureGgb === "string" && !figureGgb.trim())) {
                updateData.figureGgb = null;
            } else if (typeof figureGgb === "string") {
                if (figureGgb.length > MAX_FIGURE_GGB_LENGTH) {
                    return badRequest("Figure GeoGebra data exceeds maximum length");
                }
                const sanitizedGgb = sanitizeFigureGgb(figureGgb);
                if (!sanitizedGgb) {
                    return badRequest("Invalid figure GeoGebra data");
                }
                updateData.figureGgb = sanitizedGgb;
            } else {
                return badRequest("Invalid figure GeoGebra data");
            }
        }

        if (knowledgePoints !== undefined) {
            const tagNames: string[] = Array.isArray(knowledgePoints)
                ? knowledgePoints
                : typeof knowledgePoints === "string"
                    ? JSON.parse(knowledgePoints)
                    : [];

            const contextGrade = gradeSemester !== undefined ? gradeSemester : errorItem.gradeSemester;
            const tagConnections: { id: string }[] = [];
            for (const rawTagName of tagNames) {
                const trimmed = typeof rawTagName === "string" ? rawTagName.trim() : "";
                if (!trimmed) continue;
                const tag = await resolveOrCreateKnowledgeTag(trimmed, user.id, "math", contextGrade);
                tagConnections.push({ id: tag.id });
            }

            updateData.tags = {
                set: [],
                connect: tagConnections,
            };
            updateData.knowledgePoints = JSON.stringify(tagNames);
        }

        logger.info({ id }, "Updating error item");

        const updated = await prisma.errorItem.update({
            where: { id },
            data: updateData,
            include: { tags: true },
        });

        return NextResponse.json(updated);
    } catch (error) {
        logger.error({ error }, "Error updating item");
        return internalError("Failed to update error item");
    }
}
