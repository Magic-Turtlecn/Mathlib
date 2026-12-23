/** 本地离线自包含的 KaTeX 样式表路径（由 scripts/build-katex-offline.js 生成） */
export const KATEX_OFFLINE_CSS_PATH = "/katex-offline.css";

/** 试卷打印样式：页面内与导出的独立 HTML 共用，不依赖 Tailwind */
export const EXAM_PRINT_CSS = `
.exam-sheet { max-width: 210mm; margin: 0 auto; padding: 16px; color: #111; background: #fff; font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; line-height: 1.6; }
.exam-sheet h1 { text-align: center; font-size: 22px; margin: 0 0 8px; }
.exam-sheet .exam-section-title { font-size: 16px; font-weight: 700; margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 1.5px solid #333; break-after: avoid; }
.exam-sheet .exam-meta { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 32px; font-size: 14px; margin-bottom: 20px; }
.exam-sheet .exam-meta span { min-width: 120px; }
.exam-sheet .exam-question { break-inside: avoid; page-break-inside: avoid; padding: 12px 0; border-bottom: 1px dashed #ccc; }
.exam-sheet .exam-question-head { display: flex; justify-content: space-between; gap: 12px; font-weight: 600; }
.exam-sheet .exam-source { font-family: ui-monospace, Menlo, monospace; font-weight: 400; font-size: 12px; color: #666; white-space: nowrap; }
.exam-sheet .exam-answer-space { min-height: 120px; }
.exam-sheet .exam-answer-key { break-before: page; page-break-before: always; padding-top: 8px; }
.exam-sheet .exam-answer-key h2 { text-align: center; font-size: 18px; margin: 0 0 12px; }
.exam-sheet .exam-label { font-weight: 600; color: #444; }
.exam-sheet .markdown-content p { margin: 4px 0; }
.exam-sheet .markdown-content img { max-width: 100%; }
.exam-sheet .question-figure { margin: 8px 0; break-inside: avoid; page-break-inside: avoid; }
.exam-sheet .question-figure img { display: block; margin: 0 auto; max-width: 100%; max-height: 560px; background: #fff; }
.exam-sheet .markdown-content table { border-collapse: collapse; }
.exam-sheet .markdown-content td, .exam-sheet .markdown-content th { border: 1px solid #999; padding: 2px 6px; }
@media print { .exam-sheet { padding: 0; max-width: none; } @page { size: A4; margin: 15mm; } }
`;

function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
}

function escapeStyleContent(css: string): string {
    return css.replace(/<\/style/gi, "<\\/style");
}

/** 将页面上已渲染好的试卷 HTML 包装成完全离线可用的独立文档（内联 KaTeX 样式与字体） */
export function buildExamHtmlDocument(
    title: string,
    bodyHtml: string,
    lang: string = "zh-CN",
    inlineKatexCss: string = "",
): string {
    const katexStyleBlock = inlineKatexCss
        ? `<style>${escapeStyleContent(inlineKatexCss)}</style>\n`
        : "";
    return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${katexStyleBlock}<style>body { margin: 0; background: #fff; }${EXAM_PRINT_CSS}</style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

/** 试卷中可按题型分组的最小题目字段 */
export interface GroupableExamQuestion {
    questionType?: string | null;
}

/** 按题型分组后的结果 */
export interface ExamQuestionGroup<T extends GroupableExamQuestion> {
    title: string | null;
    questions: T[];
}

const QUESTION_TYPE_ORDERS: Record<string, { label: string; order: number }> = {
    choice: { label: "单项选择题", order: 1 },
    fill_in: { label: "填空题", order: 2 },
    solution: { label: "解答题", order: 3 },
};

const CHINESE_SECTION_NUMS = ["一", "二", "三", "四", "五"];

/** 按选择 / 填空 / 解答题型对试卷题目分组；若均无已知题型则归为单组 */
export function groupExamQuestionsByType<T extends GroupableExamQuestion>(
    questions: T[],
): ExamQuestionGroup<T>[] {
    const hasTypes = questions.some((q) => q.questionType && QUESTION_TYPE_ORDERS[q.questionType]);
    if (!hasTypes) {
        return [{ title: null, questions }];
    }
    const groups: Record<string, T[]> = {};
    for (const q of questions) {
        const key = q.questionType || "solution";
        if (!groups[key]) groups[key] = [];
        groups[key].push(q);
    }
    return Object.entries(groups)
        .sort(([a], [b]) => (QUESTION_TYPE_ORDERS[a]?.order || 99) - (QUESTION_TYPE_ORDERS[b]?.order || 99))
        .map(([key, list], idx) => {
            const numPrefix = CHINESE_SECTION_NUMS[idx] || String(idx + 1);
            const typeName = QUESTION_TYPE_ORDERS[key]?.label ?? "题目";
            return {
                title: `${numPrefix}、${typeName}（共 ${list.length} 题）`,
                questions: list,
            };
        });
}

/** 生成下载用的文件名，去掉文件系统不允许的字符 */
export function examFileName(title: string, extension: string = "html"): string {
    const base = title.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 80) || "exam";
    const ext = extension.replace(/^\.+/, "") || "html";
    return `${base}.${ext}`;
}
