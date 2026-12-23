import {
    AlignmentType,
    BorderStyle,
    Document,
    ImageRun,
    Math as DocxMath,
    Packer,
    PageBreak,
    Paragraph,
    Table,
    TableBorders,
    TableCell,
    TableLayoutType,
    TableRow,
    TabStopPosition,
    TabStopType,
    TextRun,
    WidthType,
    convertMillimetersToTwip,
} from "docx";
import { latexToMath } from "docx/math";
import { groupExamQuestionsByType } from "@/lib/exam-print";
import { sanitizeFigureSvg } from "@/lib/figure-svg";
import { extractMathSegments, type MathSegment } from "@/lib/markdown-math";
import type { QuestionOption } from "@/lib/question-schema";
import type { ExamPaperDetail, ExamQuestionDetail } from "@/types/api";

/** 栅格化后的 PNG 图片数据及逻辑显示尺寸（px，96 DPI） */
export interface RasterizedImage {
    data: Uint8Array;
    width: number;
    height: number;
}

/** 自定义 SVG 转 PNG 栅格化器（便于测试环境替换） */
export type SvgRasterizer = (
    svg: string,
    maxWidthPx: number,
    maxHeightPx: number,
) => Promise<RasterizedImage | null>;

/** Word 导出可定制的标签文本 */
export interface ExamWordLabels {
    nameLine: string;
    dateLine: string;
    scoreLine: string;
    sourceLabel: string;
    answerKey: string;
    answerLabel: string;
    analysisLabel: string;
}

/** 构建 Word 试卷的选项 */
export interface ExamWordOptions {
    includeAnswers?: boolean;
    language?: "zh" | "en";
    labels?: Partial<ExamWordLabels>;
    svgRasterizer?: SvgRasterizer;
}

type ParagraphChild = TextRun | DocxMath | ImageRun | PageBreak;
type DocxBlock = Paragraph | Table;

const DEFAULT_LABELS_ZH: ExamWordLabels = {
    nameLine: "姓名",
    dateLine: "日期",
    scoreLine: "得分",
    sourceLabel: "来源 ID",
    answerKey: "参考答案与解析",
    answerLabel: "答案",
    analysisLabel: "解析",
};

const DEFAULT_LABELS_EN: ExamWordLabels = {
    nameLine: "Name",
    dateLine: "Date",
    scoreLine: "Score",
    sourceLabel: "Source ID",
    answerKey: "Answer Key",
    answerLabel: "Answer",
    analysisLabel: "Analysis",
};

