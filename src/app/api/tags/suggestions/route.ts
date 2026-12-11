import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { createLogger } from "@/lib/logger";
import type { Prisma } from "@prisma/client";

const logger = createLogger('api:tags:suggestions');

/**
 * GET /api/tags/suggestions
 * 获取标签建议（支持搜索）
 * Query params: 
 *   - q: 搜索词
 *   - subject: 学科 (可选, e.g., 'math')
 *   - stage: 学段 (可选)
 * 
 * 现在从数据库 KnowledgeTag 表查询，包含系统标签和用户的自定义标签
 */
export async function GET(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        const { searchParams } = new URL(req.url);
        const query = searchParams.get("q")?.toLowerCase() || "";
        const subject = searchParams.get("subject") || undefined;
        const stage = searchParams.get("stage") || undefined;

        let user;
        if (session?.user?.email) {
            user = await prisma.user.findUnique({
                where: { email: session.user.email },
                select: { id: true }
            });
        }

        // 如果没有 session, 尝试默认用户? 还是只返回系统标签? 
        // 按照现有逻辑，很多地方都有 fallback 到默认用户的逻辑，这里也保持一致比较好，
        // 或者只返回系统标签。稳妥起见，如果已登录则返回用户标签。

        const whereCondition: Prisma.KnowledgeTagWhereInput = {
            ...(subject ? { subject } : {}),
            OR: [
                { isSystem: true },
                ...(user ? [{ userId: user.id }] : [])
            ]
        };

        // Fetch all system tags AND user tags for the subject
        const allTags = await prisma.knowledgeTag.findMany({
            where: whereCondition,
            select: {
                id: true,
                name: true,
                parentId: true,
                userId: true,
                isSystem: true,
                children: { select: { id: true } }, // Check if leaf
            },
        });

        // Identify leaf nodes (suggestions candidates)
        // A node is a leaf if it has no children in the fetched set
        // Actually, we can check children array length from the query
        // But the query for 'children' relies on the relation.
        // Let's filter in memory.

        // 构建节点映射用于回溯学段与所属章节
        const tagMap = new Map<string, typeof allTags[0]>();
        allTags.forEach(t => tagMap.set(t.id, t));

        // 学段过滤：叶子节点与非叶子节点均可参与检索（搜索时允许匹配教材章节或知识点名）
        let candidates = allTags.filter((tag) => {
            if (!query && tag.children.length > 0) return false;
            if (!stage || !tag.isSystem) return true;

            const allowedGradePatterns: Record<string, string[]> = {
                'primary': ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'],
                'junior_high': ['七年级', '八年级', '九年级'],
                'senior_high': ['高一', '高二', '高三'],
            };
            const filters = allowedGradePatterns[stage];
            if (!filters) return true;

            let current = tag;
            while (current.parentId && tagMap.get(current.parentId)) {
                current = tagMap.get(current.parentId)!;
            }
            return filters.some(f => current.name.includes(f));
        });

        // 按搜索词过滤（对非叶子教材节点，仅在名称精准或明确包含搜索词时保留，优先叶子知识点）
        if (query) {
            candidates = candidates.filter((tag) => {
                const lower = tag.name.toLowerCase();
                if (!lower.includes(query)) return false;
                if (tag.children.length > 0 && !tag.isSystem) return false;
                return true;
            });
        }

        // 同名去重：系统教材标签（isSystem=true）和叶子节点优先
        const deduped = new Map<string, typeof allTags[0]>();
        for (const tag of candidates) {
            const prev = deduped.get(tag.name);
            if (!prev) {
                deduped.set(tag.name, tag);
                continue;
            }
            if (!prev.isSystem && tag.isSystem) {
                deduped.set(tag.name, tag);
            } else if (prev.isSystem === tag.isSystem && prev.children.length > 0 && tag.children.length === 0) {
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
        const items = finalTags.map((tag) => {
            const parent = tag.parentId ? tagMap.get(tag.parentId) : null;
            return {
                name: tag.name,
                isSystem: tag.isSystem,
                groupName: parent?.name ?? null,
            };
        });

        return NextResponse.json({
            suggestions: items.map((s) => s.name),
            items,
            total: uniqueList.length,
        });
    } catch (error) {
        logger.error({ error }, 'Error getting tag suggestions');
        return NextResponse.json(
            { message: "Failed to get tag suggestions" },
            { status: 500 }
        );
    }
}

