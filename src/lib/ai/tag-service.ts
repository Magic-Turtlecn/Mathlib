/**
 * 从数据库获取 AI 分析所需的标签
 * 替代原有的 getMathTagsByGrade 函数
 */

import { prisma } from '@/lib/prisma';
import { createLogger } from '@/lib/logger';
import type { CandidateTags, GradeLevel } from './types';
import { isGradeInStage, SUBJECT_DISPLAY_NAMES, type NotebookScope, type NotebookStage, type NotebookSubject } from '@/lib/notebook-scope';

const logger = createLogger('ai:tag-service');

/**
 * 从数据库获取指定年级的数学标签
 * @param grade - 年级 (1-6:小学, 7-9:初中, 10-12:高中) 或 null
 * @returns 标签名称数组
 */
export async function getMathTagsFromDB(grade: GradeLevel | null): Promise<string[]> {
    const gradeToSemesterMap: Record<number, string[]> = {
        7: ['七年级上', '七年级下'],
        8: ['八年级上', '八年级下'],
        9: ['九年级上', '九年级下'],
    };

    // 确定要查询的年级学期（仅限北师大版初中七至九年级）
    const semesterNames: string[] = [];

    if (!grade || grade < 7 || grade > 9) {
        // 无年级信息或非初中年级，返回七至九年级全部学期
        for (let g = 7; g <= 9; g++) {
            semesterNames.push(...gradeToSemesterMap[g]);
        }
    } else {
        // 初中累进式：七年级到当前年级
        for (let g = 7; g <= grade; g++) {
            semesterNames.push(...(gradeToSemesterMap[g] || []));
        }
    }

    try {
        // 获取所有顶层节点（年级学期）
        const topLevelTags = await prisma.knowledgeTag.findMany({
            where: {
                subject: 'math',
                parentId: null,
                name: { in: semesterNames },
            },
            select: { id: true },
        });

        const topLevelIds = topLevelTags.map(t => t.id);

        // 递归获取所有叶子节点标签
        const allTags = await prisma.knowledgeTag.findMany({
            where: {
                subject: 'math',
                isSystem: true,
            },
            select: {
                id: true,
                name: true,
                parentId: true,
            },
        });

        // 构建父子关系映射
        const childMap = new Map<string, string[]>();
        allTags.forEach(tag => {
            if (tag.parentId) {
                const children = childMap.get(tag.parentId) || [];
                children.push(tag.id);
                childMap.set(tag.parentId, children);
            }
        });

        // 递归收集所有后代ID
        const collectDescendants = (nodeId: string): string[] => {
            const children = childMap.get(nodeId) || [];
            if (children.length === 0) return [nodeId]; // 叶子节点
            return children.flatMap(cid => collectDescendants(cid));
        };

        // 收集所有目标年级的叶子节点
        const leafIds = new Set<string>();
        topLevelIds.forEach(id => {
            collectDescendants(id).forEach(leafId => leafIds.add(leafId));
        });

        // 获取叶子节点名称
        const tagNameMap = new Map(allTags.map(t => [t.id, t.name]));
        const result = Array.from(leafIds)
            .map(id => tagNameMap.get(id))
            .filter((name): name is string => !!name);

        return result;
    } catch (error) {
        logger.error({ error }, 'getMathTagsFromDB error');
        return [];
    }
}

/**
 * 从数据库获取指定学科的标签
 * @param subject - 学科 (math, physics, chemistry, english, etc.)
 * @returns 标签名称数组
 */
export async function getTagsFromDB(subject: string): Promise<string[]> {
    try {
        const tags = await prisma.knowledgeTag.findMany({
            where: {
                subject,
                isSystem: true,
                // 只获取叶子节点
                children: { none: {} },
            },
            select: { name: true },
            orderBy: { order: 'asc' },
        });

        return tags.map(t => t.name);
    } catch (error) {
        logger.error({ error }, 'getTagsFromDB error');
        return [];
    }
}

/**
 * 获取某学科、某学段下的全部知识点（该学段所有年级节点下的叶子标签，按名称去重，保持标签库顺序）
 */
export async function getScopeTagsFromDB(subject: NotebookSubject, stage: NotebookStage): Promise<string[]> {
    try {
        const tags = await prisma.knowledgeTag.findMany({
            where: { subject, isSystem: true },
            select: { id: true, name: true, parentId: true },
            orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        });

        const children = new Map<string, typeof tags>();
        for (const tag of tags) {
            if (tag.parentId) {
                const list = children.get(tag.parentId) || [];
                list.push(tag);
                children.set(tag.parentId, list);
            }
        }

        const names = new Set<string>();
        const collect = (tag: (typeof tags)[number]) => {
            const kids = children.get(tag.id);
            if (!kids?.length) {
                names.add(tag.name);
                return;
            }
            kids.forEach(collect);
        };
        tags.filter((tag) => !tag.parentId && isGradeInStage(tag.name, stage)).forEach(collect);
        return Array.from(names);
    } catch (error) {
        logger.error({ error, subject, stage }, 'getScopeTagsFromDB error');
        return [];
    }
}

/** 错题本学段 + 学科对应的候选知识点（直接交给 AI，不再按年级计算范围） */
export async function getNotebookCandidateTags(scope: NotebookScope): Promise<CandidateTags | undefined> {
    if (!scope.subject) return undefined;
    return {
        subjectName: SUBJECT_DISPLAY_NAMES[scope.subject],
        tags: await getScopeTagsFromDB(scope.subject, scope.stage),
    };
}

/**
 * 未指定错题本时的旧逻辑：数学按学生年级取标签，其他学科取全部；未知学科时各科都取，让 AI 判断
 */
export async function prefetchSubjectTags(subject: string | null | undefined, grade: GradeLevel | null | undefined) {
    return {
        prefetchedMathTags: (subject === '数学' || !subject) ? await getMathTagsFromDB(grade || null) : [],
        prefetchedPhysicsTags: (subject === '物理' || !subject) ? await getTagsFromDB('physics') : [],
        prefetchedChemistryTags: (subject === '化学' || !subject) ? await getTagsFromDB('chemistry') : [],
        prefetchedBiologyTags: (subject === '生物' || !subject) ? await getTagsFromDB('biology') : [],
        prefetchedEnglishTags: (subject === '英语' || !subject) ? await getTagsFromDB('english') : [],
    };
}
