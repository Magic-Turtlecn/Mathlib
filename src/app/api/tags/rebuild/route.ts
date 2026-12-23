import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { internalError } from "@/lib/api-errors";
import { getLocalUser } from "@/lib/local-user";
import { createLogger } from "@/lib/logger";
import { MATH_CURRICULUM, MATH_GRADE_ORDER } from "@/lib/tag-data/math";
import { findParentTagIdForGrade } from "@/lib/tag-recognition";
import { prisma } from "@/lib/prisma";

/** 数学：年级 → 章 → 节 → 知识点 */
type SectionedCurriculum = Record<string, Array<{ chapter: string; sections: Array<{ section: string; tags: string[] }> }>>;

const logger = createLogger("api:tags:rebuild");

interface TagAssociation {
    errorItemId: string;
    tagName: string;
    subject: string;
}

/**
 * POST /api/tags/rebuild
 * 重建北师大版初中数学（七至九年级）标准知识点标签库，并自动保留已有题目的标签关联。
 */
export async function POST() {
    try {
        const localUser = await getLocalUser();
        logger.info("Rebuilding system math tags");
        let totalCreated = 0;
        let associationsRestored = 0;
        let customTagsCreated = 0;

        await prisma.$transaction(async (tx) => {
            const associations: TagAssociation[] = [];
            const itemsWithSystemTags = await tx.errorItem.findMany({
                select: {
                    id: true,
                    tags: {
                        where: { isSystem: true },
                        select: { name: true, subject: true },
                    },
                },
            });

            for (const item of itemsWithSystemTags) {
                for (const tag of item.tags) {
                    associations.push({
                        errorItemId: item.id,
                        tagName: tag.name,
                        subject: tag.subject,
                    });
                }
            }

            await tx.knowledgeTag.deleteMany({ where: { isSystem: true } });
            totalCreated += await seedMath(tx, MATH_CURRICULUM, MATH_GRADE_ORDER);

            const associationsByItem = new Map<string, TagAssociation[]>();
            for (const assoc of associations) {
                const list = associationsByItem.get(assoc.errorItemId) || [];
                list.push(assoc);
                associationsByItem.set(assoc.errorItemId, list);
            }

            for (const [errorItemId, itemAssociations] of associationsByItem) {
                const newTagIds: string[] = [];

                for (const assoc of itemAssociations) {
                    const newTag = await tx.knowledgeTag.findFirst({
                        where: {
                            name: assoc.tagName,
                            subject: assoc.subject,
                            isSystem: true,
                        },
                        select: { id: true },
                    });

                    if (newTag) {
                        newTagIds.push(newTag.id);
                        associationsRestored++;
                    } else {
                        let customTag = await tx.knowledgeTag.findFirst({
                            where: {
                                name: assoc.tagName,
                                subject: assoc.subject,
                                userId: localUser.id,
                            },
                            select: { id: true },
                        });

                        if (!customTag) {
                            const errorItem = await tx.errorItem.findUnique({
                                where: { id: errorItemId },
                                select: { gradeSemester: true },
                            });
                            const parentId = await findParentTagIdForGrade(errorItem?.gradeSemester, assoc.subject);
                            customTag = await tx.knowledgeTag.create({
                                data: {
                                    name: assoc.tagName,
                                    subject: assoc.subject,
                                    isSystem: false,
                                    userId: localUser.id,
                                    parentId: parentId || null,
                                },
                                select: { id: true },
                            });
                            customTagsCreated++;
                        }

                        newTagIds.push(customTag.id);
                        associationsRestored++;
                    }
                }

                if (newTagIds.length > 0) {
                    await tx.errorItem.update({
                        where: { id: errorItemId },
                        data: {
                            tags: {
                                connect: newTagIds.map((id) => ({ id })),
                            },
                        },
                    });
                }
            }
        }, { timeout: 120000 });

        logger.info({ totalCreated, associationsRestored, customTagsCreated }, "System math tags rebuilt");
        return NextResponse.json({
            success: true,
            count: totalCreated,
            associationsRestored,
            customTagsCreated,
            message: "标准知识点标签库已重建",
        });
    } catch (error) {
        logger.error({ error }, "Failed to rebuild system math tags");
        return internalError("Failed to rebuild tags");
    }
}

async function seedMath(tx: Prisma.TransactionClient, curriculum: SectionedCurriculum, gradeOrder: Record<string, number>) {
    let count = 0;
    for (const [gradeSemester, chapters] of Object.entries(curriculum)) {
        const gradeNode = await tx.knowledgeTag.create({
            data: {
                name: gradeSemester,
                subject: "math",
                parentId: null,
                isSystem: true,
                order: gradeOrder[gradeSemester] || 99,
            },
        });
        count++;

        for (let chapterIdx = 0; chapterIdx < chapters.length; chapterIdx++) {
            const chapter = chapters[chapterIdx];
            const chapterNode = await tx.knowledgeTag.create({
                data: {
                    name: chapter.chapter,
                    subject: "math",
                    parentId: gradeNode.id,
                    isSystem: true,
                    order: chapterIdx + 1,
                },
            });
            count++;

            for (let sectionIdx = 0; sectionIdx < chapter.sections.length; sectionIdx++) {
                const section = chapter.sections[sectionIdx];
                const sectionNode = await tx.knowledgeTag.create({
                    data: {
                        name: section.section,
                        subject: "math",
                        parentId: chapterNode.id,
                        isSystem: true,
                        order: sectionIdx + 1,
                    },
                });
                count++;

                for (let tagIdx = 0; tagIdx < section.tags.length; tagIdx++) {
                    await tx.knowledgeTag.create({
                        data: {
                            name: section.tags[tagIdx],
                            subject: "math",
                            parentId: sectionNode.id,
                            isSystem: true,
                            order: tagIdx + 1,
                        },
                    });
                    count++;
                }
            }
        }
    }
    return count;
}