const DOC_FONT_CN = "Microsoft YaHei";
const DOC_FONT_EN = "Times New Roman";
const DOC_FONT_MONO = "Consolas";
const MATH_PLACEHOLDER_RE = /@@MATH(\d+)@@/;
const INLINE_TOKEN_RE = /(@@MATH\d+@@|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`)/g;
const A4_BODY_WIDTH_DXA = convertMillimetersToTwip(180);

function resolveLabels(options?: ExamWordOptions): ExamWordLabels {
    const base = options?.language === "en" ? DEFAULT_LABELS_EN : DEFAULT_LABELS_ZH;
    return { ...base, ...options?.labels };
}

/** 读取 SVG 的显示/几何逻辑宽高（优先显式 width/height 属性，其次 viewBox） */
export function parseSvgDimensions(svg: string): { width: number; height: number } {
    const widthMatch = svg.match(/<svg[^>]*\swidth\s*=\s*["']\s*(\d*\.?\d+)/i);
    const heightMatch = svg.match(/<svg[^>]*\sheight\s*=\s*["']\s*(\d*\.?\d+)/i);
    const attrW = widthMatch ? Number(widthMatch[1]) : 0;
    const attrH = heightMatch ? Number(heightMatch[1]) : 0;
    if (attrW > 0 && attrH > 0) {
        return { width: attrW, height: attrH };
    }
    const viewBoxMatch = svg.match(/viewBox\s*=\s*["']\s*[-+]?\d*\.?\d+[\s,]+[-+]?\d*\.?\d+[\s,]+(\d*\.?\d+)[\s,]+(\d*\.?\d+)\s*["']/i);
    if (viewBoxMatch) {
        const vw = Number(viewBoxMatch[1]);
        const vh = Number(viewBoxMatch[2]);
        if (vw > 0 && vh > 0) return { width: vw, height: vh };
    }
    return {
        width: attrW > 0 ? attrW : 300,
        height: attrH > 0 ? attrH : 200,
    };
}

function fitDimensions(
    rawWidth: number,
    rawHeight: number,
    maxWidthPx: number,
    maxHeightPx: number,
): { width: number; height: number } {
    const ratio = Math.min(maxWidthPx / rawWidth, maxHeightPx / rawHeight, 2);
    const scale = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    return {
        width: Math.max(24, Math.round(rawWidth * scale)),
        height: Math.max(24, Math.round(rawHeight * scale)),
    };
}

/** 确保 SVG 根元素具备像素级 width/height 属性，避免仅带 viewBox 时被浏览器画为 0x0 */
function prepareSvgForCanvas(svg: string, widthPx: number, heightPx: number): string {
    return svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
        const cleanedAttrs = attrs
            .replace(/\swidth\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
            .replace(/\sheight\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
        return `<svg${cleanedAttrs} width="${widthPx}" height="${heightPx}">`;
    });
}

/** 浏览器端默认 SVG -> 高清 PNG 栅格化实现 */
export async function defaultSvgToPng(
    rawSvg: string,
    maxWidthPx: number,
    maxHeightPx: number,
): Promise<RasterizedImage | null> {
    if (typeof document === "undefined" || typeof Image === "undefined" || typeof URL === "undefined") {
        return null;
    }
    const sanitized = sanitizeFigureSvg(rawSvg);
    if (!sanitized) return null;

    const rawDims = parseSvgDimensions(sanitized);
    const display = fitDimensions(rawDims.width, rawDims.height, maxWidthPx, maxHeightPx);
    const pixelScale = 2.5;
    const canvasWidth = Math.max(1, Math.round(display.width * pixelScale));
    const canvasHeight = Math.max(1, Math.round(display.height * pixelScale));
    const sizedSvg = prepareSvgForCanvas(sanitized, canvasWidth, canvasHeight);
    const svgBlob = new Blob([sizedSvg], { type: "image/svg+xml;charset=utf-8" });
    const objectUrl = URL.createObjectURL(svgBlob);

    try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("SVG image load failed"));
            img.src = objectUrl;
        });

        const canvas = document.createElement("canvas");
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        ctx.drawImage(image, 0, 0, canvasWidth, canvasHeight);

        const pngBlob = await new Promise<Blob | null>((resolve) => {
            canvas.toBlob(resolve, "image/png");
        });
        if (!pngBlob) return null;
        const arrayBuffer = await pngBlob.arrayBuffer();
        return {
            data: new Uint8Array(arrayBuffer),
            width: display.width,
            height: display.height,
        };
    } catch {
        return null;
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

/** 对极少数非标准 LaTeX 写法做兼容性清理，再交由 docx/math 编译 */
export function preprocessLatexForDocxMath(rawTex: string): string {
    return rawTex
        .replace(/\\degree(?![a-zA-Z])/g, "^\\circ")
        .replace(/\\displaystyle(?![a-zA-Z])\s*/g, "")
        .replace(/\\limits(?![a-zA-Z])\s*/g, "")
        .trim();
}

function buildTextRun(
    text: string,
    opts?: { bold?: boolean; italics?: boolean; strike?: boolean; mono?: boolean; sizeHalfPt?: number; color?: string },
): TextRun {
    const useMono = opts?.mono === true;
    return new TextRun({
        text,
        bold: opts?.bold,
        italics: opts?.italics,
        strike: opts?.strike,
        size: opts?.sizeHalfPt ?? 21, // 10.5pt 五号字，适合 A4 试卷阅读
        color: opts?.color,
        font: useMono
            ? { ascii: DOC_FONT_MONO, hAnsi: DOC_FONT_MONO, eastAsia: DOC_FONT_CN }
            : { ascii: DOC_FONT_EN, hAnsi: DOC_FONT_EN, eastAsia: DOC_FONT_CN },
    });
}

function segmentToDocxMathOrFallback(
    seg: MathSegment,
    style?: { sizeHalfPt?: number; color?: string },
): TextRun | DocxMath {
    const cleaned = preprocessLatexForDocxMath(seg.tex);
    if (!cleaned) {
        return buildTextRun(seg.source, style);
    }
    try {
        const children = latexToMath(cleaned);
        if (children && children.length > 0) {
            return new DocxMath({ children });
        }
    } catch {
        // 个别冷门宏包语法无法转 OMML 时回退为可读公式源码，不阻断整份试卷导出
    }
    return buildTextRun(seg.source, style);
}

function parseInlineRuns(
    line: string,
    segments: MathSegment[],
    style?: { bold?: boolean; italics?: boolean; sizeHalfPt?: number; color?: string },
): ParagraphChild[] {
    if (!line) return [];
    const runs: ParagraphChild[] = [];
    let lastIndex = 0;

    for (const match of line.matchAll(INLINE_TOKEN_RE)) {
        const idx = match.index ?? 0;
        if (idx > lastIndex) {
            runs.push(buildTextRun(line.slice(lastIndex, idx), style));
        }
        const token = match[0];
        const mathMatch = token.match(MATH_PLACEHOLDER_RE);
        if (mathMatch) {
            const seg = segments[Number(mathMatch[1])];
            if (seg) {
                runs.push(segmentToDocxMathOrFallback(seg, style));
            }
        } else if (token.startsWith("**") || token.startsWith("__")) {
            runs.push(buildTextRun(token.slice(2, -2), { ...style, bold: true }));
        } else if (token.startsWith("*")) {
            runs.push(buildTextRun(token.slice(1, -1), { ...style, italics: true }));
        } else if (token.startsWith("~~")) {
            runs.push(buildTextRun(token.slice(2, -2), { ...style, strike: true }));
        } else if (token.startsWith("`")) {
            runs.push(buildTextRun(token.slice(1, -1), { ...style, mono: true }));
        }
        lastIndex = idx + token.length;
    }

    if (lastIndex < line.length) {
        runs.push(buildTextRun(line.slice(lastIndex), style));
    }
    return runs;
}

