/**
 * 通用题目数据包解析工具 (Question Package Parser)
 * 允许用户将任何外部 AI Agent 输出的结构化数据直接粘贴导入，无需配置 API。
 * 支持单道题对象以及多道题数组（批量识别与一键录入）。
 */

import { sanitizeFigureSvg } from './figure-svg';
import { parseFigureSpec, serializeFigureSpecToSvg } from './figure-spec';
import type { FigureSpec } from './figure-spec';
import { sanitizeOptions, parseQuestionType } from './question-schema';
import type { QuestionOption } from './question-schema';

export interface ParsedQuestionPackage {
    questionText: string;
    answerText: string;
    analysis: string;
    questionType?: "choice" | "fill_in" | "solution";
    gradeSemester?: string;
    paperLevel?: "a" | "b" | "other";
    difficultyStars?: number;
    knowledgePoints: string[];
    subject?: string;
    hasFigure?: boolean;
    figureSpec?: FigureSpec | null;
    figureSvg?: string | null;
    figureGgb?: string | null;
    geogebraCommands?: string | null;
    options?: QuestionOption[] | null;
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
 * 校验并转换单个原始对象为 ParsedQuestionPackage
 */
export function parseSinglePackage(obj: unknown): ParsedQuestionPackage | null {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const raw = obj as Record<string, unknown>;

    // 提取题目文字：支持多种别名
    const questionText = (
        raw.questionText ||
        raw.question ||
        raw.stem ||
        raw.title ||
        ""
    ).toString().trim();

    // 至少要有题干
    if (!questionText) return null;

    // 提取答案与解析
    const answerText = (
        raw.answerText ||
        raw.answer ||
        raw.result ||
        ""
    ).toString().trim();

    const analysis = (
        raw.analysis ||
        raw.solution ||
        raw.explanation ||
        ""
    ).toString().trim();

    // 额外字段校验：确保不是任意无意义的 JSON
    const hasExtraFields = (
        raw.knowledgePoints ||
        raw.tags ||
        raw.gradeSemester ||
        raw.grade ||
        raw.difficultyStars ||
        raw.stars ||
        raw.difficulty ||
        raw.paperLevel ||
        raw.level ||
        raw.figureSpec ||
        raw.figureGraph ||
        raw.figureData ||
        raw.diagram ||
        raw.figureSvg ||
        raw.geogebraCommands ||
        raw.options
    );

    if (!answerText && !analysis && !hasExtraFields) {
        return null;
    }

    // 结构化 2D 图结构（优先）与兼容 SVG 配图
    const rawFigureSpec =
        raw.figureSpec ??
        raw.figureGraph ??
        raw.figureData ??
        raw.diagram ??
        (raw.figure && typeof raw.figure === "object" ? raw.figure : null);
    const figureSpec = parseFigureSpec(rawFigureSpec);

    const rawFigureSvg = raw.figureSvg ?? raw.svg ?? (typeof raw.figure === "string" ? raw.figure : null);
    let figureSvg = typeof rawFigureSvg === "string" ? sanitizeFigureSvg(rawFigureSvg) : null;
    if (!figureSvg && figureSpec) {
        figureSvg = serializeFigureSpecToSvg(figureSpec);
    }
    const hasFigure = raw.hasFigure === true || Boolean(figureSvg) || Boolean(figureSpec);

    // 选项结构
    const options = sanitizeOptions(raw.options);

    // 题型
    const questionType = parseQuestionType(
        raw.questionType ?? raw.type,
        questionText,
        answerText,
        analysis
    );

    // 知识点标签提取
    let knowledgePoints: string[] = [];
    const rawTags = raw.knowledgePoints || raw.tags;
    if (Array.isArray(rawTags)) {
        knowledgePoints = rawTags.map(t => String(t).trim()).filter(Boolean);
    } else if (typeof rawTags === "string" && rawTags.trim()) {
        knowledgePoints = rawTags.split(/[,，、\n]/).map(t => t.trim()).filter(Boolean);
    }

    // 难度星级
    let difficultyStars: number | undefined;
    const rawStars = raw.difficultyStars ?? raw.stars ?? raw.difficulty;
    if (typeof rawStars === "number" && rawStars >= 1 && rawStars <= 5) {
        difficultyStars = Math.round(rawStars);
    } else if (typeof rawStars === "string") {
        const parsed = parseInt(rawStars, 10);
        if (!isNaN(parsed) && parsed >= 1 && parsed <= 5) difficultyStars = parsed;
    }

    // 可选：外部大模型提供的 GeoGebra 作图命令底稿（兼容数组或换行字符串）
    let geogebraCommands: string | null = null;
    if (Array.isArray(raw.geogebraCommands)) {
        const list = raw.geogebraCommands
            .filter((item): item is string => typeof item === "string")
            .map((c) => c.trim())
            .filter(Boolean);
        if (list.length > 0) geogebraCommands = JSON.stringify(list);
    } else if (typeof raw.geogebraCommands === "string" && raw.geogebraCommands.trim()) {
        geogebraCommands = raw.geogebraCommands.trim();
    }

    return {
        questionText,
        answerText,
        analysis,
        questionType,
        gradeSemester: normalizeGradeSemester(raw.gradeSemester || raw.grade),
        paperLevel: normalizePaperLevel(raw.paperLevel || raw.level),
        difficultyStars,
        knowledgePoints,
        subject: typeof raw.subject === "string" ? raw.subject.trim() : "数学",
        hasFigure,
        ...(figureSpec ? { figureSpec } : {}),
        figureSvg,
        ...(geogebraCommands ? { geogebraCommands } : {}),
        options,
    };
}

/**
 * 高级容错：从任意文本中提取所有平衡的顶级 JSON 对象
 * 能够完美容错以下各种常见用户复制/外部 AI 输出场景：
 * 1. 复制漏选了开头的 [ 或结尾的 ]（如常见鼠标拖选截断场景）；
 * 2. 外部模型输出了多段并列的 {...}, {...} 未包裹外层数组；
 * 3. 混杂了各种文字说明或 Markdown 标签；
 * 4. 连续的 Markdown 代码块或嵌套结构。
 */
export function extractTopLevelJsonObjects(text: string): unknown[] {
    const results: unknown[] = [];
    let depth = 0;
    let inString = false;
    let escape = false;
    let startIndex = -1;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];

