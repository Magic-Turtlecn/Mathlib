"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Axis3d, Plus, Trash2 } from "lucide-react";
import { FormulaEditor, type FormulaInsertOptions } from "@/components/formula-editor";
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
import { fitParabolaFromCanvasPoints } from "@/lib/figure-function-plot";
import {
    computePointAtLengthAndAngle,
    computeSegmentLengthAndAngle,
    createDefaultFigureAxes,
    DEFAULT_FIGURE_HEIGHT,
    DEFAULT_FIGURE_WIDTH,
    type FigureArc,
    type FigureAxes,
    type FigureCircle,
    type FigureCurve,
    type FigureLabel,
    type FigurePoint,
    type FigureSegment,
    type FigureSpec,
} from "@/lib/figure-spec";
import {
    createCurveGroupId,
    removeSelectionFromSpec,
    renamePointInSpec,
    updateAxesInSpec,
} from "./figure-spec-mutations";
import { NumericTextInput } from "./numeric-text-input";
import { DOT_RADIUS_OPTIONS, STROKE_WIDTH_OPTIONS, type FigureSelection } from "./types";

function SizePresetControl({
    label,
    options,
    value,
    defaultValue,
    min,
    max,
    ariaLabel,
    onChange,
}: {
    label: string;
    options: ReadonlyArray<{ value: number; label: string }>;
    value?: number;
    defaultValue: number;
    min: number;
    max: number;
    ariaLabel: string;
    onChange: (next: number) => void;
}) {
    const current = value ?? defaultValue;
    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">{label}</span>
            <div className="inline-flex items-center rounded-md border bg-background p-0.5 gap-0.5">
                {options.map((opt) => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange(opt.value)}
                        className={`rounded px-1.5 py-0.5 text-[11px] font-mono transition-colors ${
                            Math.abs(current - opt.value) < 0.05
                                ? "bg-secondary text-foreground font-semibold"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                        title={opt.label}
                    >
                        {opt.value}
                    </button>
                ))}
            </div>
            <NumericTextInput
                min={min}
                max={max}
                decimals={1}
                value={current}
                onValueChange={onChange}
                aria-label={ariaLabel}
                className="h-7 w-14 px-1.5 font-mono text-xs text-center"
            />
        </div>
    );
}

function StrokeWidthControl({
    value,
    defaultValue = 2,
    ariaLabel,
    onChange,
}: {
    value?: number;
    defaultValue?: number;
    ariaLabel: string;
    onChange: (next: number) => void;
}) {
    return (
        <SizePresetControl
            label="线宽"
            options={STROKE_WIDTH_OPTIONS}
            value={value}
            defaultValue={defaultValue}
            min={0.5}
            max={8}
            ariaLabel={ariaLabel}
            onChange={onChange}
        />
    );
}

interface FigureElementEditorDialogProps {
    target: FigureSelection;
    spec: FigureSpec;
    onClose: () => void;
    onChange: (next: FigureSpec, recordUndo?: boolean) => void;
    onDeleted: () => void;
}

const ELEMENT_TITLES: Record<NonNullable<FigureSelection>["kind"], string> = {
    point: "编辑顶点参数",
    segment: "编辑线段参数",
    circle: "编辑圆参数",
    arc: "编辑圆弧 / 直角标记",
    curve: "编辑曲线参数",
    label: "编辑文本标注",
    axes: "编辑平面直角坐标系",
};

interface EditorBodyProps {
    target: NonNullable<FigureSelection>;
    spec: FigureSpec;
    onClose: () => void;
    onChange: (next: FigureSpec, recordUndo?: boolean) => void;
    onDeleted: () => void;
}

function FigureElementEditorBody({
    target,
    spec,
    onClose,
    onChange,
    onDeleted,
}: EditorBodyProps) {
    const width = spec.width || DEFAULT_FIGURE_WIDTH;
    const height = spec.height || DEFAULT_FIGURE_HEIGHT;
    const pointIds = useMemo(() => spec.points.map((p) => p.id), [spec.points]);
    const pointMap = useMemo(() => new Map(spec.points.map((p) => [p.id, p])), [spec.points]);

    const activePoint: FigurePoint | undefined =
        target.kind === "point" ? spec.points[target.index] : undefined;
    const activeSegment: FigureSegment | undefined =
        target.kind === "segment" ? spec.segments[target.index] : undefined;
    const activeCircle: FigureCircle | undefined =
        target.kind === "circle" ? spec.circles[target.index] : undefined;
    const activeArc: FigureArc | undefined =
        target.kind === "arc" ? spec.arcs[target.index] : undefined;
    const activeCurve: FigureCurve | undefined =
        target.kind === "curve" ? (spec.curves ?? [])[target.index] : undefined;
    const activeLabel: FigureLabel | undefined =
        target.kind === "label" ? spec.labels[target.index] : undefined;
    const activeAxes: FigureAxes | null | undefined =
        target.kind === "axes" ? spec.axes : undefined;

    const [pointNameDraft, setPointNameDraft] = useState(() => {
        if (!activePoint) return "";
        return activePoint.label !== undefined && activePoint.label !== ""
            ? activePoint.label
            : activePoint.id;
    });
    const [segFixedEnd, setSegFixedEnd] = useState<"from" | "to">("from");
    const [segLengthDraft, setSegLengthDraft] = useState(() => {
        if (!activeSegment) return "";
        const p1 = spec.points.find((p) => p.id === activeSegment.from);
        const p2 = spec.points.find((p) => p.id === activeSegment.to);
        if (!p1 || !p2) return "";
        return String(Math.round(computeSegmentLengthAndAngle(p1, p2).length * 10) / 10);
    });
    const [segAngleDraft, setSegAngleDraft] = useState(() => {
        if (!activeSegment) return "";
        const p1 = spec.points.find((p) => p.id === activeSegment.from);
        const p2 = spec.points.find((p) => p.id === activeSegment.to);
        if (!p1 || !p2) return "";
        return String(Math.round(computeSegmentLengthAndAngle(p1, p2).angleDeg * 10) / 10);
    });

    const pointNameInputRef = useRef<HTMLInputElement | null>(null);
    const labelTextInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (target.kind === "point") {
            const raf = requestAnimationFrame(() => {
                pointNameInputRef.current?.focus();
                pointNameInputRef.current?.select();
            });
            return () => cancelAnimationFrame(raf);
        }
        if (target.kind === "label") {
            const raf = requestAnimationFrame(() => {
                labelTextInputRef.current?.focus();
                labelTextInputRef.current?.select();
            });
            return () => cancelAnimationFrame(raf);
        }
    }, [target.kind]);

    const segMetrics = useMemo(() => {
        if (!activeSegment) return null;
        const pFrom = pointMap.get(activeSegment.from);
        const pTo = pointMap.get(activeSegment.to);
        if (!pFrom || !pTo) return null;
        const fixedPt = segFixedEnd === "from" ? pFrom : pTo;
        const movingPt = segFixedEnd === "from" ? pTo : pFrom;
        return computeSegmentLengthAndAngle(fixedPt, movingPt);
    }, [activeSegment, pointMap, segFixedEnd]);

    const handleSwitchSegFixedEnd = (nextFixed: "from" | "to") => {
        setSegFixedEnd(nextFixed);
        if (!activeSegment) return;
        const pFrom = pointMap.get(activeSegment.from);
        const pTo = pointMap.get(activeSegment.to);
        if (!pFrom || !pTo) return;
        const m = computeSegmentLengthAndAngle(
            nextFixed === "from" ? pFrom : pTo,
            nextFixed === "from" ? pTo : pFrom
        );
        setSegLengthDraft(String(Math.round(m.length * 10) / 10));
        setSegAngleDraft(String(Math.round(m.angleDeg * 10) / 10));
    };

    const handleDelete = () => {
        onChange(removeSelectionFromSpec(spec, target), true);
        onDeleted();
        onClose();
    };

    const updatePoint = (fields: Partial<FigurePoint>) => {
        if (target.kind !== "point") return;
        const nextPoints = spec.points.map((p, i) => (i === target.index ? { ...p, ...fields } : p));
        onChange({ ...spec, points: nextPoints }, true);
    };

    const updateSegment = (fields: Partial<FigureSegment>) => {
        if (target.kind !== "segment") return;
        const nextSegments = spec.segments.map((s, i) => (i === target.index ? { ...s, ...fields } : s));
        onChange({ ...spec, segments: nextSegments }, true);
    };

    const applySegmentLengthAngle = () => {
        if (!activeSegment) return;
        const len = Number(segLengthDraft);
        const ang = Number(segAngleDraft);
        if (!Number.isFinite(len) || len <= 0 || !Number.isFinite(ang)) return;
        const fixedId = segFixedEnd === "from" ? activeSegment.from : activeSegment.to;
        const movingId = segFixedEnd === "from" ? activeSegment.to : activeSegment.from;
        const origin = pointMap.get(fixedId);
        if (!origin) return;
        const nextPos = computePointAtLengthAndAngle(origin, len, ang);
        const nextPoints = spec.points.map((p) =>
            p.id === movingId ? { ...p, x: nextPos.x, y: nextPos.y } : p
        );
        onChange({ ...spec, points: nextPoints }, true);
    };

    const updateCircle = (fields: Partial<FigureCircle>) => {
        if (target.kind !== "circle") return;
        const nextCircles = spec.circles.map((c, i) => (i === target.index ? { ...c, ...fields } : c));
        onChange({ ...spec, circles: nextCircles }, true);
    };

    const updateArc = (fields: Partial<FigureArc>) => {
        if (target.kind !== "arc") return;
        const nextArcs = spec.arcs.map((a, i) => (i === target.index ? { ...a, ...fields } : a));
        onChange({ ...spec, arcs: nextArcs }, true);
    };

    const updateCurve = (fields: Partial<FigureCurve>) => {
        if (target.kind !== "curve") return;
        const nextCurves = (spec.curves ?? []).map((cv, i) =>
            i === target.index ? { ...cv, ...fields } : cv
        );
        onChange({ ...spec, curves: nextCurves }, true);
    };

    const updateLabel = (fields: Partial<FigureLabel>) => {
        if (target.kind !== "label") return;
        const nextLabels = spec.labels.map((l, i) => (i === target.index ? { ...l, ...fields } : l));
        onChange({ ...spec, labels: nextLabels }, true);
    };

    const updateAxes = (fields: Partial<FigureAxes>) => {
        if (!spec.axes) return;
        onChange(updateAxesInSpec(spec, { ...spec.axes, ...fields }), true);
    };

    const handleInsertSymbolToLabel = (snippet: string, options?: FormulaInsertOptions) => {
        if (target.kind !== "label" || !activeLabel) return;
        const input = labelTextInputRef.current;
        const curText = activeLabel.text;
        if (input && typeof input.selectionStart === "number" && typeof input.selectionEnd === "number") {
            const start = input.selectionStart;
            const end = input.selectionEnd;
            const selected = start < end ? curText.slice(start, end) : "";
            const inserted =
                selected.trim() && options?.wrapSelected ? options.wrapSelected(selected) : snippet;
            updateLabel({ text: curText.slice(0, start) + inserted + curText.slice(end) });
            const nextPos = start + inserted.length;
            requestAnimationFrame(() => {
                input.focus();
                input.setSelectionRange(nextPos, nextPos);
            });
        } else {
            updateLabel({ text: curText + snippet });
        }
    };

    return (
        <>
            <DialogHeader className="space-y-1">
                <DialogTitle className="text-base font-semibold">
                    {ELEMENT_TITLES[target.kind]}
                </DialogTitle>
                <DialogDescription className="text-xs">
                    修改下方参数后画布实时更新，按 Enter 或点击完成即可。
                </DialogDescription>
            </DialogHeader>

            {/* 点参数 */}
            {target.kind === "point" && activePoint && (
                <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">点名</span>
                            <Input
                                ref={pointNameInputRef}
                                value={pointNameDraft}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setPointNameDraft(val);
                                    if (val.trim()) {
                                        const renamed = renamePointInSpec(spec, target.index, val);
                                        if (renamed) onChange(renamed, true);
                                    }
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") onClose();
                                }}
                                aria-label="编辑点名称"
                                className="h-8 text-center font-bold text-sm"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">X 坐标</span>
                            <NumericTextInput
                                decimals={1}
                                value={activePoint.x}
                                onValueChange={(x) => updatePoint({ x })}
                                aria-label="编辑点 X 坐标"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">Y 坐标</span>
                            <NumericTextInput
                                decimals={1}
                                value={activePoint.y}
                                onValueChange={(y) => updatePoint({ y })}
                                aria-label="编辑点 Y 坐标"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                            type="button"
                            variant={activePoint.showDot ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => updatePoint({ showDot: !activePoint.showDot })}
                            className="h-8 text-xs"
                        >
                            {activePoint.showDot ? "● 显示黑点" : "○ 隐藏黑点"}
                        </Button>
                        <Button
                            type="button"
                            variant={activePoint.label !== "" ? "secondary" : "outline"}
                            size="sm"
                            onClick={() =>
                                updatePoint({ label: activePoint.label === "" ? undefined : "" })
                            }
                            className="h-8 text-xs"
                        >
                            {activePoint.label !== "" ? "显示点名" : "隐藏点名"}
                        </Button>
                    </div>

                    <SizePresetControl
                        label="点大小"
                        options={DOT_RADIUS_OPTIONS}
                        value={activePoint.dotRadius}
                        defaultValue={2.8}
                        min={0.8}
                        max={8}
                        ariaLabel="点大小"
                        onChange={(dotRadius) => updatePoint({ showDot: true, dotRadius })}
                    />
                </div>
            )}

            {/* 线段参数 */}
            {target.kind === "segment" && activeSegment && (
                <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5">
                            <span className="text-[11px] text-muted-foreground">起点</span>
                            <select
                                value={activeSegment.from}
                                onChange={(e) => updateSegment({ from: e.target.value })}
                                aria-label="线段起点"
                                className="h-8 rounded-md border bg-background px-2 text-xs font-semibold"
                            >
                                {pointIds.map((pid) => (
                                    <option key={pid} value={pid}>{pid}</option>
                                ))}
                            </select>
                        </label>
                        <span className="text-muted-foreground">→</span>
                        <label className="flex items-center gap-1.5">
                            <span className="text-[11px] text-muted-foreground">终点</span>
                            <select
                                value={activeSegment.to}
                                onChange={(e) => updateSegment({ to: e.target.value })}
                                aria-label="线段终点"
                                className="h-8 rounded-md border bg-background px-2 text-xs font-semibold"
                            >
                                {pointIds.map((pid) => (
                                    <option key={pid} value={pid}>{pid}</option>
                                ))}
                            </select>
                        </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant={activeSegment.style === "dashed" ? "secondary" : "outline"}
                            size="sm"
                            onClick={() =>
                                updateSegment({
                                    style: activeSegment.style === "dashed" ? "solid" : "dashed",
                                })
                            }
                            className="h-8 text-xs"
                        >
                            {activeSegment.style === "dashed" ? "虚线" : "实线"}
                        </Button>
                        <Button
                            type="button"
                            variant={activeSegment.arrow ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => updateSegment({ arrow: !activeSegment.arrow })}
                            className="h-8 text-xs"
                        >
                            {activeSegment.arrow ? "↗ 有箭头" : "无箭头"}
                        </Button>
                    </div>

                    <StrokeWidthControl
                        value={activeSegment.strokeWidth}
                        defaultValue={2}
                        ariaLabel="线段线宽"
                        onChange={(strokeWidth) => updateSegment({ strokeWidth })}
                    />

                    {segMetrics && (
                        <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                <span>精确调整长度与倾角</span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        handleSwitchSegFixedEnd(segFixedEnd === "from" ? "to" : "from")
                                    }
                                    className="text-emerald-600 hover:underline font-medium"
                                >
                                    固定 {segFixedEnd === "from" ? activeSegment.from : activeSegment.to}，移动{" "}
                                    {segFixedEnd === "from" ? activeSegment.to : activeSegment.from}（切换）
                                </button>
                            </div>
                            <div className="flex items-center gap-2">
                                <label className="flex-1 space-y-1">
                                    <span className="text-[11px] text-muted-foreground">长度 (px)</span>
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={segLengthDraft}
                                        onChange={(e) => setSegLengthDraft(e.target.value)}
                                        aria-label="线段目标长度"
                                        className="h-8 font-mono text-xs"
                                    />
                                </label>
                                <label className="flex-1 space-y-1">
                                    <span className="text-[11px] text-muted-foreground">倾角 (°)</span>
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={segAngleDraft}
                                        onChange={(e) => setSegAngleDraft(e.target.value)}
                                        aria-label="线段目标角度"
                                        className="h-8 font-mono text-xs"
                                    />
                                </label>
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={applySegmentLengthAngle}
                                    className="h-8 mt-5 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                    应用
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* 圆参数 */}
            {target.kind === "circle" && activeCircle && (
                <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">圆心绑定顶点</span>
                            <select
                                value={activeCircle.center || ""}
                                onChange={(e) =>
                                    updateCircle({ center: e.target.value || undefined })
                                }
                                aria-label="圆心顶点"
                                className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                            >
                                <option value="">手动坐标</option>
                                {pointIds.map((pid) => (
                                    <option key={pid} value={pid}>顶点 {pid}</option>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">半径 R (px)</span>
                            <NumericTextInput
                                min={1}
                                decimals={1}
                                value={activeCircle.r ?? 50}
                                onValueChange={(r) => updateCircle({ r, through: undefined })}
                                aria-label="圆半径"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    {!activeCircle.center && (
                        <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 X</span>
                                <NumericTextInput
                                    decimals={1}
                                    value={activeCircle.cx ?? width / 2}
                                    onValueChange={(cx) => updateCircle({ cx })}
                                    className="h-8 font-mono text-xs"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 Y</span>
                                <NumericTextInput
                                    decimals={1}
                                    value={activeCircle.cy ?? height / 2}
                                    onValueChange={(cy) => updateCircle({ cy })}
                                    className="h-8 font-mono text-xs"
                                />
                            </label>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                            type="button"
                            variant={activeCircle.style === "dashed" ? "secondary" : "outline"}
                            size="sm"
                            onClick={() =>
                                updateCircle({
                                    style: activeCircle.style === "dashed" ? "solid" : "dashed",
                                })
                            }
                            className="h-8 text-xs"
                        >
                            {activeCircle.style === "dashed" ? "虚线" : "实线"}
                        </Button>
                        <Button
                            type="button"
                            variant={activeCircle.fill === "light" ? "secondary" : "outline"}
                            size="sm"
                            onClick={() =>
                                updateCircle({
                                    fill: activeCircle.fill === "light" ? "none" : "light",
                                })
                            }
                            className="h-8 text-xs"
                        >
                            {activeCircle.fill === "light" ? "浅灰填充" : "无填充"}
                        </Button>
                    </div>

                    <StrokeWidthControl
                        value={activeCircle.strokeWidth}
                        defaultValue={2}
                        ariaLabel="圆线宽"
                        onChange={(strokeWidth) => updateCircle({ strokeWidth })}
                    />
                </div>
            )}

            {/* 圆弧与直角标记参数 */}
            {target.kind === "arc" && activeArc && (
                <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">顶点 / 圆心</span>
                            <select
                                value={activeArc.center || ""}
                                onChange={(e) => updateArc({ center: e.target.value || undefined })}
                                aria-label="弧圆心"
                                className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                            >
                                <option value="">手动坐标</option>
                                {pointIds.map((pid) => (
                                    <option key={pid} value={pid}>顶点 {pid}</option>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">
                                {activeArc.rightAngle ? "直角边长 (px)" : "圆弧半径 (px)"}
                            </span>
                            <NumericTextInput
                                min={1}
                                decimals={1}
                                value={activeArc.r ?? 20}
                                onValueChange={(r) => updateArc({ r })}
                                aria-label="圆弧半径"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    {!activeArc.center && (
                        <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 X</span>
                                <NumericTextInput
                                    decimals={1}
                                    value={activeArc.cx ?? width / 2}
                                    onValueChange={(cx) => updateArc({ cx })}
                                    className="h-8 font-mono text-xs"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 Y</span>
                                <NumericTextInput
                                    decimals={1}
                                    value={activeArc.cy ?? height / 2}
                                    onValueChange={(cy) => updateArc({ cy })}
                                    className="h-8 font-mono text-xs"
                                />
                            </label>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">起始角 (°)</span>
                            <NumericTextInput
                                decimals={1}
                                value={activeArc.startAngle}
                                onValueChange={(startAngle) => updateArc({ startAngle })}
                                aria-label="弧起始角"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">结束角 (°)</span>
                            <NumericTextInput
                                decimals={1}
                                value={activeArc.endAngle}
                                onValueChange={(endAngle) => updateArc({ endAngle })}
                                aria-label="弧结束角"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                            type="button"
                            variant={activeArc.rightAngle ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => updateArc({ rightAngle: !activeArc.rightAngle })}
                            className="h-8 text-xs"
                        >
                            {activeArc.rightAngle ? "直角标记 ┐" : "普通圆弧"}
                        </Button>
                        {!activeArc.rightAngle && (
                            <Button
                                type="button"
                                variant={activeArc.style === "dashed" ? "secondary" : "outline"}
                                size="sm"
                                onClick={() =>
                                    updateArc({
                                        style: activeArc.style === "dashed" ? "solid" : "dashed",
                                    })
                                }
                                className="h-8 text-xs"
                            >
                                {activeArc.style === "dashed" ? "虚线" : "实线"}
                            </Button>
                        )}
                    </div>

                    <StrokeWidthControl
                        value={activeArc.strokeWidth}
                        defaultValue={activeArc.rightAngle ? 1.6 : 2}
                        ariaLabel="圆弧线宽"
                        onChange={(strokeWidth) => updateArc({ strokeWidth })}
                    />
                </div>
            )}

            {/* 曲线参数 */}
            {target.kind === "curve" && activeCurve && (
                <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                updateCurve({
                                    mode: activeCurve.mode === "quadratic" ? "smooth" : "quadratic",
                                })
                            }
                            className="h-8 text-xs"
                        >
                            {activeCurve.mode === "quadratic" ? "二次贝塞尔" : "平滑穿过"}
                        </Button>
                        <Button
                            type="button"
                            variant={activeCurve.style === "dashed" ? "secondary" : "outline"}
                            size="sm"
                            onClick={() =>
                                updateCurve({
                                    style: activeCurve.style === "dashed" ? "solid" : "dashed",
                                })
                            }
                            className="h-8 text-xs"
                        >
                            {activeCurve.style === "dashed" ? "虚线" : "实线"}
                        </Button>
                        <Button
                            type="button"
                            variant={activeCurve.arrow ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => updateCurve({ arrow: !activeCurve.arrow })}
                            className="h-8 text-xs"
                        >
                            {activeCurve.arrow ? "↗ 箭头" : "无箭头"}
                        </Button>
                        {spec.axes && activeCurve.points.length >= 3 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    if (!spec.axes) return;
                                    const fit = fitParabolaFromCanvasPoints(
                                        activeCurve.points,
                                        spec.axes,
                                        activeCurve.style ?? "solid"
                                    );
                                    if (!fit.ok || fit.curves.length === 0) return;
                                    const groupId = activeCurve.groupId || createCurveGroupId();
                                    const groupedFitCurves = fit.curves.map((cv) => ({
                                        ...cv,
                                        groupId,
                                        formula: fit.formulaText,
                                    }));
                                    const currentCurves = [...(spec.curves ?? [])];
                                    currentCurves.splice(target.index, 1, ...groupedFitCurves);
                                    const nextLabels =
                                        fit.suggestedLabel &&
                                        !spec.labels.some((l) => l.text === fit.suggestedLabel!.text)
                                            ? [...spec.labels, { ...fit.suggestedLabel, groupId }]
                                            : spec.labels;
                                    onChange({ ...spec, curves: currentCurves, labels: nextLabels }, true);
                                    onClose();
                                }}
                                className="h-8 text-xs border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                            >
                                拟合抛物线并标注
                            </Button>
                        )}
                    </div>

                    <StrokeWidthControl
                        value={activeCurve.strokeWidth}
                        defaultValue={2}
                        ariaLabel="曲线线宽"
                        onChange={(strokeWidth) => updateCurve({ strokeWidth })}
                    />

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] text-muted-foreground">经过点 / 控制点</span>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    const last = activeCurve.points[activeCurve.points.length - 1];
                                    if (!last) return;
                                    updateCurve({
                                        points: [
                                            ...activeCurve.points,
                                            {
                                                x: Math.round(last.x + 30),
                                                y: last.y,
                                            },
                                        ],
                                    });
                                }}
                                className="h-7 px-2 text-xs gap-1"
                            >
                                <Plus className="h-3 w-3" />
                                加节点
                            </Button>
                        </div>
                        <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                            {activeCurve.points.map((cpt, pIdx) => (
                                <div key={`edit-cpt-${pIdx}`} className="flex items-center gap-2 rounded-md border bg-muted/20 px-2 py-1">
                                    <span className="font-mono text-[11px] text-muted-foreground w-6">P{pIdx + 1}</span>
                                    <NumericTextInput
                                        decimals={1}
                                        value={cpt.x}
                                        onValueChange={(x) => {
                                            const nextPts = activeCurve.points.map((p, i) =>
                                                i === pIdx ? { ...p, x } : p
                                            );
                                            updateCurve({ points: nextPts });
                                        }}
                                        className="h-7 font-mono text-xs"
                                    />
                                    <NumericTextInput
                                        decimals={1}
                                        value={cpt.y}
                                        onValueChange={(y) => {
                                            const nextPts = activeCurve.points.map((p, i) =>
                                                i === pIdx ? { ...p, y } : p
                                            );
                                            updateCurve({ points: nextPts });
                                        }}
                                        className="h-7 font-mono text-xs"
                                    />
                                    {activeCurve.points.length > 2 && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() =>
                                                updateCurve({
                                                    points: activeCurve.points.filter((_, i) => i !== pIdx),
                                                })
                                            }
                                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                            aria-label={`删除控制点 P${pIdx + 1}`}
                                        >
                                            ×
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* 文本标注参数 */}
            {target.kind === "label" && activeLabel && (
                <div className="space-y-3 text-xs">
                    <label className="space-y-1 block">
                        <span className="text-[11px] text-muted-foreground">文本内容</span>
                        <Input
                            ref={labelTextInputRef}
                            value={activeLabel.text}
                            onChange={(e) => updateLabel({ text: e.target.value })}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") onClose();
                            }}
                            placeholder="例如 60°、∠A = 45°"
                            aria-label="文本标注内容"
                            className="h-8 text-sm"
                        />
                    </label>

                    <FormulaEditor
                        mode="svg-text"
                        onInsert={handleInsertSymbolToLabel}
                        triggerLabel="插入数学符号 / 公式转标注"
                    />

                    <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">X 坐标</span>
                            <NumericTextInput
                                decimals={1}
                                value={activeLabel.x}
                                onValueChange={(x) => updateLabel({ x })}
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">Y 坐标</span>
                            <NumericTextInput
                                decimals={1}
                                value={activeLabel.y}
                                onValueChange={(y) => updateLabel({ y })}
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">字号</span>
                            <NumericTextInput
                                min={8}
                                max={36}
                                integer
                                value={activeLabel.fontSize || 14}
                                onValueChange={(fontSize) => updateLabel({ fontSize })}
                                aria-label="文本字号"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground mr-1">对齐</span>
                        {(["start", "middle", "end"] as const).map((anchor) => (
                            <Button
                                key={anchor}
                                type="button"
                                variant={(activeLabel.anchor || "middle") === anchor ? "secondary" : "outline"}
                                size="sm"
                                onClick={() => updateLabel({ anchor })}
                                className="h-7 px-2.5 text-xs"
                            >
                                {anchor === "start" ? "左对齐" : anchor === "middle" ? "居中" : "右对齐"}
                            </Button>
                        ))}
                    </div>
                </div>
            )}

            {/* 坐标系参数 */}
            {target.kind === "axes" && activeAxes && (
                <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                const nextAxes = createDefaultFigureAxes(width, height, "full");
                                onChange(updateAxesInSpec(spec, nextAxes), true);
                            }}
                            className="h-7 text-xs gap-1"
                        >
                            <Axis3d className="h-3 w-3" />
                            重置四象限
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                const nextAxes = createDefaultFigureAxes(width, height, "first-quadrant");
                                onChange(updateAxesInSpec(spec, nextAxes), true);
                            }}
                            className="h-7 text-xs"
                        >
                            第一象限
                        </Button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">原点 X</span>
                            <NumericTextInput
                                decimals={1}
                                value={activeAxes.originX}
                                onValueChange={(originX) => updateAxes({ originX })}
                                aria-label="坐标系原点 X"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">原点 Y</span>
                            <NumericTextInput
                                decimals={1}
                                value={activeAxes.originY}
                                onValueChange={(originY) => updateAxes({ originY })}
                                aria-label="坐标系原点 Y"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">步长 (px)</span>
                            <NumericTextInput
                                min={8}
                                max={80}
                                decimals={1}
                                value={activeAxes.step ?? 20}
                                onValueChange={(step) => updateAxes({ step })}
                                onEnterCommit={onClose}
                                aria-label="坐标系步长"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">X 刻度范围</span>
                            <div className="flex items-center gap-1">
                                <NumericTextInput
                                    max={0}
                                    integer
                                    value={activeAxes.xMin}
                                    onValueChange={(xMin) => updateAxes({ xMin })}
                                    onEnterCommit={onClose}
                                    aria-label="X 轴最小值"
                                    className="h-8 font-mono text-xs"
                                />
                                <span>~</span>
                                <NumericTextInput
                                    min={1}
                                    integer
                                    value={activeAxes.xMax}
                                    onValueChange={(xMax) => updateAxes({ xMax })}
                                    onEnterCommit={onClose}
                                    aria-label="X 轴最大值"
                                    className="h-8 font-mono text-xs"
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">Y 刻度范围</span>
                            <div className="flex items-center gap-1">
                                <NumericTextInput
                                    max={0}
                                    integer
                                    value={activeAxes.yMin}
                                    onValueChange={(yMin) => updateAxes({ yMin })}
                                    onEnterCommit={onClose}
                                    aria-label="Y 轴最小值"
                                    className="h-8 font-mono text-xs"
                                />
                                <span>~</span>
                                <NumericTextInput
                                    min={1}
                                    integer
                                    value={activeAxes.yMax}
                                    onValueChange={(yMax) => updateAxes({ yMax })}
                                    onEnterCommit={onClose}
                                    aria-label="Y 轴最大值"
                                    className="h-8 font-mono text-xs"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">X 轴名</span>
                            <Input
                                value={activeAxes.xLabel ?? "x"}
                                onChange={(e) => updateAxes({ xLabel: e.target.value })}
                                className="h-8 text-center text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">Y 轴名</span>
                            <Input
                                value={activeAxes.yLabel ?? "y"}
                                onChange={(e) => updateAxes({ yLabel: e.target.value })}
                                className="h-8 text-center text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">原点名</span>
                            <Input
                                value={activeAxes.originLabel ?? "O"}
                                onChange={(e) => updateAxes({ originLabel: e.target.value })}
                                className="h-8 text-center text-xs"
                            />
                        </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox
                                checked={activeAxes.showTicks !== false}
                                onCheckedChange={(v) => updateAxes({ showTicks: Boolean(v) })}
                            />
                            <span>刻度线</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox
                                checked={activeAxes.showTickLabels !== false}
                                onCheckedChange={(v) => updateAxes({ showTickLabels: Boolean(v) })}
                            />
                            <span>刻度数字</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox
                                checked={activeAxes.showGrid === true}
                                onCheckedChange={(v) => updateAxes({ showGrid: Boolean(v) })}
                            />
                            <span>单位网格</span>
                        </label>
                    </div>
                </div>
            )}

            <DialogFooter className="flex-row items-center justify-between sm:justify-between gap-2 pt-2 border-t">
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleDelete}
                    className="h-8 px-2.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除{target.kind === "axes" ? "坐标系" : ""}
                </Button>
                <Button
                    type="button"
                    size="sm"
                    onClick={onClose}
                    className="h-8 px-4 text-xs"
                >
                    完成
                </Button>
            </DialogFooter>
        </>
    );
}

/**
 * 双击画布内任意图元时弹出的参数编辑弹窗：
 * 按当前图元类型呈现对应参数，替代复杂的右侧多列表面板。
 */
export function FigureElementEditorDialog({
    target,
    spec,
    onClose,
    onChange,
    onDeleted,
}: FigureElementEditorDialogProps) {
    const targetKey = target
        ? target.kind === "axes"
            ? "axes"
            : `${target.kind}-${target.index}`
        : "none";

    return (
        <Dialog open={Boolean(target)} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
            <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 gap-4">
                {target && (
                    <FigureElementEditorBody
                        key={targetKey}
                        target={target}
                        spec={spec}
                        onClose={onClose}
                        onChange={onChange}
                        onDeleted={onDeleted}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}
