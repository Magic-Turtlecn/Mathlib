/**
 * 北师大版初中数学知识树单元测试
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { knowledgeTag: { findMany: mocks.findMany } } }));

import { MATH_CURRICULUM, MATH_GRADE_ORDER } from '@/lib/tag-data/math';
import { calculateGradeNumber } from '@/lib/knowledge-tags';
import { getMathTagsFromDB } from '@/lib/ai/tag-service';

const JUNIOR_GRADES = ['七年级上', '七年级下', '八年级上', '八年级下', '九年级上', '九年级下'];

describe('北师大版初中数学知识树体系', () => {
    it('只包含七至九年级六个学期', () => {
        expect(Object.keys(MATH_CURRICULUM)).toEqual(JUNIOR_GRADES);
        expect(Object.keys(MATH_GRADE_ORDER)).toEqual(JUNIOR_GRADES);
    });

    it('七年级上册包含北师大版六个标准章节', () => {
        const chapters = MATH_CURRICULUM['七年级上'].map(c => c.chapter);
        expect(chapters).toContain('第一章 丰富的图形世界');
        expect(chapters).toContain('第二章 有理数及其运算');
        expect(chapters).toContain('第三章 整式及其加减');
        expect(chapters).toContain('第四章 基本平面图形');
        expect(chapters).toContain('第五章 一元一次方程');
        expect(chapters).toContain('第六章 数据的收集与整理');
    });

    it('八年级下册包含三角形的证明、因式分解与平行四边形等章节', () => {
        const chapters = MATH_CURRICULUM['八年级下'].map(c => c.chapter);
        expect(chapters).toContain('第一章 三角形的证明');
        expect(chapters).toContain('第二章 一元一次不等式与一元一次不等式组');
        expect(chapters).toContain('第四章 因式分解');
        expect(chapters).toContain('第六章 平行四边形');
    });

    it('所有章节和小节均包含非空知识点标签', () => {
        for (const grade of JUNIOR_GRADES) {
            for (const chapter of MATH_CURRICULUM[grade]) {
                expect(chapter.sections.length).toBeGreaterThan(0);
                for (const section of chapter.sections) {
                    expect(section.tags.length).toBeGreaterThan(0);
                    expect(section.tags.every(t => t.trim().length > 0)).toBe(true);
                }
            }
        }
    });
});

describe('calculateGradeNumber 初中年级计算', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-18'));
    });

    it('按入学年份计算初中 7-9 年级', () => {
        expect(calculateGradeNumber('junior_high', 2026)).toBe(7);
        expect(calculateGradeNumber('junior_high', 2025)).toBe(8);
        expect(calculateGradeNumber('junior_high', 2024)).toBe(9);
        vi.useRealTimers();
    });
});

describe('getMathTagsFromDB 按年级选取', () => {
    beforeEach(() => {
        mocks.findMany.mockReset();
        mocks.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    });

    const queriedGrades = () => mocks.findMany.mock.calls[0][0].where.name.in as string[];

    it('初中按年级累进', async () => {
        await getMathTagsFromDB(8);
        expect(queriedGrades()).toEqual(['七年级上', '七年级下', '八年级上', '八年级下']);
    });

    it('无年级信息时返回七至九年级全部学期标签', async () => {
        await getMathTagsFromDB(null);
        expect(queriedGrades()).toEqual(JUNIOR_GRADES);
    });

    it('返回所选年级下的叶子知识点', async () => {
        mocks.findMany.mockReset();
        mocks.findMany
            .mockResolvedValueOnce([{ id: 'g7' }])
            .mockResolvedValueOnce([
                { id: 'g7', name: '七年级上', parentId: null },
                { id: 'c1', name: '第二章 有理数及其运算', parentId: 'g7' },
                { id: 's1', name: '2.1 有理数', parentId: 'c1' },
                { id: 't1', name: '有理数的意义', parentId: 's1' },
            ]);

        expect(await getMathTagsFromDB(7)).toEqual(['有理数的意义']);
    });
});
