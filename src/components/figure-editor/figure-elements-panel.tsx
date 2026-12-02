"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Compass, Plus, Ruler, Trash2 } from "lucide-react";
import { FormulaEditor } from "@/components/formula-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    computePointAtLengthAndAngle,
    computeSegmentLengthAndAngle,
    DEFAULT_FIGURE_HEIGHT,
    DEFAULT_FIGURE_WIDTH,
    getNextPointId,
    rotatePointToTargetAngle,
    type FigureArc,
    type FigureCircle,
    type FigureCurve,
    type FigureLabel,
    type FigurePoint,
    type FigureSegment,
    type FigureSpec,
} from "@/lib/figure-spec";
import type { FigureElementTab, FigureSelection } from "./types";

interface FigureElementsPanelProps {
    spec: FigureSpec;
    activeTab: FigureElementTab;
    onTabChange: (tab: FigureElementTab) => void;
    selection: FigureSelection;
    onSelect: (sel: FigureSelection) => void;
    onChange: (next: FigureSpec, recordUndo?: boolean) => void;
    focusLabelIndex?: number | null;
    onFocusedLabel?: () => void;
}

interface SegmentRowProps {
    seg: FigureSegment;
    index: number;
    isSelected: boolean;
    pointIds: string[];
    fromPoint?: FigurePoint;
    toPoint?: FigurePoint;
    onSelect: () => void;
    onUpdate: (fields: Partial<FigureSegment>) => void;
    onRemove: () => void;
    onAdjustEndpoint: (toId: string, length: number, angleDeg: number) => void;
}

function SegmentRow({
    seg,
    index,
    isSelected,
    pointIds,
    fromPoint,
    toPoint,
    onSelect,
    onUpdate,
    onRemove,
    onAdjustEndpoint,
}: SegmentRowProps) {
    const metrics = useMemo(() => {
        if (!fromPoint || !toPoint) return null;
        return computeSegmentLengthAndAngle(fromPoint, toPoint);
    }, [fromPoint, toPoint]);

    const [lengthInput, setLengthInput] = useState<string>("");
    const [angleInput, setAngleInput] = useState<string>("");
    const [showExact, setShowExact] = useState(false);

    const openExact = () => {
        if (metrics) {
            setLengthInput(String(Math.round(metrics.length)));
            setAngleInput(String(Math.round(metrics.angleDeg)));
        }
        setShowExact((prev) => !prev);
    };

    const applyExact = () => {
        const len = Number(lengthInput);
        const ang = Number(angleInput);
        if (!Number.isFinite(len) || len <= 0 || !Number.isFinite(ang)) return;
        onAdjustEndpoint(seg.to, len, ang);
    };

    return (
        <div
            onClick={onSelect}
            className={`space-y-1.5 rounded-lg border p-1.5 text-xs ${
                isSelected ? "border-emerald-500 bg-emerald-500/5" : "bg-background"
            }`}
        >
            <div className="flex flex-wrap items-center gap-1.5">
                <select
                    value={seg.from}
                    onChange={(e) => onUpdate({ from: e.target.value })}
                    aria-label={`第 ${index + 1} 条线段起点`}
                    className="h-7 rounded border bg-background px-1.5 text-xs font-semibold"
                >
                    {pointIds.map((pid) => (
                        <option key={pid} value={pid}>
                            {pid}
                        </option>
                    ))}
                </select>
                <span className="text-muted-foreground">→</span>
                <select
                    value={seg.to}
                    onChange={(e) => onUpdate({ to: e.target.value })}
                    aria-label={`第 ${index + 1} 条线段终点`}
                    className="h-7 rounded border bg-background px-1.5 text-xs font-semibold"
                >
                    {pointIds.map((pid) => (
                        <option key={pid} value={pid}>
                            {pid}
                        </option>
                    ))}
                </select>
                <Button
                    type="button"
                    variant={seg.style === "dashed" ? "secondary" : "outline"}
                    size="sm"
                    onClick={() =>
                        onUpdate({
                            style: seg.style === "dashed" ? "solid" : "dashed",
                        })
                    }
                    className="h-7 px-2 text-[11px]"
                >
                    {seg.style === "dashed" ? "虚线" : "实线"}
                </Button>
                <Button
                    type="button"
                    variant={seg.arrow ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => onUpdate({ arrow: !seg.arrow })}
                    className="h-7 px-2 text-[11px]"
                >
                    {seg.arrow ? "↗ 箭头" : "无箭头"}
                </Button>
                {metrics && (
                    <Button
                        type="button"
                        variant={showExact ? "secondary" : "ghost"}
                        size="sm"
                        onClick={openExact}
                        className="h-7 px-1.5 text-[11px] font-mono text-muted-foreground"
                        title="设定线段长度与倾角"
                    >
                        <Ruler className="h-3 w-3 mr-1" />
                        {Math.round(metrics.length)}px · {Math.round(metrics.angleDeg)}°
                    </Button>
                )}
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onRemove}
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive ml-auto"
                    aria-label={`删除线段 ${seg.from}-${seg.to}`}
                >
                    <Trash2 className="h-3.5 w-3.5" />
                </Button>
            </div>

            {showExact && metrics && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t bg-muted/20 rounded px-1.5 py-1">
                    <span className="text-[11px] text-muted-foreground">固定 {seg.from}，调整 {seg.to}:</span>
                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        长
                        <Input
                            type="number"
                            min={1}
                            value={lengthInput}
                            onChange={(e) => setLengthInput(e.target.value)}
                            aria-label={`线段 ${seg.from}${seg.to} 目标长度`}
                            className="h-6 w-14 px-1 text-xs font-mono"
                        />
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        角°
                        <Input
                            type="number"
                            value={angleInput}
                            onChange={(e) => setAngleInput(e.target.value)}
                            aria-label={`线段 ${seg.from}${seg.to} 目标角度`}
                            className="h-6 w-14 px-1 text-xs font-mono"
                        />
                    </label>
                    <Button
                        type="button"
                        size="sm"
                        onClick={applyExact}
                        className="h-6 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                        应用长度/角度
                    </Button>
                </div>
            )}
        </div>
    );
}