function isTableSeparatorLine(line: string): boolean {
    const trimmed = line.trim();
    return /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?:\s*:?-{2,}:?\s*\|?)?$/.test(trimmed);
}

function splitTableCells(line: string): string[] {
    let trimmed = line.trim();
    if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
    if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
    return trimmed.split("|").map((cell) => cell.trim());
}

function buildMarkdownTable(lines: string[], segments: MathSegment[]): Table | null {
    if (lines.length < 2) return null;
    const headerCells = splitTableCells(lines[0]);
    const hasSeparator = isTableSeparatorLine(lines[1]);
    const bodyLines = hasSeparator ? lines.slice(2) : lines.slice(1);
    const colCount = Math.max(headerCells.length, ...bodyLines.map((l) => splitTableCells(l).length), 1);
    const colWidth = Math.floor(A4_BODY_WIDTH_DXA / colCount);

    const makeRow = (cells: string[], isHeader: boolean) =>
        new TableRow({
            cantSplit: true,
            children: Array.from({ length: colCount }, (_, colIdx) => {
                const rawCell = cells[colIdx] ?? "";
                const runs = parseInlineRuns(rawCell, segments, {
                    bold: isHeader,
                    sizeHalfPt: 19,
                });
                return new TableCell({
                    width: { size: colWidth, type: WidthType.DXA },
                    shading: isHeader ? { fill: "F3F4F6" } : undefined,
                    margins: {
                        top: convertMillimetersToTwip(1.5),
                        bottom: convertMillimetersToTwip(1.5),
                        left: convertMillimetersToTwip(2),
                        right: convertMillimetersToTwip(2),
                    },
                    children: [
                        new Paragraph({
                            spacing: { before: 20, after: 20 },
                            children: runs.length > 0 ? runs : [buildTextRun("", { sizeHalfPt: 19 })],
                        }),
                    ],
                });
            }),
        });

    const rows = [
        makeRow(headerCells, hasSeparator),
        ...bodyLines.map((line) => makeRow(splitTableCells(line), false)),
    ];

    return new Table({
        width: { size: A4_BODY_WIDTH_DXA, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        rows,
    });
}

/** 将含 Markdown + LaTeX 公式的内容转为 docx 段落或表格 */
export function markdownToDocxBlocks(
    rawContent: string | null | undefined,
    style?: { prefixText?: string; prefixBold?: boolean; prefixColor?: string; spacingAfter?: number },
): DocxBlock[] {
    if (!rawContent) return [];
    const { masked, segments } = extractMathSegments(rawContent);
    const normalized = masked
        .replace(/\\n/g, "\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/\r\n/g, "\n");
    const lines = normalized.split("\n");

    const blocks: DocxBlock[] = [];
    let prefixPending = Boolean(style?.prefixText);

    const consumePrefixRuns = (): ParagraphChild[] => {
        if (!prefixPending || !style?.prefixText) return [];
        prefixPending = false;
        return [buildTextRun(style.prefixText, { bold: style.prefixBold ?? true, color: style.prefixColor ?? "444444" })];
    };

    let i = 0;
    while (i < lines.length) {
        const line = lines[i].trimEnd();
        const trimmed = line.trim();

        if (!trimmed) {
            i += 1;
            continue;
        }

        // Markdown 表格块
        if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
            const tableLines: string[] = [lines[i], lines[i + 1]];
            i += 2;
            while (i < lines.length && lines[i].trim().includes("|")) {
                tableLines.push(lines[i]);
                i += 1;
            }
            if (prefixPending) {
                blocks.push(new Paragraph({ spacing: { before: 40, after: 40 }, children: consumePrefixRuns() }));
            }
            const table = buildMarkdownTable(tableLines, segments);
            if (table) blocks.push(table);
            continue;
        }

        // 标题行
        const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (headingMatch) {
            const level = headingMatch[1].length;
            const sizeHalfPt = level === 1 ? 28 : level === 2 ? 25 : 22;
            blocks.push(
                new Paragraph({
                    spacing: { before: 120, after: 60 },
                    children: [
                        ...consumePrefixRuns(),
                        ...parseInlineRuns(headingMatch[2], segments, { bold: true, sizeHalfPt }),
                    ],
                }),
            );
            i += 1;
            continue;
        }

        // 独立块级公式行
        const standaloneMath = trimmed.match(/^@@MATH(\d+)@@$/);
        if (standaloneMath) {
            const seg = segments[Number(standaloneMath[1])];
            if (seg && seg.displayMode) {
                if (prefixPending) {
                    blocks.push(new Paragraph({ spacing: { before: 40, after: 20 }, children: consumePrefixRuns() }));
                }
                blocks.push(
                    new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 80, after: 80 },
                        children: [segmentToDocxMathOrFallback(seg)],
                    }),
                );
                i += 1;
                continue;
            }
        }

        // 引用块
        if (trimmed.startsWith(">")) {
            const quoteText = trimmed.replace(/^>\s*/, "");
            blocks.push(
                new Paragraph({
                    indent: { left: convertMillimetersToTwip(5) },
                    border: {
                        left: { style: BorderStyle.SINGLE, size: 12, color: "D1D5DB", space: 8 },
                    },
                    spacing: { before: 40, after: 40 },
                    children: [
                        ...consumePrefixRuns(),
                        ...parseInlineRuns(quoteText, segments, { color: "555555" }),
                    ],
                }),
            );
            i += 1;
            continue;
        }

        // 无序列表 / 有序列表
        const bulletMatch = trimmed.match(/^[-*+]\s+(.+)$/);
        if (bulletMatch) {
            blocks.push(
                new Paragraph({
                    indent: { left: convertMillimetersToTwip(6), hanging: convertMillimetersToTwip(3.5) },
                    spacing: { before: 30, after: 30 },
                    children: [
                        ...consumePrefixRuns(),
                        buildTextRun("• "),
                        ...parseInlineRuns(bulletMatch[1], segments),
                    ],
                }),
            );
            i += 1;
            continue;
        }

        const orderedMatch = trimmed.match(/^(\d+[.)]|[①-⑳])\s*(.+)$/);
        if (orderedMatch) {
            blocks.push(
                new Paragraph({
                    indent: { left: convertMillimetersToTwip(6), hanging: convertMillimetersToTwip(4) },
                    spacing: { before: 30, after: 30 },
                    children: [
                        ...consumePrefixRuns(),
                        buildTextRun(`${orderedMatch[1]} `),
                        ...parseInlineRuns(orderedMatch[2], segments),
                    ],
                }),
            );
            i += 1;
            continue;
        }

        // 普通段落
        blocks.push(
            new Paragraph({
                spacing: { before: 40, after: style?.spacingAfter ?? 60, line: 312 },
                children: [
                    ...consumePrefixRuns(),
                    ...parseInlineRuns(trimmed, segments),
                ],
            }),
        );
        i += 1;
    }

    if (blocks.length === 0 && prefixPending) {
        blocks.push(new Paragraph({ children: consumePrefixRuns() }));
    }
    return blocks;
}

