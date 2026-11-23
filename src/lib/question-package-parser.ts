/**
 * 通用题目数据包解析工具 (Question Package Parser)
 * 允许用户将任何外部 AI Agent 输出的结构化数据直接粘贴导入，无需配置 API。
 */

export interface ParsedQuestionPackage {
    questionText: string;
    answerText: string;
    analysis: string;
    gradeSemester?: string;
    paperLevel?: "a" | "b" | "other";
    difficultyStars?: number;
    knowledgePoints: string[];
    subject?: string;
}

/**
 * 标准化年级学期名称，映射到系统识别的格式（如 "七年级上"）
 */
export function normalizeGradeSemester(val: unknown): string | undefined {
    if (typeof val !== "string") return undefined;
    const str = val.trim();
    if (!str) return undefined;

    // 常见初中别名转换
    if (str.includes("七年级上") || str.includes("初一上") || str === "junior_high_1_1") return "七年级上";
    if (str.includes("七年级下") || str.includes("初一下") || str === "junior_high_1_2") return "七年级下";
    if (str.includes("八年级上") || str.includes("初二上") || str === "junior_high_2_1") return "八年级上";
    if (str.includes("八年级下") || str.includes("初二下") || str === "junior_high_2_2") return "八年级下";
    if (str.includes("九年级上") || str.includes("初三上") || str === "junior_high_3_1") return "九年级上";
    if (str.includes("九年级下") || str.includes("初三下") || str === "junior_high_3_2") return "九年级下";

    if (str.includes("初一") || str.includes("七年级")) return "七年级上";
    if (str.includes("初二") || str.includes("八年级")) return "八年级上";
    if (str.includes("初三") || str.includes("九年级")) return "九年级上";

    return str;
}

/**
 * 标准化 A/B 卷级别
 */
export function normalizePaperLevel(val: unknown): "a" | "b" | "other" | undefined {
    if (typeof val !== "string") return undefined;
    const lower = val.toLowerCase().trim();
    if (lower === "a" || lower.includes("a卷") || lower.includes("基础")) return "a";
    if (lower === "b" || lower.includes("b卷") || lower.includes("拔高") || lower.includes("提高")) return "b";
    if (lower === "other" || lower.includes("其他") || lower.includes("竞赛")) return "other";
    return undefined;
}

/**
 * 提取可能是 JSON 对象的字符串
 */
function extractJsonString(text: string): string | null {
    const trimmed = text.trim();

    // 1. 尝试直接是 JSON
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        return trimmed;
    }

    // 2. 尝试从 markdown 代码块提取 ```json ... ``` 或 ``` ... ```
    const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (codeBlockMatch && codeBlockMatch[1]) {
        const inside = codeBlockMatch[1].trim();
        if (inside.startsWith("{") && inside.endsWith("}")) {
            return inside;
        }
    }

    // 3. 尝试寻找最外层的 { 和 }
    const firstBrace = text.indexOf("{");
    const lastBrace = text.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        return text.slice(firstBrace, lastBrace + 1);
    }

    return null;
}

/**
 * 尝试将输入文本解析为结构化题包。如果无法识别或不符合题包特征则返回 null
 */
export function tryParseQuestionPackage(rawText: string): ParsedQuestionPackage | null {
    if (!rawText || typeof rawText !== "string") return null;

    const jsonStr = extractJsonString(rawText);
    if (!jsonStr) return null;

    try {
        const obj = JSON.parse(jsonStr);
        if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;

        // 提取题目文字：支持多种别名
        const questionText = (
            obj.questionText ||
            obj.question ||
            obj.stem ||
            obj.title ||
            ""
        ).toString().trim();

        // 至少要有题干
        if (!questionText) return null;

        // 提取答案与解析
        const answerText = (
            obj.answerText ||
            obj.answer ||
            obj.result ||
            ""
        ).toString().trim();

        const analysis = (
            obj.analysis ||
            obj.solution ||
            obj.explanation ||
            ""
        ).toString().trim();

        // 如果既没有答案也没有解析，且没有标签、年级等，大概率只是个普通 JSON 对象
        const hasExtraFields = (
            obj.knowledgePoints ||
            obj.tags ||
            obj.gradeSemester ||
            obj.grade ||
            obj.difficultyStars ||
            obj.difficulty
        );

        if (!answerText && !analysis && !hasExtraFields) {
            return null;
        }

        // 知识点标签提取
        let knowledgePoints: string[] = [];
        const rawTags = obj.knowledgePoints || obj.tags;
        if (Array.isArray(rawTags)) {
            knowledgePoints = rawTags.map(t => String(t).trim()).filter(Boolean);
        } else if (typeof rawTags === "string" && rawTags.trim()) {
            knowledgePoints = rawTags.split(/[,，、\n]/).map(t => t.trim()).filter(Boolean);
        }

        // 难度星级
        let difficultyStars: number | undefined;
        const rawStars = obj.difficultyStars ?? obj.stars ?? obj.difficulty;
        if (typeof rawStars === "number" && rawStars >= 1 && rawStars <= 5) {
            difficultyStars = Math.round(rawStars);
        } else if (typeof rawStars === "string") {
            const parsed = parseInt(rawStars, 10);
            if (!isNaN(parsed) && parsed >= 1 && parsed <= 5) difficultyStars = parsed;
        }

        return {
            questionText,
            answerText,
            analysis,
            gradeSemester: normalizeGradeSemester(obj.gradeSemester || obj.grade),
            paperLevel: normalizePaperLevel(obj.paperLevel || obj.level),
            difficultyStars,
            knowledgePoints,
            subject: typeof obj.subject === "string" ? obj.subject.trim() : "数学",
        };
    } catch {
        return null;
    }
}
