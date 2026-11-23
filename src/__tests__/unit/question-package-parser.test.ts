import { describe, expect, it } from 'vitest';
import {
    tryParseQuestionPackage,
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

    it('对普通纯文本题干返回 null', () => {
        const plainText = '已知在三角形ABC中，AB=AC，求证角B=角C。';
        expect(tryParseQuestionPackage(plainText)).toBeNull();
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