function parseOptionsJson(rawOptions: string | null | undefined): QuestionOption[] {
    if (!rawOptions) return [];
    try {
        const parsed: unknown = JSON.parse(rawOptions);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
            (item): item is QuestionOption =>
                Boolean(item && typeof item === "object" && typeof (item as QuestionOption).label === "string"),
        );
    } catch {
        return [];
    }
}

async function buildOptionsTable(
    rawOptions: string | null | undefined,
    rasterizer: SvgRasterizer,
): Promise<Table | null> {
    const options = parseOptionsJson(rawOptions);
    if (options.length === 0) return null;

    const hasAnyFigure = options.some((opt) => Boolean(opt.figureSvg));
    const longestText = Math.max(...options.map((opt) => (opt.text ? opt.text.length : 0)), 0);
    const cols = hasAnyFigure || longestText <= 15 ? Math.min(4, options.length) : longestText <= 35 ? 2 : 1;
    const colWidth = Math.floor(A4_BODY_WIDTH_DXA / cols);

    const renderedFigures = await Promise.all(
        options.map((opt) => (opt.figureSvg ? rasterizer(opt.figureSvg, 130, 96) : Promise.resolve(null))),
    );

    const rows: TableRow[] = [];
    for (let start = 0; start < options.length; start += cols) {
        const slice = options.slice(start, start + cols);
        const cells: TableCell[] = [];
        for (let c = 0; c < cols; c += 1) {
            const optIdx = start + c;
            const opt = slice[c];
            if (!opt) {
                cells.push(
                    new TableCell({
                        width: { size: colWidth, type: WidthType.DXA },
                        children: [new Paragraph({ children: [] })],
                    }),
                );
                continue;
            }
            const fig = renderedFigures[optIdx];
            const cellParagraphs: Paragraph[] = [];
            const labelRun = buildTextRun(`${opt.label}. `, { bold: true });
            if (fig) {
                cellParagraphs.push(
                    new Paragraph({
                        spacing: { before: 40, after: 40 },
                        children: [labelRun],
                    }),
                );
                cellParagraphs.push(
                    new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 20, after: 40 },
                        children: [
                            new ImageRun({
                                type: "png",
                                data: fig.data,
                                transformation: { width: fig.width, height: fig.height },
                            }),
                        ],
                    }),
                );
                if (opt.text) {
                    const { masked, segments } = extractMathSegments(opt.text);
                    cellParagraphs.push(
                        new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { before: 20, after: 40 },
                            children: parseInlineRuns(masked.trim(), segments),
                        }),
                    );
                }
            } else {
                const { masked, segments } = extractMathSegments(opt.text ?? "");
                cellParagraphs.push(
                    new Paragraph({
                        spacing: { before: 40, after: 40 },
                        children: [labelRun, ...parseInlineRuns(masked.trim(), segments)],
                    }),
                );
            }

            cells.push(
                new TableCell({
                    width: { size: colWidth, type: WidthType.DXA },
                    margins: {
                        top: convertMillimetersToTwip(1),
                        bottom: convertMillimetersToTwip(1),
                        left: convertMillimetersToTwip(1.5),
                        right: convertMillimetersToTwip(1.5),
                    },
                    children: cellParagraphs,
                }),
            );
        }
        rows.push(new TableRow({ cantSplit: true, children: cells }));
    }

    return new Table({
        width: { size: A4_BODY_WIDTH_DXA, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: TableBorders.NONE,
        rows,
    });
}

