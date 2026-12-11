"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Axis3d, Plus, Trash2 } from "lucide-react";
import { FormulaEditor } from "@/components/formula-editor";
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
import { removeSelectionFromSpec, renamePointInSpec } from "./figure-spec-mutations";
import type { FigureSelection } from "./types";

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
    const [axesStepDraft, setAxesStepDraft] = useState(() =>
        String(Math.round(activeAxes?.step ?? 20))
    );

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
        onChange({ ...spec, axes: { ...spec.axes, ...fields } }, true);
    };

    const commitAxesStepDraft = (rawValue: string) => {
        if (!activeAxes) return;
        const parsed = Number(rawValue);
        if (rawValue.trim() === "" || !Number.isFinite(parsed)) {
            setAxesStepDraft(String(Math.round(activeAxes.step ?? 20)));
            return;
        }
        const clamped = Math.max(8, Math.min(80, Math.round(parsed * 10) / 10));
        setAxesStepDraft(String(clamped));
        if (clamped !== (activeAxes.step ?? 20)) {
            updateAxes({ step: clamped });
        }
    };

    const handleInsertSymbolToLabel = (snippet: string) => {
        if (target.kind !== "label" || !activeLabel) return;
        const input = labelTextInputRef.current;
        const curText = activeLabel.text;
        if (input && typeof input.selectionStart === "number" && typeof input.selectionEnd === "number") {
            const start = input.selectionStart;
            const end = input.selectionEnd;
            updateLabel({ text: curText.slice(0, start) + snippet + curText.slice(end) });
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
                            <Input
                                type="number"
                                value={Math.round(activePoint.x * 10) / 10}
                                onChange={(e) => updatePoint({ x: Number(e.target.value) || 0 })}
                                aria-label="编辑点 X 坐标"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">Y 坐标</span>
                            <Input
                                type="number"
                                value={Math.round(activePoint.y * 10) / 10}
                                onChange={(e) => updatePoint({ y: Number(e.target.value) || 0 })}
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
                        <label className="flex items-center gap-1.5 ml-auto">
                            <span className="text-[11px] text-muted-foreground">线宽</span>
                            <Input
                                type="number"
                                min={1}
                                max={6}
                                step={0.5}
                                value={activeSegment.strokeWidth ?? 2}
                                onChange={(e) =>
                                    updateSegment({
                                        strokeWidth: Math.max(1, Math.min(6, Number(e.target.value) || 2)),
                                    })
                                }
                                aria-label="线段线宽"
                                className="h-8 w-16 font-mono text-xs"
                            />
                        </label>
                    </div>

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
                                        type="number"
                                        min={1}
                                        value={segLengthDraft}
                                        onChange={(e) => setSegLengthDraft(e.target.value)}
                                        aria-label="线段目标长度"
                                        className="h-8 font-mono text-xs"
                                    />
                                </label>
                                <label className="flex-1 space-y-1">
                                    <span className="text-[11px] text-muted-foreground">倾角 (°)</span>
                                    <Input
                                        type="number"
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
                            <Input
                                type="number"
                                min={1}
                                value={Math.round((activeCircle.r ?? 50) * 10) / 10}
                                onChange={(e) =>
                                    updateCircle({
                                        r: Math.max(1, Number(e.target.value) || 1),
                                        through: undefined,
                                    })
                                }
                                aria-label="圆半径"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    {!activeCircle.center && (
                        <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 X</span>
                                <Input
                                    type="number"
                                    value={Math.round(activeCircle.cx ?? width / 2)}
                                    onChange={(e) => updateCircle({ cx: Number(e.target.value) || 0 })}
                                    className="h-8 font-mono text-xs"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 Y</span>
                                <Input
                                    type="number"
                                    value={Math.round(activeCircle.cy ?? height / 2)}
                                    onChange={(e) => updateCircle({ cy: Number(e.target.value) || 0 })}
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
                            <Input
                                type="number"
                                min={1}
                                value={Math.round((activeArc.r ?? 20) * 10) / 10}
                                onChange={(e) =>
                                    updateArc({ r: Math.max(1, Number(e.target.value) || 1) })
                                }
                                aria-label="圆弧半径"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    {!activeArc.center && (
                        <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 X</span>
                                <Input
                                    type="number"
                                    value={Math.round(activeArc.cx ?? width / 2)}
                                    onChange={(e) => updateArc({ cx: Number(e.target.value) || 0 })}
                                    className="h-8 font-mono text-xs"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">圆心 Y</span>
                                <Input
                                    type="number"
                                    value={Math.round(activeArc.cy ?? height / 2)}
                                    onChange={(e) => updateArc({ cy: Number(e.target.value) || 0 })}
                                    className="h-8 font-mono text-xs"
                                />
                            </label>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">起始角 (°)</span>
                            <Input
                                type="number"
                                value={Math.round(activeArc.startAngle * 10) / 10}
                                onChange={(e) => updateArc({ startAngle: Number(e.target.value) || 0 })}
                                aria-label="弧起始角"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">结束角 (°)</span>
                            <Input
                                type="number"
                                value={Math.round(activeArc.endAngle * 10) / 10}
                                onChange={(e) => updateArc({ endAngle: Number(e.target.value) || 0 })}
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
                    </div>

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
                                    <Input
                                        type="number"
                                        value={Math.round(cpt.x)}
                                        onChange={(e) => {
                                            const nextPts = activeCurve.points.map((p, i) =>
                                                i === pIdx ? { ...p, x: Number(e.target.value) || 0 } : p
                                            );
                                            updateCurve({ points: nextPts });
                                        }}
                                        className="h-7 font-mono text-xs"
                                    />
                                    <Input
                                        type="number"
                                        value={Math.round(cpt.y)}
                                        onChange={(e) => {
                                            const nextPts = activeCurve.points.map((p, i) =>
                                                i === pIdx ? { ...p, y: Number(e.target.value) || 0 } : p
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
                            <Input
                                type="number"
                                value={Math.round(activeLabel.x)}
                                onChange={(e) => updateLabel({ x: Number(e.target.value) || 0 })}
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">Y 坐标</span>
                            <Input
                                type="number"
                                value={Math.round(activeLabel.y)}
                                onChange={(e) => updateLabel({ y: Number(e.target.value) || 0 })}
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">字号</span>
                            <Input
                                type="number"
                                min={8}
                                max={36}
                                value={Math.round(activeLabel.fontSize || 14)}
                                onChange={(e) =>
                                    updateLabel({
                                        fontSize: Math.max(8, Math.min(36, Number(e.target.value) || 14)),
                                    })
                                }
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
                                setAxesStepDraft(String(nextAxes.step ?? 20));
                                onChange({ ...spec, axes: nextAxes }, true);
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
                                setAxesStepDraft(String(nextAxes.step ?? 20));
                                onChange({ ...spec, axes: nextAxes }, true);
                            }}
                            className="h-7 text-xs"
                        >
                            第一象限
                        </Button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">原点 X</span>
                            <Input
                                type="number"
                                value={Math.round(activeAxes.originX)}
                                onChange={(e) => updateAxes({ originX: Number(e.target.value) || 0 })}
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">原点 Y</span>
                            <Input
                                type="number"
                                value={Math.round(activeAxes.originY)}
                                onChange={(e) => updateAxes({ originY: Number(e.target.value) || 0 })}
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">步长 (px)</span>
                            <Input
                                type="number"
                                min={8}
                                max={80}
                                value={axesStepDraft}
                                onChange={(e) => {
                                    const raw = e.target.value;
                                    setAxesStepDraft(raw);
                                    const parsed = Number(raw);
                                    if (
                                        raw.trim() !== "" &&
                                        Number.isFinite(parsed) &&
                                        parsed >= 8 &&
                                        parsed <= 80
                                    ) {
                                        updateAxes({ step: Math.round(parsed * 10) / 10 });
                                    }
                                }}
                                onBlur={(e) => commitAxesStepDraft(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        commitAxesStepDraft(axesStepDraft);
                                        onClose();
                                    }
                                }}
                                aria-label="坐标系步长"
                                className="h-8 font-mono text-xs"
                            />
                        </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">X 刻度范围</span>
                            <div className="flex items-center gap-1">
                                <Input
                                    type="number"
                                    max={0}
                                    value={activeAxes.xMin}
                                    onChange={(e) =>
                                        updateAxes({ xMin: Math.min(0, Number(e.target.value) || 0) })
                                    }
                                    className="h-8 font-mono text-xs"
                                />
                                <span>~</span>
                                <Input
                                    type="number"
                                    min={1}
                                    value={activeAxes.xMax}
                                    onChange={(e) =>
                                        updateAxes({ xMax: Math.max(1, Number(e.target.value) || 1) })
                                    }
                                    className="h-8 font-mono text-xs"
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <span className="text-[11px] text-muted-foreground">Y 刻度范围</span>
                            <div className="flex items-center gap-1">
                                <Input
                                    type="number"
                                    max={0}
                                    value={activeAxes.yMin}
                                    onChange={(e) =>
                                        updateAxes({ yMin: Math.min(0, Number(e.target.value) || 0) })
                                    }
                                    className="h-8 font-mono text-xs"
                                />
                                <span>~</span>
                                <Input
                                    type="number"
                                    min={1}
                                    value={activeAxes.yMax}
                                    onChange={(e) =>
                                        updateAxes({ yMax: Math.max(1, Number(e.target.value) || 1) })
                                    }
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
                    onClick={() => {
                        if (target.kind === "axes") {
                            commitAxesStepDraft(axesStepDraft);
                        }
                        onClose();
                    }}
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
