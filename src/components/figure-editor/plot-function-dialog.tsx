"use client";

import { useMemo, useState } from "react";
import { FunctionSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { buildFunctionPlotFromFormula } from "@/lib/figure-function-plot";
import {
    createDefaultFigureAxes,
    DEFAULT_FIGURE_HEIGHT,
    DEFAULT_FIGURE_WIDTH,
    type FigureSpec,
} from "@/lib/figure-spec";
import { createCurveGroupId } from "./figure-spec-mutations";

interface PlotFunctionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    spec: FigureSpec;
    defaultStyle?: "solid" | "dashed";
    defaultStrokeWidth?: number;
    onApply: (nextSpec: FigureSpec, selectCurveIndex: number) => void;
}

const FORMULA_PRESETS = [
    { label: "y = x² - 2x", expr: "y = x^2 - 2x" },
    { label: "y = -x² + 2x + 3", expr: "y = -x^2 + 2x + 3" },
    { label: "y = 2x + 1", expr: "y = 2x + 1" },
    { label: "y = 6/x", expr: "y = 6/x" },
    { label: "y = |x - 1|", expr: "y = abs(x - 1)" },
];

/**
 * 函数解析式绘图弹窗：支持输入二次函数、一次函数、反比例函数及绝对值/根式表达式，
 * 自动在当前（或默认）坐标系可视范围内生成矢量曲线与可选公式文本标注。
 */
export function PlotFunctionDialog({
    open,
    onOpenChange,
    spec,
    defaultStyle = "solid",
    defaultStrokeWidth = 2,
    onApply,
}: PlotFunctionDialogProps) {
    const [formula, setFormula] = useState("y = x^2 - 2x");
    const [style, setStyle] = useState<"solid" | "dashed">(defaultStyle);
    const [autoLabel, setAutoLabel] = useState(true);
    const [customLabel, setCustomLabel] = useState("");

    const width = spec.width || DEFAULT_FIGURE_WIDTH;
    const height = spec.height || DEFAULT_FIGURE_HEIGHT;
    const effectiveAxes = useMemo(
        () => spec.axes ?? createDefaultFigureAxes(width, height, "full"),
        [spec.axes, width, height]
    );

    const preview = useMemo(
        () => buildFunctionPlotFromFormula(formula, effectiveAxes, style),
        [formula, effectiveAxes, style]
    );

    const handleSubmit = () => {
        if (!preview.ok) return;
        const existingCurves = spec.curves ?? [];
        const groupId = createCurveGroupId();
        const styledCurves = preview.curves.map((cv) => ({
            ...cv,
            groupId,
            formula: formula.trim(),
            ...(defaultStrokeWidth !== 2 ? { strokeWidth: defaultStrokeWidth } : {}),
        }));
        const nextCurves = [...existingCurves, ...styledCurves];
        const labelText = customLabel.trim() || preview.formulaText;
        const nextLabels =
            autoLabel && preview.suggestedLabel
                ? [...spec.labels, { ...preview.suggestedLabel, text: labelText, groupId }]
                : spec.labels;

        onApply(
            {
                ...spec,
                axes: spec.axes ?? effectiveAxes,
                curves: nextCurves,
                labels: nextLabels,
            },
            existingCurves.length
        );
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 gap-4">
                <DialogHeader className="space-y-1">
                    <DialogTitle className="text-base font-semibold flex items-center gap-2">
                        <FunctionSquare className="h-4 w-4 text-emerald-600" />
                        输入函数解析式绘图
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        支持二次函数（如 <code className="font-mono">y = x^2 - 2x</code>）、一次函数、反比例函数（如 <code className="font-mono">y = 6/x</code>）与 <code className="font-mono">abs() / sqrt()</code>。
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 text-xs">
                    <div className="space-y-1.5">
                        <span className="text-[11px] text-muted-foreground">函数表达式</span>
                        <Input
                            value={formula}
                            onChange={(e) => setFormula(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && preview.ok) {
                                    e.preventDefault();
                                    handleSubmit();
                                }
                            }}
                            placeholder="例如 y = x^2 - 2x 或 y = 6/x"
                            aria-label="函数解析式"
                            className="h-9 font-mono text-sm"
                        />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                        {FORMULA_PRESETS.map((preset) => (
                            <Button
                                key={preset.expr}
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setFormula(preset.expr)}
                                className="h-6 px-2 text-[11px] font-mono"
                            >
                                {preset.label}
                            </Button>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox
                                checked={autoLabel}
                                onCheckedChange={(v) => setAutoLabel(Boolean(v))}
                            />
                            <span>自动添加解析式标注</span>
                        </label>
                        <Button
                            type="button"
                            variant={style === "dashed" ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => setStyle((prev) => (prev === "solid" ? "dashed" : "solid"))}
                            className="h-7 px-2.5 text-xs"
                        >
                            {style === "dashed" ? "虚线" : "实线"}
                        </Button>
                    </div>

                    {autoLabel && (
                        <label className="space-y-1 block">
                            <span className="text-[11px] text-muted-foreground">
                                自定义标注文本（留空则使用默认格式化结果）
                            </span>
                            <Input
                                value={customLabel}
                                onChange={(e) => setCustomLabel(e.target.value)}
                                placeholder={preview.ok ? preview.formulaText : "y = ..."}
                                aria-label="函数标注文本"
                                className="h-8 text-xs"
                            />
                        </label>
                    )}

                    <div
                        className={`rounded-lg border px-3 py-2 text-[11px] ${
                            preview.ok
                                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                                : "bg-destructive/10 border-destructive/30 text-destructive"
                        }`}
                    >
                        {preview.ok ? (
                            <span>
                                将绘制：<strong>{preview.formulaText}</strong>（
                                {preview.kind === "quadratic"
                                    ? "精确二次贝塞尔抛物线"
                                    : preview.kind === "linear"
                                    ? "直线"
                                    : `平滑曲线 · ${preview.curves.length} 支`}
                                ）{!spec.axes ? "；将同时自动放置四象限坐标系" : ""}
                            </span>
                        ) : (
                            <span>{preview.error}</span>
                        )}
                    </div>
                </div>

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onOpenChange(false)}
                    >
                        取消
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        disabled={!preview.ok}
                        onClick={handleSubmit}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                        生成函数图像
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