function buildSectionTitleParagraph(title: string): Paragraph {
    return new Paragraph({
        keepNext: true,
        spacing: { before: 200, after: 100 },
        border: {
            bottom: { style: BorderStyle.SINGLE, size: 8, color: "333333", space: 4 },
        },
        children: [buildTextRun(title, { bold: true, sizeHalfPt: 24 })],
    });
}

function buildQuestionHeaderParagraph(question: ExamQuestionDetail, labels: ExamWordLabels): Paragraph {
    return new Paragraph({
        keepNext: true,
        spacing: { before: 140, after: 40 },
        tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
        children: [
            buildTextRun(`${question.order}.`, { bold: true, sizeHalfPt: 22 }),
            buildTextRun(`\t${labels.sourceLabel}: ${question.sourceShortId}`, {
                mono: true,
                sizeHalfPt: 18,
                color: "666666",
            }),
        ],
    });
}

function buildAnswerSpaceParagraphs(question: ExamQuestionDetail): Paragraph[] {
    const emptyLineCount = question.questionType === "choice" || question.questionType === "fill_in" ? 1 : 4;
    return Array.from({ length: emptyLineCount }, (_, idx) => {
        const isLast = idx === emptyLineCount - 1;
        return new Paragraph({
            spacing: { before: 60, after: isLast ? 100 : 60 },
            border: isLast
                ? { bottom: { style: BorderStyle.DASHED, size: 4, color: "CCCCCC", space: 6 } }
                : undefined,
            children: [],
        });
    });
}

