import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { badRequest, conflict, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { isValidNotebookScope, stageFromEducationStage, STAGE_SUBJECTS, type NotebookSubject } from "@/lib/notebook-scope";

const logger = createLogger("api:notebooks");

export async function GET() {
    try {
        const user = await getLocalUser();

        let notebooks = await prisma.subject.findMany({
            where: { userId: user.id },
            include: { _count: { select: { errorItems: true } } },
            orderBy: { createdAt: "desc" },
        });

        if (notebooks.length === 0) {
            const stage = stageFromEducationStage(user.educationStage);
            const defaults: { name: string; subjectKey: NotebookSubject }[] = [{ name: "数学", subjectKey: "math" }];
            const defaultSubjects = defaults.filter((s) => STAGE_SUBJECTS[stage].includes(s.subjectKey));

            await Promise.all(defaultSubjects.map(({ name, subjectKey }) =>
                prisma.subject.create({
                    data: { name, stage, subjectKey, userId: user.id },
                }),
            ));

            notebooks = await prisma.subject.findMany({
                where: { userId: user.id },
                include: { _count: { select: { errorItems: true } } },
                orderBy: { createdAt: "desc" },
            });
        }

        return NextResponse.json(notebooks);
    } catch (error) {
        logger.error({ error }, "Error fetching notebooks");
        return internalError("Failed to fetch notebooks");
    }
}

export async function POST(req: Request) {
    try {
        const user = await getLocalUser();
        const body = await req.json();
        const { name, stage, subjectKey } = body;

        if (typeof name !== "string" || !name.trim()) {
            return badRequest("Notebook name is required");
        }
        if (!isValidNotebookScope(stage, subjectKey)) {
            return badRequest("A valid stage and subject are required");
        }

        const existing = await prisma.subject.findUnique({
            where: { name_userId: { name: name.trim(), userId: user.id } },
        });
        if (existing) {
            return conflict("Notebook with this name already exists");
        }

        const notebook = await prisma.subject.create({
            data: { name: name.trim(), stage, subjectKey, userId: user.id },
            include: { _count: { select: { errorItems: true } } },
        });

        return NextResponse.json(notebook, { status: 201 });
    } catch (error) {
        logger.error({ error }, "Error creating notebook");
        return internalError("Failed to create notebook");
    }
}
