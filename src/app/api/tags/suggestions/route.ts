import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getLocalUser } from "@/lib/local-user";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:tags:suggestions");

export async function GET(req: Request) {
    try {
        const user = await getLocalUser();
        const { searchParams } = new URL(req.url);
        const query = searchParams.get("q")?.toLowerCase() || "";
        const subject = searchParams.get("subject") || undefined;
        const stage = searchParams.get("stage") || undefined;

        const whereCondition: Prisma.KnowledgeTagWhereInput = {
            ...(subject ? { subject } : {}),
            OR: [{ isSystem: true }, { userId: user.id }],
        };

        const allTags = await prisma.knowledgeTag.findMany({
            where: whereCondition,
            select: {
                id: true,
                name: true,
                parentId: true,
                userId: true,
                isSystem: true,
                children: { select: { id: true } },
            },
        });

        const tagMap = new Map<string, (typeof allTags)[0]>();
        allTags.forEach((t) => tagMap.set(t.id, t));

        let candidates = allTags.filter((tag) => {
            if (!query && tag.children.length > 0) return false;
            if (!stage || !tag.isSystem) return true;
            const allowedGradePatterns: Record<string, string[]> = {
                primary: ["一年级", "二年级", "三年级", "四年级", "五年级", "六年级"],
                junior_high: ["七年级", "八年级", "九年级"],
                senior_high: ["高一", "高二", "高三"],
            };
            const filters = allowedGradePatterns[stage];
            if (!filters) return true;
            let current = tag;
            while (current.parentId && tagMap.get(current.parentId)) {
                current = tagMap.get(current.parentId)!;
            }
            return filters.some((f) => current.name.includes(f));
        });

        if (query) {
            candidates = candidates.filter((tag) => {
                const lower = tag.name.toLowerCase();
                if (!lower.includes(query)) return false;
                if (tag.children.length > 0 && !tag.isSystem) return false;
                return true;
            });
        }

        const deduped = new Map<string, (typeof allTags)[0]>();
        for (const tag of candidates) {
            const prev = deduped.get(tag.name);
            if (!prev) {
                deduped.set(tag.name, tag);
                continue;
            }
            if (!prev.isSystem && tag.isSystem) deduped.set(tag.name, tag);
            else if (prev.isSystem === tag.isSystem && prev.children.length > 0 && tag.children.length === 0) {
                deduped.set(tag.name, tag);
            }
        }

        const uniqueList = Array.from(deduped.values());
        if (query) {
            uniqueList.sort((a, b) => {
                const aLower = a.name.toLowerCase();
                const bLower = b.name.toLowerCase();
                const aExact = aLower === query ? 0 : 1;
                const bExact = bLower === query ? 0 : 1;
                if (aExact !== bExact) return aExact - bExact;
                const aSystem = a.isSystem ? 0 : 1;
                const bSystem = b.isSystem ? 0 : 1;
                if (aSystem !== bSystem) return aSystem - bSystem;
                const aLeaf = a.children.length === 0 ? 0 : 1;
                const bLeaf = b.children.length === 0 ? 0 : 1;
                if (aLeaf !== bLeaf) return aLeaf - bLeaf;
                const aPrefix = aLower.startsWith(query) ? 0 : 1;
                const bPrefix = bLower.startsWith(query) ? 0 : 1;
                if (aPrefix !== bPrefix) return aPrefix - bPrefix;
                return a.name.length - b.name.length;
            });
        }

        const finalTags = uniqueList.slice(0, 30);
        const items = finalTags.map((tag) => ({
            name: tag.name,
            isSystem: tag.isSystem,
            groupName: (tag.parentId ? tagMap.get(tag.parentId) : null)?.name ?? null,
        }));

        return NextResponse.json({
            suggestions: items.map((s) => s.name),
            items,
            total: uniqueList.length,
        });
    } catch (error) {
        logger.error({ error }, "Error getting tag suggestions");
        return NextResponse.json({ message: "Failed to get tag suggestions" }, { status: 500 });
    }
}