        if (escape) {
            escape = false;
            continue;
        }

        if (char === '\\') {
            escape = true;
            continue;
        }

        if (char === '"') {
            inString = !inString;
            continue;
        }

        if (inString) continue;

        if (char === '{') {
            if (depth === 0) {
                startIndex = i;
            }
            depth++;
        } else if (char === '}') {
            depth--;
            if (depth === 0 && startIndex !== -1) {
                const sub = text.slice(startIndex, i + 1);
                try {
                    const parsed = JSON.parse(sub);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        results.push(parsed);
                    }
                } catch {
                    // ignore invalid JSON
                }
                startIndex = -1;
            }
        }
    }

    return results;
}

/**
 * 尝试从字符串中解析 JSON，无论是单对象还是数组
 */
function tryParseJson(str: string): unknown {
    const trimmed = str.trim();
    if (!trimmed) return null;
    try {
        return JSON.parse(trimmed);
    } catch {
        // 尝试去除外围非 JSON 字符
        const firstArr = trimmed.indexOf("[");
        const lastArr = trimmed.lastIndexOf("]");
        const firstObj = trimmed.indexOf("{");
        const lastObj = trimmed.lastIndexOf("}");

        // 优先尝试数组（如果出现且范围合理）
        if (firstArr !== -1 && lastArr !== -1 && lastArr > firstArr && (firstObj === -1 || firstArr < firstObj)) {
            try {
                return JSON.parse(trimmed.slice(firstArr, lastArr + 1));
            } catch {
                // ignore
            }
        }

        // 尝试对象
        if (firstObj !== -1 && lastObj !== -1 && lastObj > firstObj) {
            try {
                return JSON.parse(trimmed.slice(firstObj, lastObj + 1));
            } catch {
                // ignore
            }
        }
        return null;
    }
}

/**
 * 尝试将输入文本解析为一个或多个结构化题包。
 * 完美支持单个对象、JSON 数组、残缺括号容错以及多个连续的 Markdown 代码块。
 */
export function tryParseQuestionPackages(rawText: string): ParsedQuestionPackage[] | null {
    if (!rawText || typeof rawText !== "string") return null;

    const results: ParsedQuestionPackage[] = [];

    // 1. 尝试匹配所有 markdown 代码块 ```(?:json)? ... ```
    const codeBlockRegex = /```(?:json)?\s*([\s\S]*?)\s*```/gi;
    let match: RegExpExecArray | null;

    while ((match = codeBlockRegex.exec(rawText)) !== null) {
        const blockContent = match[1].trim();
        const parsed = tryParseJson(blockContent);
        if (Array.isArray(parsed)) {
            for (const item of parsed) {
                const pkg = parseSinglePackage(item);
                if (pkg) results.push(pkg);
            }
        } else if (parsed && typeof parsed === "object") {
            const pkg = parseSinglePackage(parsed);
            if (pkg) results.push(pkg);
        } else {
            // 代码块内如果有残缺或多个对象，通过 balance scanner 容错提取
            const objs = extractTopLevelJsonObjects(blockContent);
            for (const item of objs) {
                const pkg = parseSinglePackage(item);
                if (pkg) results.push(pkg);
            }
        }
    }

    if (results.length > 0) {
        return results;
    }

    // 2. 如果没有代码块匹配成功，尝试解析整个文本或提取最外层
    const parsed = tryParseJson(rawText);
    if (Array.isArray(parsed)) {
        for (const item of parsed) {
            const pkg = parseSinglePackage(item);
            if (pkg) results.push(pkg);
        }
    } else if (parsed && typeof parsed === "object") {
        const pkg = parseSinglePackage(parsed);
        if (pkg) results.push(pkg);
    }

    if (results.length > 0) {
        return results;
    }

    // 3. 终极容错：扫描所有顶层平衡的 JSON 对象（完美解决用户拖选复制漏掉开头的 [ 或结尾多余 ]）
    const scannedObjs = extractTopLevelJsonObjects(rawText);
    for (const item of scannedObjs) {
        const pkg = parseSinglePackage(item);
        if (pkg) results.push(pkg);
    }

    return results.length > 0 ? results : null;
}

/**
 * 尝试将输入文本解析为单个结构化题包（若输入包含多道题，返回第一道题，以保证兼容性）
 */
export function tryParseQuestionPackage(rawText: string): ParsedQuestionPackage | null {
    const list = tryParseQuestionPackages(rawText);
    return list && list.length > 0 ? list[0] : null;
}