/**
 * 将组卷结果构建为包含原生公式（OMML）与高清配图的 Word 文档（Document 实例）
 */
export async function buildExamWordDocument(
    paper: ExamPaperDetail,
    options?: ExamWordOptions,
): Promise<Document> {
    const labels = resolveLabels(options);
    const rasterizer = options?.svgRasterizer ?? defaultSvgToPng;
    const includeAnswers = options?.includeAnswers !== false;

    const readyQuestions = paper.questions.filter((q) => q.status === "ready" && q.questionText);
    const groupedSections = groupExamQuestionsByType(readyQuestions);
    const docChildren: DocxBlock[] = [];

    // 试卷大标题
    docChildren.push(
        new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 120 },
            children: [buildTextRun(paper.title, { bold: true, sizeHalfPt: 34 })],
        }),
    );

    // 考生信息栏
    docChildren.push(
        new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 40, after: 220 },
            children: [
                buildTextRun(
                    `${labels.nameLine}：________    ${labels.dateLine}：________    ${labels.scoreLine}：________`,
                    { sizeHalfPt: 21 },
                ),
            ],
        }),
    );

    // 正文试题部分
    for (const section of groupedSections) {
        if (section.title) {
            docChildren.push(buildSectionTitleParagraph(section.title));
        }
        for (const question of section.questions) {
            docChildren.push(buildQuestionHeaderParagraph(question, labels));
            docChildren.push(...markdownToDocxBlocks(question.questionText));

            if (question.figureSvg) {
                const fig = await rasterizer(question.figureSvg, 460, 340);
                if (fig) {
                    docChildren.push(
                        new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { before: 80, after: 80 },
                            children: [
                                new ImageRun({
                                    type: "png",
                                    data: fig.data,
                                    transformation: { width: fig.width, height: fig.height },
                                }),
                            ],
                        }),
                    );
                }
            }

            const optionsTable = await buildOptionsTable(question.options, rasterizer);
            if (optionsTable) {
                docChildren.push(optionsTable);
            }

            docChildren.push(...buildAnswerSpaceParagraphs(question));
        }
    }

    // 参考答案与解析页（分页输出）
    if (includeAnswers && readyQuestions.length > 0) {
        docChildren.push(new Paragraph({ children: [new PageBreak()] }));
        docChildren.push(
            new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 160 },
                children: [buildTextRun(labels.answerKey, { bold: true, sizeHalfPt: 28 })],
            }),
        );

        for (const section of groupedSections) {
            if (section.title) {
                docChildren.push(buildSectionTitleParagraph(section.title));
            }
            for (const question of section.questions) {
                docChildren.push(buildQuestionHeaderParagraph(question, labels));
                if (question.answerText) {
                    docChildren.push(
                        ...markdownToDocxBlocks(question.answerText, {
                            prefixText: `${labels.answerLabel}：`,
                            prefixBold: true,
                        }),
                    );
                }
                if (question.analysis) {
                    docChildren.push(
                        ...markdownToDocxBlocks(question.analysis, {
                            prefixText: `${labels.analysisLabel}：`,
                            prefixBold: true,
                        }),
                    );
                }
            }
        }
    }

    return new Document({
        creator: "Mathlib",
        title: paper.title,
        sections: [
            {
                properties: {
                    page: {
                        size: {
                            width: convertMillimetersToTwip(210),
                            height: convertMillimetersToTwip(297),
                        },
                        margin: {
                            top: convertMillimetersToTwip(15),
                            right: convertMillimetersToTwip(15),
                            bottom: convertMillimetersToTwip(15),
                            left: convertMillimetersToTwip(15),
                        },
                    },
                },
                children: docChildren,
            },
        ],
    });
}

/** 导出 Word 文档二进制字节数组（适用于 Node 测试与服务端处理） */
export async function buildExamWordBuffer(
    paper: ExamPaperDetail,
    options?: ExamWordOptions,
): Promise<Uint8Array> {
    const doc = await buildExamWordDocument(paper, options);
    const arrayBuffer = await Packer.toArrayBuffer(doc);
    return new Uint8Array(arrayBuffer);
}

/** 导出浏览器下载用的 Word (.docx) Blob */
export async function buildExamWordBlob(
    paper: ExamPaperDetail,
    options?: ExamWordOptions,
): Promise<Blob> {
    const doc = await buildExamWordDocument(paper, options);
    return Packer.toBlob(doc);
}
