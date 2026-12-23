import { NextRequest, NextResponse } from "next/server";
import type { KnowledgeTag } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:tags");

interface TagTreeNode {
    id: string;
    name: string;
    code: string | null;
    isSystem: boolean;
    children: TagTreeNode[];
}

function buildTagTree(tags: KnowledgeTag[]): TagTreeNode[] {
    const tagMap = new Map<string, TagTreeNode>();
    const roots: TagTreeNode[] = [];
    for (const tag of tags) {
        tagMap.set(tag.id, {
            id: tag.id,
            name: tag.name,
            code: tag.code,
            isSystem: tag.isSystem,
            children: [],
        });
    }
    for (const tag of tags) {
        const node = tagMap.get(tag.id)!;
        if (tag.parentId && tagMap.has(tag.parentId)) {
            tagMap.get(tag.parentId)!.children.push(node);
        } else {
            roots.push(node);
        }
    }
    return roots;
}

export async function GET(request: NextRequest) {
    try {
        const user = await getLocalUser();
        const { searchParams } = new URL(request.url);
        const subject = searchParams.get("subject");
        const flat = searchParams.get("flat") === "true";

        if (!subject) {
            return NextResponse.json({ error: "Subject is required" }, { status: 400 });
        }

        const tags = await prisma.knowledgeTag.findMany({
            where: {
                subject,
                OR: [{ isSystem: true }, { userId: user.id }],
            },
            orderBy: [{ order: "asc" }, { name: "asc" }],
        });

        if (flat) {
            const leafTags = tags.filter((t) => !tags.some((other) => other.parentId === t.id));
            return NextResponse.json({
                tags: leafTags.map((t) => {
                    const parent = t.parentId ? tags.find((p) => p.id === t.parentId) : null;
                    return {
                        id: t.id,
                        name: t.name,
                        isSystem: t.isSystem,
                        parentId: t.parentId,
                        parentName: parent ? parent.name : null,
                    };
                }),
            });
        }

        return NextResponse.json({ tags: buildTagTree(tags) });
    } catch (error) {
        logger.error({ error }, "Error fetching tags");
        return NextResponse.json({ error: "Failed to fetch tags" }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    try {
        const user = await getLocalUser();
        const body = await request.json();
        const { name, subject, parentId } = body;

        const trimmedName = typeof name === "string" ? name.trim() : "";
        if (!trimmedName || !subject) {
            return NextResponse.json({ error: "Name and subject are required" }, { status: 400 });
        }

        const existingSystem = await prisma.knowledgeTag.findFirst({
            where: { name: trimmedName, subject, isSystem: true },
        });
        if (existingSystem) {
            return NextResponse.json(
                { error: "该标签已存在于教材标准标签库中", code: "SYSTEM_TAG_EXISTS", tag: existingSystem },
                { status: 409 },
            );
        }

        const existing = await prisma.knowledgeTag.findFirst({
            where: { name: trimmedName, subject, userId: user.id, parentId: parentId || null },
        });
        if (existing) {
            return NextResponse.json({ error: "Tag already exists in this group" }, { status: 409 });
        }

        const tag = await prisma.knowledgeTag.create({
            data: {
                name: trimmedName,
                subject,
                parentId: parentId || null,
                isSystem: false,
                userId: user.id,
            },
        });

        return NextResponse.json({ tag }, { status: 201 });
    } catch (error) {
        logger.error({ error }, "Error creating tag");
        return NextResponse.json({ error: "Failed to create tag" }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const user = await getLocalUser();
        const { searchParams } = new URL(request.url);
        const tagId = searchParams.get("id");
        if (!tagId) {
            return NextResponse.json({ error: "Tag ID is required" }, { status: 400 });
        }

        const tag = await prisma.knowledgeTag.findFirst({
            where: { id: tagId, userId: user.id, isSystem: false },
        });
        if (!tag) {
            return NextResponse.json({ error: "Tag not found or not deletable" }, { status: 404 });
        }

        await prisma.knowledgeTag.delete({ where: { id: tagId } });
        return NextResponse.json({ success: true });
    } catch (error) {
        logger.error({ error }, "Error deleting tag");
        return NextResponse.json({ error: "Failed to delete tag" }, { status: 500 });
    }
}
