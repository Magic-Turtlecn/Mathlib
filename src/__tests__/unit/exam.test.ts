/**
 * 错题试卷逻辑与打印导出单元测试
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({
    prisma: {
        errorItem: {
            findMany: vi.fn(),
        },
    },
}));
vi.mock('@/lib/ai', () => ({ getAIService: vi.fn() }));

import { buildSourceWhere, inferQuestionType, normalizeQuestionType, pickLeastPracticed, sampleItems, selectSourceItemsByBlueprint, summarizePaperStatus } from '@/lib/exam';
import { prisma } from '@/lib/prisma';
import { buildExamHtmlDocument, examFileName, KATEX_CSS_URL } from '@/lib/exam-print';
import { regionFromPoints } from '@/lib/image-crop';

describe('buildSourceWhere', () => {
    const MASTERED = { practiceRecords: { some: { result: { not: null } } }, masteryProbability: { gte: 0.5 } };

    it('未掌握范围选待复习和复习中的题', () => {
        const where = buildSourceWhere('u1', { subjectIds: ['s1'], scope: 'unmastered', count: 5 });
        expect(where).toMatchObject({ userId: 'u1', subjectId: { in: ['s1'] }, NOT: MASTERED, shortId: { not: null } });
    });

    it('已掌握范围选已掌握的题，并可按知识点过滤', () => {
        const where = buildSourceWhere('u1', { subjectIds: ['s1', 's2'], scope: 'mastered', count: 5, tagNames: ['函数'] });
        expect(where.AND).toEqual([MASTERED]);
        expect(where.tags).toEqual({ some: { name: { in: ['函数'] } } });
    });

    it('全部范围不限制掌握状态', () => {
        const where = buildSourceWhere('u1', { subjectIds: ['s1'], scope: 'all', count: 5 });
        expect(where).not.toHaveProperty('NOT');
        expect(where).not.toHaveProperty('AND');
        expect(where).not.toHaveProperty('tags');
    });
});

describe('sampleItems', () => {
    it('不足题量时返回全部且不重复', () => {
        const result = sampleItems([1, 2, 3], 10);
        expect([...result].sort()).toEqual([1, 2, 3]);
    });

    it('按题量截取', () => {
        expect(sampleItems([1, 2, 3, 4, 5], 2)).toHaveLength(2);
    });
});

describe('pickLeastPracticed', () => {
    const items = [
        { id: 'a', practiceCount: 3 },
        { id: 'b', practiceCount: 0 },
        { id: 'c', practiceCount: 1 },
        { id: 'd', practiceCount: 0 },
    ];

    it('按练习次数从少到多选取', () => {
        const picked = pickLeastPracticed(items, 3);
        expect(picked.slice(0, 2).map((item) => item.id).sort()).toEqual(['b', 'd']);
        expect(picked[2].id).toBe('c');
    });

    it('练习次数相同的题目之间随机', () => {
        const first = new Set(Array.from({ length: 50 }, () => pickLeastPracticed(items, 1)[0].id));
        expect(first).toEqual(new Set(['b', 'd']));
    });

    it('不足题量时返回全部', () => {
        expect(pickLeastPracticed(items, 10)).toHaveLength(4);
    });
});

describe('summarizePaperStatus', () => {
    it('存在待生成题目时为生成中', () => {
        expect(summarizePaperStatus(['ready', 'pending'])).toBe('generating');
    });

    it('全部成功、部分失败、全部失败', () => {
        expect(summarizePaperStatus(['ready', 'ready'])).toBe('ready');
        expect(summarizePaperStatus(['ready', 'failed'])).toBe('partial');
        expect(summarizePaperStatus(['failed', 'failed'])).toBe('failed');
    });
});

describe('exam-print', () => {
    it('导出文档包含 KaTeX 样式并转义标题', () => {
        const html = buildExamHtmlDocument('<数学> & 物理', '<div class="exam-sheet">内容</div>');
        expect(html.startsWith('<!doctype html>')).toBe(true);
        expect(html).toContain(KATEX_CSS_URL);
        expect(html).toContain('<title>&lt;数学&gt; &amp; 物理</title>');
        expect(html).toContain('<div class="exam-sheet">内容</div>');
    });

    it('KaTeX 样式版本与安装的 katex 一致，避免类名前缀不匹配', async () => {
        const { version } = (await import('katex')).default;
        expect(KATEX_CSS_URL).toContain(`katex@${version}/`);
    });

    it('文件名去掉非法字符', () => {
        expect(examFileName('数学 2026/10/18 测试')).toBe('数学_2026_10_18_测试.html');
        expect(examFileName('')).toBe('exam.html');
    });
});

describe('inferQuestionType & normalizeQuestionType', () => {
    it('正确推断选择题（含 LaTeX 选项、全角半角及答案前缀）', () => {
        expect(inferQuestionType('下列说法正确的是：\nA. 1>2\nB. 2>1\nC. 3=4\nD. 0=1', 'B')).toBe('choice');
        expect(inferQuestionType('计算结果为（ ）', 'A')).toBe('choice');
        expect(inferQuestionType('计算 $2x^3 \\cdot x^2$ 的结果是（　　）\n\nA. $2x^5$\nB. $2x$\nC. $2x^6$\nD. $x^5$', 'A')).toBe('choice');
        expect(inferQuestionType('题目...\n（A）1 (B) 2 (C) 3 (D) 4', '故选：A')).toBe('choice');
        expect(inferQuestionType('题目...\nA．$x=1$\nB．$x=2$', '【答案】B')).toBe('choice');
    });

    it('正确推断填空题', () => {
        expect(inferQuestionType('已知 x+1=3，则 x = ____。', '2')).toBe('fill_in');
        expect(inferQuestionType('已知 f(1)=2，求常数 a 的值为（   ）', '3')).toBe('fill_in');
    });

    it('长篇解答证明与几何大题归为解答题', () => {
        expect(inferQuestionType('求证：三角形内角和为 180 度。', '证明如下：\n延长BC到D...')).toBe('solution');
        expect(inferQuestionType('如图，在三角形中，求角DAE的度数。', '$24^\\circ$', '【思路导引与模型分析】\n【详细解答过程】')).toBe('solution');
    });

    it('normalizeQuestionType 自动纠偏旧默认值为 solution 的选择题', () => {
        const choiceQ = '计算 $2x^3 \\cdot x^2$ 的结果是（　　）\n\nA. $2x^5$\nB. $2x$\nC. $2x^6$\nD. $x^5$';
        // 数据库旧值为 solution，但实际是选择题
        expect(normalizeQuestionType('solution', choiceQ, 'A')).toBe('choice');
        // 正常解答题保持 solution
        expect(normalizeQuestionType('solution', '求证三角形相似', '证明略')).toBe('solution');
        // 已有规范值保持原样
        expect(normalizeQuestionType('fill_in', 'x = ___', '2')).toBe('fill_in');
    });
});

describe('regionFromPoints', () => {
    it('任意方向拖动都得到正向矩形并限制在图片内', () => {
        expect(regionFromPoints(0.8, 0.9, 0.2, 0.1)).toEqual({ x: 0.2, y: 0.1, width: expect.closeTo(0.6), height: expect.closeTo(0.8) });
        expect(regionFromPoints(-0.5, 0.5, 1.5, 0.6)).toMatchObject({ x: 0, width: 1 });
    });
});

describe('selectSourceItemsByBlueprint', () => {
    const mockItems = [
        {
            id: 'c1',
            shortId: '1001',
            questionType: 'choice',
            questionText: '选择题1\nA. 1 B. 2',
            answerText: 'A',
            analysis: '解析1',
            figureSvg: null,
            tags: [{ name: '勾股定理' }],
            knowledgePoints: '["勾股定理"]',
            _count: { practiceRecords: 0 },
        },
        {
            id: 'c2',
            shortId: '1002',
            questionType: 'choice',
            questionText: '选择题2\nA. 3 B. 4',
            answerText: 'B',
            analysis: '解析2',
            figureSvg: null,
            tags: [{ name: '二次函数' }],
            knowledgePoints: '["二次函数"]',
            _count: { practiceRecords: 2 },
        },
        {
            id: 'f1',
            shortId: '2001',
            questionType: 'fill_in',
            questionText: '填空题1 ____',
            answerText: '5',
            analysis: '解析3',
            figureSvg: null,
            tags: [{ name: '勾股定理' }],
            knowledgePoints: '["勾股定理"]',
            _count: { practiceRecords: 1 },
        },
        {
            id: 's1',
            shortId: '3001',
            questionType: null, // 测试未显式设置时自动推断为解答题
            questionText: '解答题1 解方程：\n求 x 的值并写出完整解答过程。',
            answerText: '解：\n移项得 2x = 4\nx = 2',
            analysis: '解析4',
            figureSvg: null,
            tags: [{ name: '方程' }],
            knowledgePoints: '["方程"]',
            _count: { practiceRecords: 0 },
        },
    ];

    it('按题型与知识点配额准确抽取', async () => {
        vi.mocked(prisma.errorItem.findMany).mockResolvedValueOnce(mockItems as unknown as Awaited<ReturnType<typeof prisma.errorItem.findMany>>);

        const result = await selectSourceItemsByBlueprint('u1', {
            subjectIds: ['sub1'],
            scope: 'all',
            sections: [
                {
                    type: 'choice',
                    totalCount: 2,
                    tagQuotas: [{ tagName: '勾股定理', count: 1 }],
                },
                {
                    type: 'fill_in',
                    totalCount: 1,
                    tagQuotas: [],
                },
                {
                    type: 'solution',
                    totalCount: 1,
                    tagQuotas: [{ tagName: '方程', count: 1 }],
                },
            ],
        });

        expect(result).toHaveLength(4);
        expect(result.map(r => r.id)).toEqual(['c1', 'c2', 'f1', 's1']);
        expect(result[0].questionType).toBe('choice');
        expect(result[2].questionType).toBe('fill_in');
        expect(result[3].questionType).toBe('solution');
    });

    it('知识点题目不足时抛出精准异常', async () => {
        vi.mocked(prisma.errorItem.findMany).mockResolvedValueOnce(mockItems as unknown as Awaited<ReturnType<typeof prisma.errorItem.findMany>>);

        await expect(selectSourceItemsByBlueprint('u1', {
            subjectIds: ['sub1'],
            scope: 'all',
            sections: [
                {
                    type: 'choice',
                    totalCount: 2,
                    tagQuotas: [{ tagName: '勾股定理', count: 2 }],
                },
            ],
        })).rejects.toThrow('INSUFFICIENT_TAG_QUESTIONS:选择题:勾股定理:1:2');
    });

    it('题型总数不足时抛出精准异常', async () => {
        vi.mocked(prisma.errorItem.findMany).mockResolvedValueOnce(mockItems as unknown as Awaited<ReturnType<typeof prisma.errorItem.findMany>>);

        await expect(selectSourceItemsByBlueprint('u1', {
            subjectIds: ['sub1'],
            scope: 'all',
            sections: [
                {
                    type: 'fill_in',
                    totalCount: 3,
                    tagQuotas: [],
                },
            ],
        })).rejects.toThrow('INSUFFICIENT_TYPE_QUESTIONS:填空题:1:3');
    });
});