/** 结构化图元编辑面板：支持自由增删改点、线段（含长度/夹角设定）、圆/弧、曲线与带数学符号的文本标注 */
export function FigureElementsPanel({
    spec,
    activeTab,
    onTabChange,
    selection,
    onSelect,
    onChange,
    focusLabelIndex,
    onFocusedLabel,
}: FigureElementsPanelProps) {
    const width = spec.width || DEFAULT_FIGURE_WIDTH;
    const height = spec.height || DEFAULT_FIGURE_HEIGHT;
    const labelInputRefs = useRef<Array<HTMLInputElement | null>>([]);
    const curves = spec.curves ?? [];

    // 按长度和角度画线状态
    const [showSegmentBuilder, setShowSegmentBuilder] = useState(false);
    const [buildSegFrom, setBuildSegFrom] = useState<string>(spec.points[0]?.id || "");
    const [buildSegLength, setBuildSegLength] = useState<string>("80");
    const [buildSegAngle, setBuildSegAngle] = useState<string>("0");
    const [buildSegStyle, setBuildSegStyle] = useState<"solid" | "dashed">("solid");

    // 设定两线段夹角状态
    const [showAngleBuilder, setShowAngleBuilder] = useState(false);
    const [angleVertex, setAngleVertex] = useState<string>(spec.points[1]?.id || spec.points[0]?.id || "");
    const [angleBase, setAngleBase] = useState<string>(spec.points[2]?.id || spec.points[0]?.id || "");
    const [angleTarget, setAngleTarget] = useState<string>(spec.points[0]?.id || "");
    const [angleValue, setAngleValue] = useState<string>("60");
    const [angleDirection, setAngleDirection] = useState<"ccw" | "cw">("ccw");
    const [angleAddArcLabel, setAngleAddArcLabel] = useState(true);

    useEffect(() => {
        if (focusLabelIndex !== null && focusLabelIndex !== undefined) {
            const input = labelInputRefs.current[focusLabelIndex];
            if (input) {
                input.focus();
                input.select();
                onFocusedLabel?.();
            }
        }
    }, [focusLabelIndex, activeTab, onFocusedLabel]);

    const pointMap = useMemo(() => {
        const map = new Map<string, FigurePoint>();
        for (const p of spec.points) map.set(p.id, p);
        return map;
    }, [spec.points]);

    const pointIds = spec.points.map((p) => p.id);

    // ===== 点操作 =====
    const handleAddPoint = () => {
        const id = getNextPointId(spec.points);
        const offset = (spec.points.length % 5) * 14;
        const nextPoints: FigurePoint[] = [
            ...spec.points,
            {
                id,
                x: Math.round(width / 2 - 28 + offset),
                y: Math.round(height / 2 - 20 + offset),
                showDot: true,
            },
        ];
        onChange({ ...spec, points: nextPoints }, true);
        onSelect({ kind: "point", index: nextPoints.length - 1 });
    };

    const handleRenamePoint = (index: number, rawNewId: string) => {
        const newId = rawNewId.trim();
        const oldPt = spec.points[index];
        if (!oldPt || !newId || newId === oldPt.id) return;
        if (spec.points.some((p, i) => i !== index && p.id === newId)) return;

        const oldId = oldPt.id;
        const nextPoints = spec.points.map((p, i) => (i === index ? { ...p, id: newId } : p));
        const nextSegments = spec.segments.map((s) => ({
            ...s,
            from: s.from === oldId ? newId : s.from,
            to: s.to === oldId ? newId : s.to,
        }));
        const nextCircles = spec.circles.map((c) => ({
            ...c,
            ...(c.center === oldId ? { center: newId } : {}),
            ...(c.through === oldId ? { through: newId } : {}),
        }));
        const nextArcs = spec.arcs.map((a) => ({
            ...a,
            ...(a.center === oldId ? { center: newId } : {}),
            ...(a.through === oldId ? { through: newId } : {}),
        }));
        onChange(
            { ...spec, points: nextPoints, segments: nextSegments, circles: nextCircles, arcs: nextArcs },
            true
        );
    };

    const handleUpdatePoint = (index: number, fields: Partial<FigurePoint>) => {
        const nextPoints = spec.points.map((p, i) => (i === index ? { ...p, ...fields } : p));
        onChange({ ...spec, points: nextPoints }, true);
    };

    const handleRemovePoint = (index: number) => {
        const target = spec.points[index];
        if (!target) return;
        const nextPoints = spec.points.filter((_, i) => i !== index);
        const nextSegments = spec.segments.filter((s) => s.from !== target.id && s.to !== target.id);
        const nextCircles = spec.circles.filter((c) => c.center !== target.id);
        const nextArcs = spec.arcs.filter((a) => a.center !== target.id);
        onChange(
            { ...spec, points: nextPoints, segments: nextSegments, circles: nextCircles, arcs: nextArcs },
            true
        );
        if (selection?.kind === "point" && selection.index === index) onSelect(null);
    };

    // ===== 线段与角度操作 =====
    const handleAddSegment = () => {
        if (spec.points.length < 2) return;
        const nextSegments: FigureSegment[] = [
            ...spec.segments,
            { from: spec.points[0].id, to: spec.points[1].id, style: "solid" },
        ];
        onChange({ ...spec, segments: nextSegments }, true);
        onSelect({ kind: "segment", index: nextSegments.length - 1 });
    };

    const handleUpdateSegment = (index: number, fields: Partial<FigureSegment>) => {
        const nextSegments = spec.segments.map((s, i) => (i === index ? { ...s, ...fields } : s));
        onChange({ ...spec, segments: nextSegments }, true);
    };

    const handleRemoveSegment = (index: number) => {
        const nextSegments = spec.segments.filter((_, i) => i !== index);
        onChange({ ...spec, segments: nextSegments }, true);
        if (selection?.kind === "segment" && selection.index === index) onSelect(null);
    };

    const handleAdjustSegmentEndpoint = (fromId: string, toId: string, length: number, angleDeg: number) => {
        const origin = pointMap.get(fromId);
        if (!origin) return;
        const pos = computePointAtLengthAndAngle(origin, length, angleDeg);
        const nextPoints = spec.points.map((p) => (p.id === toId ? { ...p, x: pos.x, y: pos.y } : p));
        onChange({ ...spec, points: nextPoints }, true);
    };

    const handleBuildSegmentByLengthAngle = () => {
        const fromId = pointMap.has(buildSegFrom) ? buildSegFrom : spec.points[0]?.id;
        const len = Number(buildSegLength);
        const ang = Number(buildSegAngle);
        if (!Number.isFinite(len) || len <= 0 || !Number.isFinite(ang)) return;

        let nextPoints = [...spec.points];
        let origin = fromId ? pointMap.get(fromId) : undefined;
        let resolvedFromId = fromId || "";

        if (!origin) {
            resolvedFromId = getNextPointId(nextPoints);
            origin = { id: resolvedFromId, x: Math.round(width / 3), y: Math.round(height / 2) };
            nextPoints.push(origin);
        }

        const endPos = computePointAtLengthAndAngle(origin, len, ang);
        const newToId = getNextPointId(nextPoints);
        nextPoints = [...nextPoints, { id: newToId, x: endPos.x, y: endPos.y }];
        const nextSegments: FigureSegment[] = [
            ...spec.segments,
            { from: resolvedFromId, to: newToId, style: buildSegStyle },
        ];
        onChange({ ...spec, points: nextPoints, segments: nextSegments }, true);
        onSelect({ kind: "segment", index: nextSegments.length - 1 });
    };

    const handleApplyAngle = () => {
        const vId = pointMap.has(angleVertex) ? angleVertex : spec.points[1]?.id || spec.points[0]?.id;
        const bId = pointMap.has(angleBase) ? angleBase : spec.points[2]?.id || spec.points[0]?.id;
        const tId = pointMap.has(angleTarget) ? angleTarget : spec.points[0]?.id;
        if (!vId || !bId || !tId || vId === bId || vId === tId || bId === tId) return;

        const vPt = pointMap.get(vId);
        const bPt = pointMap.get(bId);
        const tPt = pointMap.get(tId);
        const deg = Number(angleValue);
        if (!vPt || !bPt || !tPt || !Number.isFinite(deg) || deg <= 0 || deg >= 360) return;

        const res = rotatePointToTargetAngle(vPt, bPt, tPt, deg, { direction: angleDirection });
        if (!res) return;

        const nextPoints = spec.points.map((p) =>
            p.id === tId ? { ...p, x: res.point.x, y: res.point.y } : p
        );

        let nextArcs = spec.arcs;
        let nextLabels = spec.labels;
        if (angleAddArcLabel) {
            const arcRadius = Math.min(28, Math.max(14, Math.round(Math.hypot(tPt.x - vPt.x, tPt.y - vPt.y) * 0.28)));
            nextArcs = [
                ...spec.arcs,
                {
                    center: vId,
                    r: arcRadius,
                    startAngle: res.arcStartAngle,
                    endAngle: res.arcEndAngle,
                    style: "solid",
                },
            ];
            nextLabels = [
                ...spec.labels,
                {
                    text: `${Math.round(deg * 10) / 10}°`,
                    x: res.labelPosition.x,
                    y: res.labelPosition.y,
                    fontSize: 13,
                },
            ];
        }

        onChange({ ...spec, points: nextPoints, arcs: nextArcs, labels: nextLabels }, true);
    };

    // ===== 圆与弧操作 =====
    const handleAddCircle = () => {
        const defaultCenter = spec.points[0]?.id;
        const newCircle: FigureCircle = defaultCenter
            ? { center: defaultCenter, r: 50, style: "solid" }
            : { cx: Math.round(width / 2), cy: Math.round(height / 2), r: 50, style: "solid" };
        const nextCircles = [...spec.circles, newCircle];
        onChange({ ...spec, circles: nextCircles }, true);
        onSelect({ kind: "circle", index: nextCircles.length - 1 });
    };

    const handleUpdateCircle = (index: number, fields: Partial<FigureCircle>) => {
        const nextCircles = spec.circles.map((c, i) => (i === index ? { ...c, ...fields } : c));
        onChange({ ...spec, circles: nextCircles }, true);
    };

    const handleRemoveCircle = (index: number) => {
        const nextCircles = spec.circles.filter((_, i) => i !== index);
        onChange({ ...spec, circles: nextCircles }, true);
        if (selection?.kind === "circle" && selection.index === index) onSelect(null);
    };

    const handleAddArc = () => {
        const defaultCenter = spec.points[0]?.id;
        const newArc: FigureArc = defaultCenter
            ? { center: defaultCenter, r: 40, startAngle: 0, endAngle: 90, style: "solid" }
            : { cx: Math.round(width / 2), cy: Math.round(height / 2), r: 40, startAngle: 0, endAngle: 90, style: "solid" };
        const nextArcs = [...spec.arcs, newArc];
        onChange({ ...spec, arcs: nextArcs }, true);
        onSelect({ kind: "arc", index: nextArcs.length - 1 });
    };

    const handleUpdateArc = (index: number, fields: Partial<FigureArc>) => {
        const nextArcs = spec.arcs.map((a, i) => (i === index ? { ...a, ...fields } : a));
        onChange({ ...spec, arcs: nextArcs }, true);
    };

    const handleRemoveArc = (index: number) => {
        const nextArcs = spec.arcs.filter((_, i) => i !== index);
        onChange({ ...spec, arcs: nextArcs }, true);
        if (selection?.kind === "arc" && selection.index === index) onSelect(null);
    };

    // ===== 曲线操作 =====
    const handleAddCurve = () => {
        const cx = Math.round(width / 2);
        const cy = Math.round(height / 2);
        const newCurve: FigureCurve = {
            points: [
                { x: Math.max(20, cx - 80), y: Math.min(height - 20, cy + 50) },
                { x: cx, y: Math.max(20, cy - 60) },
                { x: Math.min(width - 20, cx + 80), y: Math.min(height - 20, cy + 50) },
            ],
            mode: "smooth",
            style: "solid",
        };
        const nextCurves = [...curves, newCurve];
        onChange({ ...spec, curves: nextCurves }, true);
        onSelect({ kind: "curve", index: nextCurves.length - 1 });
    };

    const handleUpdateCurve = (index: number, fields: Partial<FigureCurve>) => {
        const nextCurves = curves.map((cv, i) => (i === index ? { ...cv, ...fields } : cv));
        onChange({ ...spec, curves: nextCurves }, true);
    };

    const handleRemoveCurve = (index: number) => {
        const nextCurves = curves.filter((_, i) => i !== index);
        onChange({ ...spec, curves: nextCurves }, true);
        if (selection?.kind === "curve" && selection.index === index) onSelect(null);
    };

    const handleAddCurvePoint = (curveIdx: number) => {
        const cv = curves[curveIdx];
        if (!cv || cv.points.length === 0) return;
        const last = cv.points[cv.points.length - 1];
        const nextPt = {
            x: Math.min(width - 10, Math.round(last.x + 30)),
            y: last.y,
        };
        handleUpdateCurve(curveIdx, { points: [...cv.points, nextPt] });
    };

    const handleUpdateCurvePoint = (curveIdx: number, ptIdx: number, x: number, y: number) => {
        const cv = curves[curveIdx];
        if (!cv) return;
        const nextPts = cv.points.map((p, i) => (i === ptIdx ? { x, y } : p));
        handleUpdateCurve(curveIdx, { points: nextPts });
    };

    const handleRemoveCurvePoint = (curveIdx: number, ptIdx: number) => {
        const cv = curves[curveIdx];
        if (!cv || cv.points.length <= 2) return;
        handleUpdateCurve(curveIdx, { points: cv.points.filter((_, i) => i !== ptIdx) });
    };

    // ===== 文本标注操作 =====
    const handleAddLabel = (initialText: string = "30°") => {
        const nextLabels: FigureLabel[] = [
            ...spec.labels,
            { text: initialText, x: Math.round(width / 2), y: Math.round(height / 2), fontSize: 14 },
        ];
        onChange({ ...spec, labels: nextLabels }, true);
        onSelect({ kind: "label", index: nextLabels.length - 1 });
    };

    const handleUpdateLabel = (index: number, fields: Partial<FigureLabel>) => {
        const nextLabels = spec.labels.map((l, i) => (i === index ? { ...l, ...fields } : l));
        onChange({ ...spec, labels: nextLabels }, true);
    };

    const handleRemoveLabel = (index: number) => {
        const nextLabels = spec.labels.filter((_, i) => i !== index);
        onChange({ ...spec, labels: nextLabels }, true);
        if (selection?.kind === "label" && selection.index === index) onSelect(null);
    };

    const handleInsertSymbolToLabel = (snippet: string) => {
        const targetIdx =
            selection?.kind === "label" && spec.labels[selection.index]
                ? selection.index
                : spec.labels.length > 0
                ? spec.labels.length - 1
                : -1;
        if (targetIdx === -1) {
            handleAddLabel(snippet);
            return;
        }
        const input = labelInputRefs.current[targetIdx];
        const currentText = spec.labels[targetIdx].text;
        if (input && typeof input.selectionStart === "number" && typeof input.selectionEnd === "number") {
            const start = input.selectionStart;
            const end = input.selectionEnd;
            const nextText = currentText.slice(0, start) + snippet + currentText.slice(end);
            handleUpdateLabel(targetIdx, { text: nextText });
        } else {
            handleUpdateLabel(targetIdx, { text: currentText + snippet });
        }
    };

    return (
        <Tabs value={activeTab} onValueChange={(v) => onTabChange(v as FigureElementTab)} className="w-full">
            <TabsList className="grid w-full grid-cols-5 h-8 text-xs">
                <TabsTrigger value="points" className="text-[11px] px-1 py-1">
                    点 ({spec.points.length})
                </TabsTrigger>
                <TabsTrigger value="segments" className="text-[11px] px-1 py-1">
                    线 ({spec.segments.length})
                </TabsTrigger>
                <TabsTrigger value="circles" className="text-[11px] px-1 py-1">
                    圆/弧 ({spec.circles.length + spec.arcs.length})
                </TabsTrigger>
                <TabsTrigger value="curves" className="text-[11px] px-1 py-1">
                    曲线 ({curves.length})
                </TabsTrigger>
                <TabsTrigger value="labels" className="text-[11px] px-1 py-1">
                    文本 ({spec.labels.length})
                </TabsTrigger>
            </TabsList>

            {/* 点管理 */}
            <TabsContent value="points" className="space-y-2 mt-2">
                <div className="flex items-center justify-between">
                    <span className="text-[11px] text-muted-foreground">修改点名会自动同步线段与圆心引用</span>
                    <Button type="button" variant="outline" size="sm" onClick={handleAddPoint} className="h-7 text-xs gap-1">
                        <Plus className="h-3 w-3" />
                        添加点
                    </Button>
                </div>
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {spec.points.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">暂无顶点，可在左侧画布点击或点上方「添加点」</p>
                    ) : (
                        spec.points.map((pt, idx) => {
                            const isSelected = selection?.kind === "point" && selection.index === idx;
                            const showName = pt.label !== "";
                            return (
                                <div
                                    key={`${pt.id}-${idx}`}
                                    onClick={() => onSelect({ kind: "point", index: idx })}
                                    className={`flex flex-wrap items-center gap-1.5 rounded-lg border p-1.5 text-xs ${
                                        isSelected ? "border-emerald-500 bg-emerald-500/5" : "bg-background"
                                    }`}
                                >
                                    <Input
                                        key={`pid-${pt.id}`}
                                        defaultValue={pt.id}
                                        onBlur={(e) => handleRenamePoint(idx, e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.currentTarget.blur();
                                            }
                                        }}
                                        aria-label={`点 ${pt.id} 名称`}
                                        className="h-7 w-12 px-1.5 text-center font-bold text-xs"
                                        title="点名称"
                                    />
                                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                        X
                                        <Input
                                            type="number"
                                            value={Math.round(pt.x)}
                                            onChange={(e) => handleUpdatePoint(idx, { x: Number(e.target.value) || 0 })}
                                            className="h-7 w-14 px-1.5 text-xs font-mono"
                                        />
                                    </label>
                                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                        Y
                                        <Input
                                            type="number"
                                            value={Math.round(pt.y)}
                                            onChange={(e) => handleUpdatePoint(idx, { y: Number(e.target.value) || 0 })}
                                            className="h-7 w-14 px-1.5 text-xs font-mono"
                                        />
                                    </label>
                                    <Button
                                        type="button"
                                        variant={pt.showDot ? "secondary" : "ghost"}
                                        size="sm"
                                        onClick={() => handleUpdatePoint(idx, { showDot: !pt.showDot })}
                                        className="h-7 px-2 text-[11px]"
                                        title="是否显示黑点圆点"
                                    >
                                        {pt.showDot ? "● 点" : "○ 无点"}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={showName ? "secondary" : "ghost"}
                                        size="sm"
                                        onClick={() =>
                                            handleUpdatePoint(idx, { label: showName ? "" : undefined })
                                        }
                                        className="h-7 px-2 text-[11px]"
                                        title="显示或隐藏点名"
                                    >
                                        {showName ? "显名" : "隐名"}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleRemovePoint(idx)}
                                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive ml-auto"
                                        aria-label={`删除点 ${pt.id}`}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            );
                        })
                    )}
                </div>
            </TabsContent>

            {/* 线段与角度管理 */}
            <TabsContent value="segments" className="space-y-2 mt-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                        <Button
                            type="button"
                            variant={showSegmentBuilder ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => setShowSegmentBuilder((p) => !p)}
                            className="h-7 text-xs gap-1"
                        >
                            <Ruler className="h-3 w-3" />
                            按长度/角度画线
                        </Button>
                        <Button
                            type="button"
                            variant={showAngleBuilder ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => setShowAngleBuilder((p) => !p)}
                            disabled={spec.points.length < 3}
                            className="h-7 text-xs gap-1"
                        >
                            <Compass className="h-3 w-3" />
                            设定夹角
                        </Button>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleAddSegment}
                        disabled={spec.points.length < 2}
                        className="h-7 text-xs gap-1"
                    >
                        <Plus className="h-3 w-3" />
                        添加线段
                    </Button>
                </div>

                {/* 按长度/角度生成线段 */}
                {showSegmentBuilder && (
                    <div className="rounded-lg border bg-muted/20 p-2 space-y-2 text-xs">
                        <div className="font-medium text-[11px] text-muted-foreground">
                            从指定点出发，按精确长度（px）与方向角（0° 向右，逆时针为正）生成线段：
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {pointIds.length > 0 && (
                                <label className="flex items-center gap-1 text-[11px]">
                                    起点
                                    <select
                                        value={pointMap.has(buildSegFrom) ? buildSegFrom : pointIds[0]}
                                        onChange={(e) => setBuildSegFrom(e.target.value)}
                                        className="h-7 rounded border bg-background px-1.5 text-xs font-semibold"
                                    >
                                        {pointIds.map((pid) => (
                                            <option key={pid} value={pid}>{pid}</option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            <label className="flex items-center gap-1 text-[11px]">
                                长度
                                <Input
                                    type="number"
                                    min={1}
                                    value={buildSegLength}
                                    onChange={(e) => setBuildSegLength(e.target.value)}
                                    aria-label="新增线段长度"
                                    className="h-7 w-16 px-1.5 text-xs font-mono"
                                />
                            </label>
                            <label className="flex items-center gap-1 text-[11px]">
                                角度°
                                <Input
                                    type="number"
                                    value={buildSegAngle}
                                    onChange={(e) => setBuildSegAngle(e.target.value)}
                                    aria-label="新增线段角度"
                                    className="h-7 w-16 px-1.5 text-xs font-mono"
                                />
                            </label>
                            <Button
                                type="button"
                                variant={buildSegStyle === "dashed" ? "secondary" : "outline"}
                                size="sm"
                                onClick={() => setBuildSegStyle((s) => (s === "solid" ? "dashed" : "solid"))}
                                className="h-7 px-2 text-[11px]"
                            >
                                {buildSegStyle === "dashed" ? "虚线" : "实线"}
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleBuildSegmentByLengthAngle}
                                className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                                生成线段
                            </Button>
                        </div>
                    </div>
                )}

                {/* 设定两线段夹角 */}
                {showAngleBuilder && spec.points.length >= 3 && (
                    <div className="rounded-lg border bg-muted/20 p-2 space-y-2 text-xs">
                        <div className="font-medium text-[11px] text-muted-foreground">
                            围绕顶点旋转目标点，精确设定夹角 ∠基准-顶点-旋转点：
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <label className="flex items-center gap-1 text-[11px]">
                                顶点
                                <select
                                    value={pointMap.has(angleVertex) ? angleVertex : pointIds[1] || pointIds[0]}
                                    onChange={(e) => setAngleVertex(e.target.value)}
                                    aria-label="夹角顶点"
                                    className="h-7 rounded border bg-background px-1.5 text-xs font-semibold"
                                >
                                    {pointIds.map((pid) => (
                                        <option key={pid} value={pid}>{pid}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="flex items-center gap-1 text-[11px]">
                                基准点
                                <select
                                    value={pointMap.has(angleBase) ? angleBase : pointIds[2] || pointIds[0]}
                                    onChange={(e) => setAngleBase(e.target.value)}
                                    aria-label="夹角基准点"
                                    className="h-7 rounded border bg-background px-1.5 text-xs font-semibold"
                                >
                                    {pointIds.map((pid) => (
                                        <option key={pid} value={pid}>{pid}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="flex items-center gap-1 text-[11px]">
                                旋转点
                                <select
                                    value={pointMap.has(angleTarget) ? angleTarget : pointIds[0]}
                                    onChange={(e) => setAngleTarget(e.target.value)}
                                    aria-label="夹角旋转点"
                                    className="h-7 rounded border bg-background px-1.5 text-xs font-semibold"
                                >
                                    {pointIds.map((pid) => (
                                        <option key={pid} value={pid}>{pid}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="flex items-center gap-1 text-[11px]">
                                目标°
                                <Input
                                    type="number"
                                    min={1}
                                    max={359}
                                    value={angleValue}
                                    onChange={(e) => setAngleValue(e.target.value)}
                                    aria-label="目标夹角度数"
                                    className="h-7 w-14 px-1.5 text-xs font-mono"
                                />
                            </label>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setAngleDirection((d) => (d === "ccw" ? "cw" : "ccw"))}
                                className="h-7 px-2 text-[11px]"
                            >
                                {angleDirection === "ccw" ? "逆时针" : "顺时针"}
                            </Button>
                            <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                                <Checkbox
                                    checked={angleAddArcLabel}
                                    onCheckedChange={(v) => setAngleAddArcLabel(Boolean(v))}
                                />
                                <span>加角弧与度数</span>
                            </label>
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleApplyAngle}
                                className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                                应用角度
                            </Button>
                        </div>
                    </div>
                )}

                <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
                    {spec.segments.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">
                            {spec.points.length < 2
                                ? "请先添加至少 2 个点（或使用上方「按长度/角度画线」）"
                                : "暂无线段，可在画布使用「连线」工具或点上方添加"}
                        </p>
                    ) : (
                        spec.segments.map((seg, idx) => (
                            <SegmentRow
                                key={`seg-row-${idx}`}
                                seg={seg}
                                index={idx}
                                isSelected={selection?.kind === "segment" && selection.index === idx}
                                pointIds={pointIds}
                                fromPoint={pointMap.get(seg.from)}
                                toPoint={pointMap.get(seg.to)}
                                onSelect={() => onSelect({ kind: "segment", index: idx })}
                                onUpdate={(fields) => handleUpdateSegment(idx, fields)}
                                onRemove={() => handleRemoveSegment(idx)}
                                onAdjustEndpoint={(toId, len, ang) =>
                                    handleAdjustSegmentEndpoint(seg.from, toId, len, ang)
                                }
                            />
                        ))
                    )}
                </div>
            </TabsContent>

            {/* 圆与圆弧管理 */}
            <TabsContent value="circles" className="space-y-2 mt-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">管理圆与圆弧（角度 0° 向右，顺时针）</span>
                    <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="sm" onClick={handleAddCircle} className="h-7 text-xs gap-1">
                            <Plus className="h-3 w-3" />
                            加圆
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={handleAddArc} className="h-7 text-xs gap-1">
                            <Plus className="h-3 w-3" />
                            加弧
                        </Button>
                    </div>
                </div>
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {spec.circles.length === 0 && spec.arcs.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">暂无圆或圆弧</p>
                    ) : (
                        <>
                            {spec.circles.map((c, idx) => {
                                const isSelected = selection?.kind === "circle" && selection.index === idx;
                                return (
                                    <div
                                        key={`circle-row-${idx}`}
                                        onClick={() => onSelect({ kind: "circle", index: idx })}
                                        className={`flex flex-wrap items-center gap-1.5 rounded-lg border p-1.5 text-xs ${
                                            isSelected ? "border-emerald-500 bg-emerald-500/5" : "bg-background"
                                        }`}
                                    >
                                        <span className="font-semibold text-[11px] px-1">圆</span>
                                        {pointIds.length > 0 ? (
                                            <select
                                                value={c.center || ""}
                                                onChange={(e) =>
                                                    handleUpdateCircle(idx, {
                                                        center: e.target.value || undefined,
                                                    })
                                                }
                                                className="h-7 rounded border bg-background px-1.5 text-xs"
                                            >
                                                <option value="">坐标圆心</option>
                                                {pointIds.map((pid) => (
                                                    <option key={pid} value={pid}>
                                                        心 {pid}
                                                    </option>
                                                ))}
                                            </select>
                                        ) : null}
                                        {!c.center && (
                                            <>
                                                <Input
                                                    type="number"
                                                    value={Math.round(c.cx ?? width / 2)}
                                                    onChange={(e) => handleUpdateCircle(idx, { cx: Number(e.target.value) || 0 })}
                                                    className="h-7 w-14 px-1.5 text-xs font-mono"
                                                    title="圆心 X"
                                                />
                                                <Input
                                                    type="number"
                                                    value={Math.round(c.cy ?? height / 2)}
                                                    onChange={(e) => handleUpdateCircle(idx, { cy: Number(e.target.value) || 0 })}
                                                    className="h-7 w-14 px-1.5 text-xs font-mono"
                                                    title="圆心 Y"
                                                />
                                            </>
                                        )}
                                        <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                            R
                                            <Input
                                                type="number"
                                                min={1}
                                                value={Math.round(c.r ?? 50)}
                                                onChange={(e) => handleUpdateCircle(idx, { r: Math.max(1, Number(e.target.value) || 1), through: undefined })}
                                                className="h-7 w-14 px-1.5 text-xs font-mono"
                                            />
                                        </label>
                                        <Button
                                            type="button"
                                            variant={c.style === "dashed" ? "secondary" : "outline"}
                                            size="sm"
                                            onClick={() =>
                                                handleUpdateCircle(idx, {
                                                    style: c.style === "dashed" ? "solid" : "dashed",
                                                })
                                            }
                                            className="h-7 px-2 text-[11px]"
                                        >
                                            {c.style === "dashed" ? "虚线" : "实线"}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handleRemoveCircle(idx)}
                                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive ml-auto"
                                            aria-label={`删除第 ${idx + 1} 个圆`}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                );
                            })}

                            {spec.arcs.map((a, idx) => {
                                const isSelected = selection?.kind === "arc" && selection.index === idx;
                                return (
                                    <div
                                        key={`arc-row-${idx}`}
                                        onClick={() => onSelect({ kind: "arc", index: idx })}
                                        className={`flex flex-wrap items-center gap-1.5 rounded-lg border p-1.5 text-xs ${
                                            isSelected ? "border-emerald-500 bg-emerald-500/5" : "bg-background"
                                        }`}
                                    >
                                        <span className="font-semibold text-[11px] px-1">弧</span>
                                        {pointIds.length > 0 && (
                                            <select
                                                value={a.center || ""}
                                                onChange={(e) =>
                                                    handleUpdateArc(idx, { center: e.target.value || undefined })
                                                }
                                                className="h-7 rounded border bg-background px-1.5 text-xs"
                                            >
                                                <option value="">坐标圆心</option>
                                                {pointIds.map((pid) => (
                                                    <option key={pid} value={pid}>
                                                        心 {pid}
                                                    </option>
                                                ))}
                                            </select>
                                        )}
                                        {!a.center && (
                                            <>
                                                <Input
                                                    type="number"
                                                    value={Math.round(a.cx ?? width / 2)}
                                                    onChange={(e) => handleUpdateArc(idx, { cx: Number(e.target.value) || 0 })}
                                                    className="h-7 w-14 px-1.5 text-xs font-mono"
                                                    title="圆心 X"
                                                />
                                                <Input
                                                    type="number"
                                                    value={Math.round(a.cy ?? height / 2)}
                                                    onChange={(e) => handleUpdateArc(idx, { cy: Number(e.target.value) || 0 })}
                                                    className="h-7 w-14 px-1.5 text-xs font-mono"
                                                    title="圆心 Y"
                                                />
                                            </>
                                        )}
                                        <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                            R
                                            <Input
                                                type="number"
                                                min={1}
                                                value={Math.round(a.r ?? 40)}
                                                onChange={(e) => handleUpdateArc(idx, { r: Math.max(1, Number(e.target.value) || 1) })}
                                                className="h-7 w-12 px-1 text-xs font-mono"
                                            />
                                        </label>
                                        <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                            起°
                                            <Input
                                                type="number"
                                                value={Math.round(a.startAngle)}
                                                onChange={(e) => handleUpdateArc(idx, { startAngle: Number(e.target.value) || 0 })}
                                                className="h-7 w-12 px-1 text-xs font-mono"
                                            />
                                        </label>
                                        <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                            终°
                                            <Input
                                                type="number"
                                                value={Math.round(a.endAngle)}
                                                onChange={(e) => handleUpdateArc(idx, { endAngle: Number(e.target.value) || 0 })}
                                                className="h-7 w-12 px-1 text-xs font-mono"
                                            />
                                        </label>
                                        <Button
                                            type="button"
                                            variant={a.style === "dashed" ? "secondary" : "outline"}
                                            size="sm"
                                            onClick={() =>
                                                handleUpdateArc(idx, {
                                                    style: a.style === "dashed" ? "solid" : "dashed",
                                                })
                                            }
                                            className="h-7 px-2 text-[11px]"
                                        >
                                            {a.style === "dashed" ? "虚线" : "实线"}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handleRemoveArc(idx)}
                                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive ml-auto"
                                            aria-label={`删除第 ${idx + 1} 条弧`}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                );
                            })}
                        </>
                    )}
                </div>
            </TabsContent>

            {/* 曲线管理 */}
            <TabsContent value="curves" className="space-y-2 mt-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">可用画布「画曲线」工具点击取点，或直接增删经过点</span>
                    <Button type="button" variant="outline" size="sm" onClick={handleAddCurve} className="h-7 text-xs gap-1">
                        <Plus className="h-3 w-3" />
                        添加曲线
                    </Button>
                </div>
                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                    {curves.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">
                            暂无曲线，可使用左侧「画曲线」工具或在上方点「添加曲线」
                        </p>
                    ) : (
                        curves.map((cv, idx) => {
                            const isSelected = selection?.kind === "curve" && selection.index === idx;
                            return (
                                <div
                                    key={`curve-row-${idx}`}
                                    onClick={() => onSelect({ kind: "curve", index: idx })}
                                    className={`space-y-1.5 rounded-lg border p-2 text-xs ${
                                        isSelected ? "border-emerald-500 bg-emerald-500/5" : "bg-background"
                                    }`}
                                >
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-[11px]">曲线 #{idx + 1}</span>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                                handleUpdateCurve(idx, {
                                                    mode: cv.mode === "quadratic" ? "smooth" : "quadratic",
                                                })
                                            }
                                            className="h-6 px-2 text-[11px]"
                                        >
                                            {cv.mode === "quadratic" ? "二次贝塞尔" : "平滑穿过"}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant={cv.style === "dashed" ? "secondary" : "outline"}
                                            size="sm"
                                            onClick={() =>
                                                handleUpdateCurve(idx, {
                                                    style: cv.style === "dashed" ? "solid" : "dashed",
                                                })
                                            }
                                            className="h-6 px-2 text-[11px]"
                                        >
                                            {cv.style === "dashed" ? "虚线" : "实线"}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant={cv.arrow ? "secondary" : "ghost"}
                                            size="sm"
                                            onClick={() => handleUpdateCurve(idx, { arrow: !cv.arrow })}
                                            className="h-6 px-2 text-[11px]"
                                        >
                                            {cv.arrow ? "↗ 箭头" : "无箭头"}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handleAddCurvePoint(idx)}
                                            className="h-6 px-2 text-[11px]"
                                        >
                                            + 节点
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handleRemoveCurve(idx)}
                                            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive ml-auto"
                                            aria-label={`删除第 ${idx + 1} 条曲线`}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {cv.points.map((cpt, pIdx) => (
                                            <div key={`cpt-${pIdx}`} className="flex items-center gap-1 rounded border bg-muted/20 px-1.5 py-0.5 text-[11px]">
                                                <span className="text-muted-foreground">P{pIdx + 1}</span>
                                                <Input
                                                    type="number"
                                                    value={Math.round(cpt.x)}
                                                    onChange={(e) =>
                                                        handleUpdateCurvePoint(idx, pIdx, Number(e.target.value) || 0, cpt.y)
                                                    }
                                                    className="h-6 w-12 px-1 text-[11px] font-mono"
                                                />
                                                <Input
                                                    type="number"
                                                    value={Math.round(cpt.y)}
                                                    onChange={(e) =>
                                                        handleUpdateCurvePoint(idx, pIdx, cpt.x, Number(e.target.value) || 0)
                                                    }
                                                    className="h-6 w-12 px-1 text-[11px] font-mono"
                                                />
                                                {cv.points.length > 2 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveCurvePoint(idx, pIdx)}
                                                        className="text-muted-foreground hover:text-destructive px-0.5"
                                                        title="删除此控制点"
                                                    >
                                                        ×
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </TabsContent>

            {/* 文本标注管理 */}
            <TabsContent value="labels" className="space-y-2 mt-2">
                <div className="flex items-center justify-between">
                    <span className="text-[11px] text-muted-foreground">支持插入数学符号，并在画布拖拽调整位置</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => handleAddLabel()} className="h-7 text-xs gap-1">
                        <Plus className="h-3 w-3" />
                        添加文本
                    </Button>
                </div>

                {/* 数学符号与 LaTeX 转矢量标注工具 */}
                <FormulaEditor
                    mode="svg-text"
                    onInsert={handleInsertSymbolToLabel}
                    triggerLabel="插入数学符号 / 公式转标注"
                />

                <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                    {spec.labels.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">暂无自由文本标注，可点击画布或上方按钮添加</p>
                    ) : (
                        spec.labels.map((lbl, idx) => {
                            const isSelected = selection?.kind === "label" && selection.index === idx;
                            return (
                                <div
                                    key={`lbl-row-${idx}`}
                                    onClick={() => onSelect({ kind: "label", index: idx })}
                                    className={`flex flex-wrap items-center gap-1.5 rounded-lg border p-1.5 text-xs ${
                                        isSelected ? "border-emerald-500 bg-emerald-500/5" : "bg-background"
                                    }`}
                                >
                                    <Input
                                        ref={(el) => {
                                            labelInputRefs.current[idx] = el;
                                        }}
                                        value={lbl.text}
                                        onChange={(e) => handleUpdateLabel(idx, { text: e.target.value })}
                                        placeholder="文本内容"
                                        className="h-7 flex-1 min-w-[90px] px-2 text-xs"
                                    />
                                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                        X
                                        <Input
                                            type="number"
                                            value={Math.round(lbl.x)}
                                            onChange={(e) => handleUpdateLabel(idx, { x: Number(e.target.value) || 0 })}
                                            className="h-7 w-14 px-1 text-xs font-mono"
                                        />
                                    </label>
                                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                        Y
                                        <Input
                                            type="number"
                                            value={Math.round(lbl.y)}
                                            onChange={(e) => handleUpdateLabel(idx, { y: Number(e.target.value) || 0 })}
                                            className="h-7 w-14 px-1 text-xs font-mono"
                                        />
                                    </label>
                                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                        字号
                                        <Input
                                            type="number"
                                            min={8}
                                            max={36}
                                            value={Math.round(lbl.fontSize || 14)}
                                            onChange={(e) =>
                                                handleUpdateLabel(idx, {
                                                    fontSize: Math.max(8, Math.min(36, Number(e.target.value) || 14)),
                                                })
                                            }
                                            className="h-7 w-12 px-1 text-xs font-mono"
                                        />
                                    </label>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleRemoveLabel(idx)}
                                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                        aria-label={`删除标注 ${lbl.text}`}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            );
                        })
                    )}
                </div>
            </TabsContent>
        </Tabs>
    );
}
