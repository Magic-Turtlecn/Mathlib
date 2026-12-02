import { describe, expect, it } from 'vitest';
import {
    tryParseQuestionPackage,
    tryParseQuestionPackages,
    normalizeGradeSemester,
    normalizePaperLevel,
} from '@/lib/question-package-parser';

describe('question-package-parser', () => {
    it('能够解析标准 JSON 格式题包', () => {
        const json = JSON.stringify({
            questionText: '已知 $x + y = 3$，求 $x^2 + y^2$ 的最小值。',
            answerText: '$\\frac{9}{2}$',
            analysis: '根据柯西不等式或配方法...',
            gradeSemester: '七年级下',
            paperLevel: 'b',
            difficultyStars: 4,
            knowledgePoints: ['完全平方公式', '二次函数最值'],
        });

        const result = tryParseQuestionPackage(json);
        expect(result).not.toBeNull();
        expect(result?.questionText).toBe('已知 $x + y = 3$，求 $x^2 + y^2$ 的最小值。');
        expect(result?.answerText).toBe('$\\frac{9}{2}$');
        expect(result?.gradeSemester).toBe('七年级下');
        expect(result?.paperLevel).toBe('b');
        expect(result?.difficultyStars).toBe(4);
        expect(result?.knowledgePoints).toEqual(['完全平方公式', '二次函数最值']);
    });

    it('能够从 Markdown 代码块中提取并容错别名', () => {
        const markdown = `
这是为你整理的题目结构化数据：
\`\`\`json
{
  "question": "求三角形面积",
  "answer": "6",
  "solution": "底乘高除以2",
  "grade": "初二上",
  "level": "B卷",
  "stars": "3",
  "tags": "三角形全等, 勾股定理"
}
\`\`\`
请直接复制。
`;

        const result = tryParseQuestionPackage(markdown);
        expect(result).not.toBeNull();
        expect(result?.questionText).toBe('求三角形面积');
        expect(result?.answerText).toBe('6');
        expect(result?.analysis).toBe('底乘高除以2');
        expect(result?.gradeSemester).toBe('八年级上');
        expect(result?.paperLevel).toBe('b');
        expect(result?.difficultyStars).toBe(3);
        expect(result?.knowledgePoints).toEqual(['三角形全等', '勾股定理']);
    });

    it('能够解析多题 JSON 数组（一图多题批量解析）', () => {
        const multiJson = JSON.stringify([
            {
                questionText: '计算 $2x^3 \\cdot x^2$',
                answerText: '$2x^5$',
                analysis: '同底数幂相乘...',
                gradeSemester: '七年级下',
                paperLevel: 'a',
                difficultyStars: 1,
                knowledgePoints: ['同底数幂的乘法'],
            },
            {
                questionText: '计算 $(-a)^6 \\div a^3$',
                answerText: '$a^3$',
                analysis: '负数的偶数次方为正...',
                gradeSemester: '七年级下',
                paperLevel: 'a',
                difficultyStars: 2,
                knowledgePoints: ['同底数幂的除法'],
            },
        ]);

        const list = tryParseQuestionPackages(multiJson);
        expect(list).not.toBeNull();
        expect(list?.length).toBe(2);
        expect(list?.[0].questionText).toBe('计算 $2x^3 \\cdot x^2$');
        expect(list?.[1].questionText).toBe('计算 $(-a)^6 \\div a^3$');

        // 单题解析保持兼容并返回首题
        const single = tryParseQuestionPackage(multiJson);
        expect(single?.questionText).toBe('计算 $2x^3 \\cdot x^2$');
    });

    it('能够从多个连续的 Markdown 代码块中提取多道题目', () => {
        const multiBlocks = `
这是第 1 题：
\`\`\`json
{
  "questionText": "第1题内容",
  "answerText": "A",
  "analysis": "解析1",
  "knowledgePoints": ["考点1"]
}
\`\`\`

这是第 2 题：
\`\`\`json
{
  "questionText": "第2题内容",
  "answerText": "B",
  "analysis": "解析2",
  "knowledgePoints": ["考点2"]
}
\`\`\`
`;

        const list = tryParseQuestionPackages(multiBlocks);
        expect(list).not.toBeNull();
        expect(list?.length).toBe(2);
        expect(list?.[0].questionText).toBe('第1题内容');
        expect(list?.[1].questionText).toBe('第2题内容');
    });

    it('能够容错用户截选复制漏掉开头 [ 的残缺数组格式', () => {
        const truncatedPasted = `  {
    "questionText": "第8题题干",
    "answerText": "D",
    "analysis": "第8题解析",
    "knowledgePoints": ["考点8"]
  },
  {
    "questionText": "第9题题干",
    "answerText": "B",
    "analysis": "第9题解析",
    "knowledgePoints": ["考点9"]
  }
]`;

        const list = tryParseQuestionPackages(truncatedPasted);
        expect(list).not.toBeNull();
        expect(list?.length).toBe(2);
        expect(list?.[0].questionText).toBe('第8题题干');
        expect(list?.[1].questionText).toBe('第9题题干');
    });

    it('对普通纯文本题干返回 null', () => {
        const plainText = '已知在三角形ABC中，AB=AC，求证角B=角C。';
        expect(tryParseQuestionPackage(plainText)).toBeNull();
        expect(tryParseQuestionPackages(plainText)).toBeNull();
    });

    it('能够解析包含几何配图与图形选项的题包', () => {
        const svgFigure = '<svg viewBox="0 0 100 100"><rect width="10" height="10"/></svg>';
        const svgOptionA = '<svg viewBox="0 0 50 50"><circle r="5"/></svg>';
        const json = JSON.stringify({
            questionText: '如图所示的几何体从上面看到的形状图是 ( )',
            questionType: 'choice',
            answerText: 'A',
            analysis: '根据俯视图规则分析...',
            hasFigure: true,
            figureSvg: svgFigure,
            options: [
                { label: 'A', text: null, figureSvg: svgOptionA },
                { label: 'B', text: '纯文字', figureSvg: null },
            ],
            knowledgePoints: ['三视图'],
        });

        const result = tryParseQuestionPackage(json);
        expect(result).not.toBeNull();
        expect(result?.questionType).toBe('choice');
        expect(result?.hasFigure).toBe(true);
        expect(result?.figureSvg).toContain('<rect');
        expect(result?.options).toHaveLength(2);
        expect(result?.options?.[0].label).toBe('A');
        expect(result?.options?.[0].text).toBeNull();
        expect(result?.options?.[0].figureSvg).toContain('<circle');
        expect(result?.options?.[1]).toEqual({ label: 'B', text: '纯文字', figureSvg: null });
    });

    it('能够解析结构化 2D 图描述 figureSpec 并自动序列化为标准 SVG', () => {
        const json = JSON.stringify({
            questionText: '如图，在三角形 ABC 中，AD 垂直于 BC。',
            answerText: '4',
            analysis: '由勾股定理得 AD = 4。',
            hasFigure: true,
            figureSpec: {
                width: 320,
                height: 240,
                points: [
                    { id: 'A', x: 120, y: 40 },
                    { id: 'B', x: 60, y: 190 },
                    { id: 'C', x: 250, y: 190 },
                    { id: 'D', x: 120, y: 190, showDot: true },
                ],
                segments: [
                    { from: 'A', to: 'B', style: 'solid' },
                    { from: 'B', to: 'C', style: 'solid' },
                    { from: 'A', to: 'C', style: 'solid' },
                    { from: 'A', to: 'D', style: 'dashed' },
                ],
                circles: [],
                arcs: [],
                labels: [{ text: '30°', x: 210, y: 180 }],
            },
            knowledgePoints: ['勾股定理的内容及公式'],
        });

        const result = tryParseQuestionPackage(json);
        expect(result).not.toBeNull();
        expect(result?.hasFigure).toBe(true);
        expect(result?.figureSpec?.points).toHaveLength(4);
        expect(result?.figureSvg).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">');
        expect(result?.figureSvg).toContain('stroke-dasharray="5,4"');
        expect(result?.figureSvg).toContain('30°');
    });

    it('normalizeGradeSemester 正常标准化各种格式', () => {
        expect(normalizeGradeSemester('初一上')).toBe('七年级上');
        expect(normalizeGradeSemester('初二下')).toBe('八年级下');
        expect(normalizeGradeSemester('初三上')).toBe('九年级上');
        expect(normalizeGradeSemester('七年级下')).toBe('七年级下');
    });

    it('normalizePaperLevel 正常标准化', () => {
        expect(normalizePaperLevel('A')).toBe('a');
        expect(normalizePaperLevel('a卷')).toBe('a');
        expect(normalizePaperLevel('中考B卷')).toBe('b');
        expect(normalizePaperLevel('其他拓展')).toBe('other');
    });
});
