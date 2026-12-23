import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { internalError, validationError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:user");

const userUpdateSchema = z.object({
    name: z.string().optional(),
    educationStage: z.string().optional(),
    enrollmentYear: z.number().optional().nullable(),
    questionDuplicateThreshold: z.number().min(1).max(100).multipleOf(0.01).optional(),
});

export async function GET() {
    try {
        const user = await getLocalUser();
        return NextResponse.json({
            id: user.id,
            name: user.name,
            email: user.email,
            educationStage: user.educationStage,
            enrollmentYear: user.enrollmentYear,
            questionDuplicateThreshold: user.questionDuplicateThreshold,
        });
    } catch (error) {
        logger.error({ error }, "Failed to fetch local profile");
        return internalError("Failed to fetch user profile");
    }
}

export async function PATCH(req: Request) {
    try {
        const user = await getLocalUser();
        const body = await req.json();
        const parsed = userUpdateSchema.parse(body);

        const updateData: Prisma.UserUpdateInput = {};
        if (parsed.name && parsed.name.trim()) updateData.name = parsed.name.trim();
        if (parsed.educationStage && parsed.educationStage.trim()) updateData.educationStage = parsed.educationStage.trim();
        if (typeof parsed.enrollmentYear === "number" && !isNaN(parsed.enrollmentYear)) {
            updateData.enrollmentYear = parsed.enrollmentYear;
        }
        if (typeof parsed.questionDuplicateThreshold === "number") {
            updateData.questionDuplicateThreshold = parsed.questionDuplicateThreshold;
        }

        const updatedUser = await prisma.user.update({
            where: { id: user.id },
            data: updateData,
            select: {
                id: true,
                name: true,
                email: true,
                educationStage: true,
                enrollmentYear: true,
                questionDuplicateThreshold: true,
            },
        });

        return NextResponse.json(updatedUser);
    } catch (error) {
        logger.error({ error }, "Failed to update local profile");
        if (error instanceof z.ZodError) {
            return validationError("Invalid input", error.issues);
        }
        return internalError("Failed to update user profile");
    }
}
