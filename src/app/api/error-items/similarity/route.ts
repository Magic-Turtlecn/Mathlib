import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, internalError, notFound, validationError } from "@/lib/api-errors";
import { getLocalUser } from "@/lib/local-user";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { calculateQuestionSimilarity, DEFAULT_QUESTION_DUPLICATE_THRESHOLD, duplicateQuestionSimilarity } from "@/lib/question-similarity";

const logger = createLogger("api:error-items:similarity");
const schema = z.object({ ids: z.tuple([z.string().min(1).max(200), z.string().min(1).max(200)]) })
    .refine(({ ids }) => ids[0] !== ids[1], { message: "Select two different questions" });

/** 比较两道题的相似度 */
export async function POST(req: Request) {
    try {
        const user = await getLocalUser();
        const parsed = schema.safeParse(await req.json());
        if (!parsed.success) return validationError("Invalid question selection", parsed.error.issues);

        const items = await prisma.errorItem.findMany({
            where: { userId: user.id, id: { in: parsed.data.ids } },
            select: { id: true, shortId: true, questionText: true, subject: { select: { name: true } } },
        });
        if (items.length !== 2) return notFound("Item not found");

        const ordered = parsed.data.ids.map((id) => items.find((item) => item.id === id)!);
        const texts = ordered.map((item) => item.questionText?.trim() || "");
        const similarity = calculateQuestionSimilarity(texts[0], texts[1]);
        if (similarity === null) return badRequest("Question text is required for similarity comparison");

        const threshold = user.questionDuplicateThreshold ?? DEFAULT_QUESTION_DUPLICATE_THRESHOLD;
        return NextResponse.json({
            similarity,
            threshold,
            duplicate: duplicateQuestionSimilarity(texts[0], texts[1], threshold) !== null,
            items: ordered.map((item, index) => ({
                id: item.id,
                shortId: item.shortId,
                questionText: texts[index],
                notebookName: item.subject?.name ?? null,
            })),
        });
    } catch (error) {
        logger.error({ error }, "相似度比较失败");
        return internalError("Failed to compare questions");
    }
}
