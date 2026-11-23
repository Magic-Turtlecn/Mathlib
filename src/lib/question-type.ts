/**
 * 题型推断与规范化工具
 * 支持初高中数学等学科的选择题（单选/多选）、填空题与解答题启发式识别
 */

export type QuestionType = 'choice' | 'fill_in' | 'solution';

/**
 * 启发式推断题型
 * @param questionText 题干文本（可包含 LaTeX 格式）
 * @param answerText 答案文本
 * @param analysis 解析文本（可选）
 */
export function inferQuestionType(
    questionText?: string | null,
    answerText?: string | null,
    analysis?: string | null
): QuestionType {
    const qText = questionText || '';
    const aText = (answerText || '').trim();
    const analText = analysis || '';

    // 1. 答案明确包含选择题选项
    const cleanAnswer = aText
        .replace(/^(?:【?(?:参考)?答案】?|解|答|故选|选择|选项)[:：\s]*/i, '')
        .replace(/[\$（\(\)）\s。项]/g, '')
        .trim();
    const answerIsChoice = /^[A-DＡ-Ｄ]{1,4}$/.test(cleanAnswer);

    // 2. 题干包含 A/B/C/D 选项特征（支持 Markdown、LaTeX、全角半角标点、括号等多种排版）
    // 例如：A. $2x^5$ 或 A． 或 (A) 或 （A） 或 [A] 或 【A】 或 $A.$
    const optionMatches = qText.match(/(?:^|[\n\s,，;；])(?:\$?([A-DＡ-Ｄ])[\$]?[.．、:：)）]|[\(（\[【]([A-DＡ-Ｄ])[\)）\]】])/gu) || [];
    const hasMultipleOptions = optionMatches.length >= 2;
    const hasSingleOptionWithAnswer = optionMatches.length >= 1 && (answerIsChoice || /[B-D]/.test(qText));

    // 3. 题干关键词特征
    const hasChoiceKeywords = /(?:下列.*?(?:正确|错误|的是|一项)|(?:单选题|多选题|选择题))/u.test(qText) && /[A-D]/.test(qText);

    if (answerIsChoice || hasMultipleOptions || hasSingleOptionWithAnswer || hasChoiceKeywords) {
        return 'choice';
    }

    // 4. 显式解答题/证明题特征（优先于短答案判断）
    const isExplicitSolution =
        /(?:解答题|证明题|计算题|应用题|综合题|简答题)/.test(qText) ||
        /(?:求证|证明|写出解答过程|解下列各题)/.test(qText) ||
        qText.includes('写出解答过程') ||
        analText.includes('【详细解答过程】') ||
        analText.includes('【思路导引与模型分析】') ||
        /^(?:证明|解)：/m.test(aText);

    // 5. 填空题特征：包含下划线、空格括号，或题干包含“填空”
    const hasBlank = /_{2,}|（\s*[　\s]*\s*）|\(\s*[　\s]*\s*\)|[（\(]\s*填[空空]\s*[）\)]/.test(qText);
    const shortAnswer = cleanAnswer.length > 0 && cleanAnswer.length <= 40 && !aText.includes('\n');

    if (hasBlank) {
        return 'fill_in';
    }

    if (isExplicitSolution) {
        return 'solution';
    }

    if (shortAnswer && !qText.includes('证明') && !qText.includes('简答') && !qText.includes('求证')) {
        // 如果题目以 "求 ... 的度数/值/坐标" 结尾且没有括号/填空线，但答案仅为一个数值（如 $24^\circ$），在缺少填空标志时根据是否有大题特征归类
        if (/求.*?的(?:值|度数|取值范围|坐标|长)/.test(qText) && !hasBlank) {
            // 没有填空符号的"求..."通常为大题解答题
            return 'solution';
        }
        return 'fill_in';
    }

    // 默认为解答题
    return 'solution';
}

/**
 * 规范化题型
 * 修正历史由于默认值 default("solution") 导致选择题被误判为解答题的情况
 */
export function normalizeQuestionType(
    storedType?: string | null,
    questionText?: string | null,
    answerText?: string | null,
    analysis?: string | null
): QuestionType {
    const inferred = inferQuestionType(questionText, answerText, analysis);

    // 如果数据库存的是 choice 或 fill_in，且合理，保留
    if (storedType === 'choice' || storedType === 'fill_in') {
        return storedType;
    }

    // 如果推断为 choice（有明确选项或选项答案），纠偏
    if (inferred === 'choice') {
        return 'choice';
    }

    if (storedType === 'solution') {
        return 'solution';
    }

    return inferred;
}
