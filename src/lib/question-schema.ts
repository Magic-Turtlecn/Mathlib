import { z } from "zod";
import { sanitizeFigureSvg } from "./figure-svg";
import { parseFigureSpec, serializeFigureSpecToSvg } from "./figure-spec";
import { inferQuestionType } from "./question-type";

/** 难度分级 */
export type DifficultyLevel = "easy" | "medium" | "hard" | "harder";

/** 年级数字：1-6 小学，7-9 初中，10-12 高中 */
export type GradeLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export const QuestionOptionSchema = z.object({
    label: z.string().min(1),
    text: z.string().nullable().optional(),
    figureSvg: z.string().nullable().optional(),
});

export type QuestionOption = z.infer<typeof QuestionOptionSchema>;

/** 题目结构校验 Schema（用于题包导入、校对与接口数据定义） */
export const ParsedQuestionSchema = z.object({
    questionText: z.string().min(1, "题目文本不能为空"),
    answerText: z.string().min(1, "答案不能为空"),
    analysis: z.string().min(1, "解析不能为空"),
    subject: z.enum(["数学", "其他"]).default("数学"),
    knowledgePoints: z.array(z.string()).max(5, "知识点最多 5 个"),
    requiresImage: z.boolean().optional().default(false),
    difficultyStars: z.number().int().min(1).max(5).nullable().optional(),
    questionType: z.enum(["choice", "fill_in", "solution"]).optional().default("solution"),
    hasFigure: z.boolean().optional(),
    figureSvg: z.string().nullable().optional(),
    options: z.array(QuestionOptionSchema).optional(),
});

export type ParsedQuestion = z.infer<typeof ParsedQuestionSchema>;

export const MIN_DIFFICULTY_STARS = 1;
export const MAX_DIFFICULTY_STARS = 5;

export function parseDifficultyStars(value: unknown): number | null {
    let stars: number;
    if (typeof value === "number") {
        stars = value;
    } else if (typeof value === "string") {
        const text = value.trim();
        const starCount = (text.match(/[★⭐]/gu) || []).length;
        const digits = text.match(/\d+(\.\d+)?/);
        stars = starCount > 0 && !digits ? starCount : digits ? Number(digits[0]) : NaN;
    } else {
        return null;
    }
    if (!Number.isFinite(stars)) return null;
    const rounded = Math.round(stars);
    return rounded >= MIN_DIFFICULTY_STARS && rounded <= MAX_DIFFICULTY_STARS ? rounded : null;
}

export function parseQuestionType(
    value: unknown,
    questionText?: string | null,
    answerText?: string | null,
    analysis?: string | null,
): "choice" | "fill_in" | "solution" {
    if (typeof value === "string") {
        const trimmed = value.trim().toLowerCase();
        if (trimmed.includes("choice") || trimmed.includes("选择") || trimmed.includes("单选") || trimmed.includes("多选")) {
            return "choice";
        }
        if (trimmed.includes("fill") || trimmed.includes("填空")) {
            return "fill_in";
        }
        if (trimmed.includes("solution") || trimmed.includes("解答") || trimmed.includes("证明") || trimmed.includes("计算")) {
            return "solution";
        }
    }
    return inferQuestionType(questionText, answerText, analysis);
}

export function sanitizeOptions(rawOptions: unknown): QuestionOption[] | null {
    if (!rawOptions) return null;
    let list = rawOptions;
    if (typeof rawOptions === "string") {
        try {
            list = JSON.parse(rawOptions);
        } catch {
            return null;
        }
    }
    if (!Array.isArray(list)) return null;

    const result: QuestionOption[] = [];
    for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const label = String((item as Record<string, unknown>).label || "").trim();
        if (!label) continue;
        const rawText = (item as Record<string, unknown>).text;
        const text = typeof rawText === "string" && rawText.trim() ? rawText.trim() : null;
        const rawSvg = (item as Record<string, unknown>).figureSvg;
        let figureSvg = typeof rawSvg === "string" ? sanitizeFigureSvg(rawSvg) : null;
        if (!figureSvg) {
            const optSpec = parseFigureSpec((item as Record<string, unknown>).figureSpec);
            if (optSpec) {
                figureSvg = serializeFigureSpecToSvg(optSpec);
            }
        }
        result.push({ label, text, figureSvg });
    }
    return result.length > 0 ? result : null;
}
