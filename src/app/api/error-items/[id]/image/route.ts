import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { badRequest, internalError, notFound } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:error-items:image");

const MAX_IMAGE_LENGTH = 20 * 1024 * 1024;

const bodySchema = z.object({
    imageDataUrl: z.string()
        .max(MAX_IMAGE_LENGTH)
        .regex(/^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/),
});

async function ensureItemExists(id: string): Promise<NextResponse | null> {
    const item = await prisma.errorItem.findUnique({ where: { id }, select: { id: true } });
    return item ? null : notFound("Item not found");
}

/** 替换（或补充）原题图片 */
export async function PUT(
    req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const missing = await ensureItemExists(id);
        if (missing) return missing;

        const parsed = bodySchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
            return badRequest("INVALID_IMAGE");
        }

        await prisma.errorItem.update({ where: { id }, data: { originalImageUrl: parsed.data.imageDataUrl } });
        logger.info({ errorItemId: id, imageLength: parsed.data.imageDataUrl.length }, "Original image replaced");
        return NextResponse.json({ originalImageUrl: parsed.data.imageDataUrl });
    } catch (error) {
        logger.error({ error }, "Error replacing original image");
        return internalError("Failed to replace image");
    }
}

/** 移除原题图片，保留题干、解答与配图 */
export async function DELETE(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id } = await params;

    try {
        const missing = await ensureItemExists(id);
        if (missing) return missing;

        await prisma.errorItem.update({ where: { id }, data: { originalImageUrl: "" } });
        logger.info({ errorItemId: id }, "Original image removed");
        return NextResponse.json({ originalImageUrl: "" });
    } catch (error) {
        logger.error({ error }, "Error removing original image");
        return internalError("Failed to remove image");
    }
}
