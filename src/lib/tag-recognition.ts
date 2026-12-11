
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function findParentTagIdForGrade(gradeSemester: string | null | undefined, subjectKey: string, client: Prisma.TransactionClient = prisma): Promise<string | null> {
    if (!gradeSemester || !subjectKey) return null;

    // Fetch all system root tags for the subject (which are typically Grades)
    // We filter by parentId: null to get only the top level (Grades)
    const rootTags = await client.knowledgeTag.findMany({
        where: {
            subject: subjectKey,
            isSystem: true,
            parentId: null
        },
        select: { id: true, name: true }
    });

    if (rootTags.length === 0) return null;

    const normalizedInput = gradeSemester.trim();

    // 1. Try Exact Match
    const exactMatch = rootTags.find(t => t.name === normalizedInput);
    if (exactMatch) return exactMatch.id;

    // 2. Try Mapped Match (Text Heuristics)
    // Convert input specifically to match the likely seed data format (e.g. "七年级上")
    // Input might be "初一，上期", "Grade 7, 1st Semester", etc.

    // Helper map for Chinese Grade names
    const gradeLevelMap: Record<string, string> = {
        "一年级": "一年级", "Grade 1": "一年级",
        "二年级": "二年级", "Grade 2": "二年级",
        "三年级": "三年级", "Grade 3": "三年级",
        "四年级": "四年级", "Grade 4": "四年级",
        "五年级": "五年级", "Grade 5": "五年级",
        "六年级": "六年级", "Grade 6": "六年级",
        "初一": "七年级", "Grade 7": "七年级", "七年级": "七年级",
        "初二": "八年级", "Grade 8": "八年级", "八年级": "八年级",
        "初三": "九年级", "Grade 9": "九年级", "九年级": "九年级",
        "高一": "高一", "Grade 10": "高一", "Senior 1": "高一",
        "高二": "高二", "Grade 11": "高二", "Senior 2": "高二",
        "高三": "高三", "Grade 12": "高三", "Senior 3": "高三",
    };

    let targetGradePrefix = "";
    for (const [key, value] of Object.entries(gradeLevelMap)) {
        if (normalizedInput.includes(key)) {
            targetGradePrefix = value;
            break; // Found the grade level
        }
    }

    if (!targetGradePrefix) return null; // Couldn't identify grade level

    // Special case: "高三" in seed data often doesn't have semesters (based on previous check)
    // But let's check what root tags are available.

    // Determine Semester
    let targetSemester = "";
    if (normalizedInput.includes("上") || normalizedInput.includes("1st") || normalizedInput.includes("First")) {
        targetSemester = "上";
    } else if (normalizedInput.includes("下") || normalizedInput.includes("2nd") || normalizedInput.includes("Second")) {
        targetSemester = "下";
    }

    // Construct candidates
    // Candidate 1: Grade + Semester (e.g. "七年级上")
    // Candidate 2: Grade (e.g. "一年级", or "高三")

    const candidates = [];
    if (targetSemester) {
        candidates.push(`${targetGradePrefix}${targetSemester}`); // e.g. "七年级上"
    }
    candidates.push(targetGradePrefix); // e.g. "一年级", "高三"

    for (const candidate of candidates) {
        const match = rootTags.find(t => t.name === candidate);
        if (match) return match.id;
    }



    return null;
}

/**
 * 解析或创建知识点标签：
 * 优先复用教材标准标签（isSystem=true，优先当前学科，再跨学科匹配），
 * 其次复用当前用户的同名自定义标签，仅当均不存在时才新建自定义标签。
 */
export async function resolveOrCreateKnowledgeTag(
    rawTagName: string,
    userId: string,
    subjectKey: string,
    gradeSemester: string | null | undefined,
    client: Prisma.TransactionClient = prisma
) {
    const tagName = rawTagName.trim();

    // 1. 优先精确匹配当前学科的教材标准标签
    const subjectSystemTag = await client.knowledgeTag.findFirst({
        where: {
            name: tagName,
            subject: subjectKey,
            isSystem: true,
        },
    });
    if (subjectSystemTag) return subjectSystemTag;

    // 2. 兜底匹配任意学科的教材标准标签（避免与教材标签重名却变成自定义标签）
    const anySystemTag = await client.knowledgeTag.findFirst({
        where: {
            name: tagName,
            isSystem: true,
        },
    });
    if (anySystemTag) return anySystemTag;

    // 3. 复用用户已有的同名自定义标签（优先当前学科）
    const existingCustomTag = await client.knowledgeTag.findFirst({
        where: {
            name: tagName,
            userId,
            isSystem: false,
        },
        orderBy: { createdAt: 'asc' },
    });
    if (existingCustomTag) return existingCustomTag;

    // 4. 仅当教材与个人标签库均不存在时，才创建新的自定义标签
    const parentId = await findParentTagIdForGrade(gradeSemester, subjectKey, client);
    return client.knowledgeTag.create({
        data: {
            name: tagName,
            subject: subjectKey,
            isSystem: false,
            userId,
            parentId,
        },
    });
}
