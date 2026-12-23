"use client";

import { useRef, useState } from "react";
import { Calculator, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { latexToSvgText } from "@/lib/latex-to-svg-text";

interface FormulaItem {
    label: string;
    latex: string;
    svgText: string;
    svgButtonLabel?: string;
    svgSelectRange?: { start: number; end: number };
    title?: string;
    wrapLatex?: (selected: string) => string;
    wrapSvgText?: (selected: string) => string;
}

export interface FormulaInsertOptions {
    /** 当编辑区有选中文本时，优先用该模板包裹选中内容 */
    wrapSelected?: (selected: string) => string;
    /** 插入默认模板（未选中文本）后，自动选中内部占位符的起止偏移 */
    selectRange?: { start: number; end: number };
}

function wrapBaseLatex(raw: string): string {
    const s = raw.trim();
    return /^[a-zA-Z0-9.\\]+$/.test(s) ? s : `{${s}}`;
}

function wrapSvgSqrt(raw: string): string {
    const s = raw.trim();
    return s.length <= 2 && /^[a-zA-Z0-9]+$/.test(s) ? `√${s}` : `√(${s})`;
}

interface FormulaCategory {
    id: string;
    name: string;
    items: FormulaItem[];
}

const FORMULA_CATEGORIES: FormulaCategory[] = [
    {
        id: "structure",
        name: "公式结构",
        items: [
            {
                label: "a/b 分式",
                latex: "\\frac{a}{b}",
                svgText: "½",
                title: "分数（选中文本后点击可将其作为分子）",
                wrapLatex: (s) => `\\frac{${s.trim()}}{b}`,
                wrapSvgText: (s) => `${s.trim()}/b`,
            },
            {
                label: "√x 根号",
                latex: "\\sqrt{x}",
                svgText: "√(x)",
                svgButtonLabel: "√x",
                svgSelectRange: { start: 2, end: 3 },
                title: "平方根（选中数字或表达式后点击可自动包裹）",
                wrapLatex: (s) => `\\sqrt{${s.trim()}}`,
                wrapSvgText: wrapSvgSqrt,
            },
            {
                label: "ⁿ√x",
                latex: "\\sqrt[n]{x}",
                svgText: "ⁿ√(x)",
                svgButtonLabel: "ⁿ√x",
                svgSelectRange: { start: 3, end: 4 },
                title: "n 次根式（选中内容后点击可自动包裹）",
                wrapLatex: (s) => `\\sqrt[n]{${s.trim()}}`,
                wrapSvgText: (s) => `ⁿ√(${s.trim()})`,
            },
            {
                label: "x² 平方",
                latex: "x^{2}",
                svgText: "²",
                title: "上标/平方",
                wrapLatex: (s) => `${wrapBaseLatex(s)}^{2}`,
                wrapSvgText: (s) => `${s.trim()}²`,
            },
            {
                label: "x³ 立方",
                latex: "x^{3}",
                svgText: "³",
                title: "立方",
                wrapLatex: (s) => `${wrapBaseLatex(s)}^{3}`,
                wrapSvgText: (s) => `${s.trim()}³`,
            },
            {
                label: "xⁿ",
                latex: "x^{n}",
                svgText: "ⁿ",
                title: "n 次方",
                wrapLatex: (s) => `${wrapBaseLatex(s)}^{n}`,
                wrapSvgText: (s) => `${s.trim()}ⁿ`,
            },
            {
                label: "x₁ 下标",
                latex: "x_{1}",
                svgText: "₁",
                title: "下标 1",
                wrapLatex: (s) => `${wrapBaseLatex(s)}_{1}`,
                wrapSvgText: (s) => `${s.trim()}₁`,
            },
            {
                label: "x₂ 下标",
                latex: "x_{2}",
                svgText: "₂",
                title: "下标 2",
                wrapLatex: (s) => `${wrapBaseLatex(s)}_{2}`,
                wrapSvgText: (s) => `${s.trim()}₂`,
            },
            { label: "{ 方程组", latex: "\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}", svgText: "{", title: "联立方程组" },
            { label: "对齐推导", latex: "\\begin{aligned} & x = 1 \\\\ & y = 2 \\end{aligned}", svgText: "=", title: "多行对齐" },
            {
                label: "|x| 绝对值",
                latex: "|x|",
                svgText: "|x|",
                title: "绝对值（选中内容后点击可自动包裹）",
                wrapLatex: (s) => `|${s.trim()}|`,
                wrapSvgText: (s) => `|${s.trim()}|`,
            },
            {
                label: "( )",
                latex: "\\left( \\right)",
                svgText: "()",
                title: "自适应括号（选中内容后点击可自动包裹）",
                wrapLatex: (s) => `\\left( ${s.trim()} \\right)`,
                wrapSvgText: (s) => `(${s.trim()})`,
            },
        ],
    },
    {
        id: "geometry",
        name: "几何符号",
        items: [
            { label: "° 度", latex: "^{\\circ}", svgText: "°", title: "角度符号" },
            { label: "∠ 角", latex: "\\angle ", svgText: "∠", title: "角" },
            { label: "△ 三角形", latex: "\\triangle ", svgText: "△", title: "三角形" },
            { label: "⊥ 垂直", latex: "\\perp ", svgText: "⊥", title: "垂直" },
            { label: "∥ 平行", latex: "\\parallel ", svgText: "∥", title: "平行" },
            { label: "≅ 全等", latex: "\\cong ", svgText: "≅", title: "全等" },
            { label: "∽ 相似", latex: "\\sim ", svgText: "∽", title: "相似" },
            { label: "⊙ 圆", latex: "\\odot ", svgText: "⊙", title: "圆" },
            {
                label: "⌒ 弧",
                latex: "\\overset{\\frown}{AB}",
                svgText: "⌒",
                title: "圆弧",
                wrapLatex: (s) => `\\overset{\\frown}{${s.trim()}}`,
                wrapSvgText: (s) => `⌒${s.trim()}`,
            },
            { label: "▱ 平行四边形", latex: "\\square ", svgText: "▱", title: "平行四边形" },
            { label: "′ 撇", latex: "'", svgText: "′", title: "角分/对称点" },
            { label: "∵ 因为", latex: "\\because ", svgText: "∵", title: "因为" },
            { label: "∴ 所以", latex: "\\therefore ", svgText: "∴", title: "所以" },
        ],
    },
    {
        id: "algebra",
        name: "运算与希腊",
        items: [
            { label: "× 乘", latex: "\\times ", svgText: "×", title: "乘号" },
            { label: "÷ 除", latex: "\\div ", svgText: "÷", title: "除号" },
            { label: "± 正负", latex: "\\pm ", svgText: "±", title: "正负号" },
            { label: "· 点乘", latex: "\\cdot ", svgText: "·", title: "点乘" },
            { label: "≤", latex: "\\le ", svgText: "≤", title: "小于等于" },
            { label: "≥", latex: "\\ge ", svgText: "≥", title: "大于等于" },
            { label: "≠", latex: "\\ne ", svgText: "≠", title: "不等于" },
            { label: "≈", latex: "\\approx ", svgText: "≈", title: "约等于" },
            { label: "π", latex: "\\pi", svgText: "π", title: "圆周率" },
            { label: "α", latex: "\\alpha", svgText: "α", title: "Alpha" },
            { label: "β", latex: "\\beta", svgText: "β", title: "Beta" },
            { label: "γ", latex: "\\gamma", svgText: "γ", title: "Gamma" },
            { label: "θ", latex: "\\theta", svgText: "θ", title: "Theta" },
            { label: "Δ", latex: "\\Delta", svgText: "Δ", title: "Delta" },
            { label: "∞", latex: "\\infty", svgText: "∞", title: "无穷" },
        ],
    },
    {
        id: "presets",
        name: "常用模板",
        items: [
            { label: "一次函数", latex: "y = kx + b", svgText: "y = kx + b" },
            { label: "二次函数", latex: "y = ax^{2} + bx + c", svgText: "y = ax² + bx + c" },
            { label: "反比例", latex: "y = \\frac{k}{x}", svgText: "y = k/x" },
            { label: "勾股定理", latex: "a^{2} + b^{2} = c^{2}", svgText: "a² + b² = c²" },
            { label: "求根公式", latex: "x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}", svgText: "(-b±√Δ)/2a" },
            { label: "⅓", latex: "\\frac{1}{3}", svgText: "⅓" },
            { label: "⅔", latex: "\\frac{2}{3}", svgText: "⅔" },
            { label: "¼", latex: "\\frac{1}{4}", svgText: "¼" },
            { label: "¾", latex: "\\frac{3}{4}", svgText: "¾" },
        ],
    },
];

interface FormulaEditorProps {
    /** latex：向 Markdown/KaTeX 文本框插入 LaTeX；svg-text：向图结构 SVG 文本标注插入 Unicode 符号 */
    mode: "latex" | "svg-text";
    /** 插入片段回调 */
    onInsert: (snippet: string, options?: FormulaInsertOptions) => void;
    /** 初始展开状态 */
    defaultOpen?: boolean;
    /** 触发按钮自定义文案 */
    triggerLabel?: string;
}

/**
 * 数学公式与符号编辑器：
 * - 在 Markdown/LaTeX 文本编辑区：提供符号模板面板 + 实时 KaTeX 公式构造器；
 * - 在图结构标注编辑区：提供 SVG 兼容的 Unicode 数学符号面板 + LaTeX 一键转平面符号工具。
 */
export function FormulaEditor({
    mode,
    onInsert,
    defaultOpen = false,
    triggerLabel,
}: FormulaEditorProps) {
    const [open, setOpen] = useState(defaultOpen);
    const [activeCat, setActiveCat] = useState<string>("structure");
    const [formulaInput, setFormulaInput] = useState<string>(
        mode === "latex" ? "\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}" : "\\sqrt{3}"
    );
    const [blockMode, setBlockMode] = useState(false);
    const formulaInputRef = useRef<HTMLInputElement | null>(null);

    const currentCategory =
        FORMULA_CATEGORIES.find((cat) => cat.id === activeCat) ?? FORMULA_CATEGORIES[0];

    const handleInsertFormula = () => {
        const trimmed = formulaInput.trim();
        if (!trimmed) return;
        if (mode === "svg-text") {
            onInsert(latexToSvgText(trimmed));
            return;
        }
        const stripped = trimmed.replace(/^\$\$?([\s\S]*?)\$\$?$/, "$1").trim();
        const wrapped = blockMode ? `$$${stripped}$$` : `$${stripped}$`;
        onInsert(wrapped);
    };

    const previewMarkdown =
        mode === "latex" && formulaInput.trim()
            ? blockMode
                ? `$$${formulaInput.replace(/^\$\$?([\s\S]*?)\$\$?$/, "$1").trim()}$$`
                : `$${formulaInput.replace(/^\$\$?([\s\S]*?)\$\$?$/, "$1").trim()}$`
            : "";

    return (
        <div className="space-y-1.5">
            <Button
                type="button"
                variant={open ? "secondary" : "outline"}
                size="sm"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setOpen((prev) => !prev)}
                className="h-7 px-2 text-xs gap-1"
            >
                <Calculator className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>
                    {triggerLabel ||
                        (mode === "latex" ? "公式编辑器 / 数学符号" : "数学符号 / 公式转标注")}
                </span>
                {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </Button>

            {open && (
                <div className="rounded-xl border bg-muted/20 p-2.5 space-y-2.5 text-xs">
                    {/* 分类页签 */}
                    <div className="flex flex-wrap gap-1">
                        {FORMULA_CATEGORIES.map((cat) => (
                            <button
                                key={cat.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => setActiveCat(cat.id)}
                                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                                    activeCat === cat.id
                                        ? "bg-background text-foreground shadow-sm border"
                                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                                }`}
                            >
                                {cat.name}
                            </button>
                        ))}
                    </div>

                    {/* 快捷符号按钮组 */}
                    <div className="flex flex-wrap gap-1">
                        {currentCategory.items.map((item) => (
                            <Button
                                key={`${currentCategory.id}-${item.label}`}
                                type="button"
                                variant="outline"
                                size="sm"
                                title={item.title || item.latex}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                    const builderEl = formulaInputRef.current;
                                    if (
                                        builderEl &&
                                        typeof document !== "undefined" &&
                                        document.activeElement === builderEl
                                    ) {
                                        const start = builderEl.selectionStart ?? formulaInput.length;
                                        const end = builderEl.selectionEnd ?? formulaInput.length;
                                        const selected = formulaInput.slice(start, end);
                                        const wrapFn = item.wrapLatex;
                                        const snippet =
                                            start < end && selected.trim() && wrapFn
                                                ? wrapFn(selected)
                                                : item.latex;
                                        const nextVal =
                                            formulaInput.slice(0, start) +
                                            snippet +
                                            formulaInput.slice(end);
                                        const nextPos = start + snippet.length;
                                        setFormulaInput(nextVal);
                                        requestAnimationFrame(() => {
                                            builderEl.focus();
                                            builderEl.setSelectionRange(nextPos, nextPos);
                                        });
                                        return;
                                    }

                                    if (mode === "svg-text") {
                                        const opts: FormulaInsertOptions | undefined =
                                            item.wrapSvgText || item.svgSelectRange
                                                ? {
                                                      ...(item.wrapSvgText
                                                          ? { wrapSelected: item.wrapSvgText }
                                                          : {}),
                                                      ...(item.svgSelectRange
                                                          ? { selectRange: item.svgSelectRange }
                                                          : {}),
                                                  }
                                                : undefined;
                                        onInsert(item.svgText, opts);
                                    } else {
                                        onInsert(
                                            item.latex,
                                            item.wrapLatex
                                                ? { wrapSelected: item.wrapLatex }
                                                : undefined
                                        );
                                    }
                                }}
                                className="h-7 px-2 text-xs font-mono bg-background"
                            >
                                {mode === "svg-text"
                                    ? item.svgButtonLabel ?? item.svgText
                                    : item.label}
                            </Button>
                        ))}
                    </div>

                    {/* 公式构造与实时预览区 */}
                    <div className="rounded-lg border bg-background p-2 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                                <Sparkles className="h-3 w-3 text-indigo-500" />
                                {mode === "latex"
                                    ? "交互公式构造器（支持 KaTeX 实时预览）"
                                    : "LaTeX 表达式转矢量图文本（如 \\frac{1}{2} → ½，\\sqrt{3} → √3）"}
                            </span>
                            {mode === "latex" && (
                                <Button
                                    type="button"
                                    variant={blockMode ? "secondary" : "ghost"}
                                    size="sm"
                                    onClick={() => setBlockMode((prev) => !prev)}
                                    className="h-6 px-2 text-[11px]"
                                >
                                    {blockMode ? "独立公式 $$...$$" : "行内公式 $...$"}
                                </Button>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            <Input
                                ref={formulaInputRef}
                                value={formulaInput}
                                onChange={(e) => setFormulaInput(e.target.value)}
                                placeholder={
                                    mode === "latex"
                                        ? "输入 LaTeX 公式，如 \\frac{a}{b} 或 \\sqrt{x^2+1}"
                                        : "输入 LaTeX，如 \\sqrt{2}、30^\\circ、\\angle ABC"
                                }
                                className="h-7 flex-1 min-w-[160px] font-mono text-xs"
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleInsertFormula();
                                    }
                                }}
                            />
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleInsertFormula}
                                className="h-7 px-2.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                            >
                                {mode === "latex" ? "插入公式" : "转换并插入"}
                            </Button>
                        </div>

                        {mode === "latex" && previewMarkdown && (
                            <div className="rounded border bg-muted/20 px-2.5 py-1.5 text-sm min-h-[32px]">
                                <MarkdownRenderer content={previewMarkdown} />
                            </div>
                        )}
                        {mode === "svg-text" && formulaInput.trim() && (
                            <div className="rounded border bg-muted/20 px-2.5 py-1 text-xs flex items-center gap-2">
                                <span className="text-muted-foreground">转换预览:</span>
                                <span className="font-semibold text-foreground">
                                    {latexToSvgText(formulaInput)}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
