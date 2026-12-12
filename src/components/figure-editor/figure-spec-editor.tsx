"use client";

import { useCallback, useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
    Axis3d,
    BoxSelect,
    Circle as CircleIcon,
    Compass,
    Crosshair,
    FunctionSquare,
    Grid3x3,
    Magnet,
    MapPin,
    Maximize2,
    Minimize2,
    MousePointer2,
    Pencil,
    Scan,
    Scaling,
    Slash,
    Spline,
    Trash2,
    Type,
    Undo2,
    ZoomIn,
    ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    createDefaultFigureAxes,
    createEmptyFigureSpec,
    DEFAULT_FIGURE_HEIGHT,
    DEFAULT_FIGURE_WIDTH,
    normalizeFigureSpecBounds,
    scaleFigureSpec,
    type FigureSpec,
} from "@/lib/figure-spec";
import { DEFAULT_GRID_STEP, FigureCanvas } from "./figure-canvas";
import { FigureElementEditorDialog } from "./figure-element-editor-dialog";
import {
    formatSelectionsSummary,
    removeSelectionsFromSpec,
    updateSelectionsStyleInSpec,
} from "./figure-spec-mutations";
import { NumericTextInput } from "./numeric-text-input";
import { PlotFunctionDialog } from "./plot-function-dialog";
import {
    DOT_RADIUS_OPTIONS,
    STROKE_WIDTH_OPTIONS,
    type CurveDrawMode,
    type FigureSelection,
    type FigureSelectionItem,
    type FigureTool,
} from "./types";

interface FigureSpecEditorProps {
    value: FigureSpec;
    onChange: (next: FigureSpec) => void;
    compact?: boolean;
    fillHeight?: boolean;
    onScaleApplied?: () => void;
}

const MAX_UNDO_STEPS = 30;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 5;

const TOOLS: Array<{ id: FigureTool; label: string; icon: typeof MousePointer2 }> = [
    { id: "select", label: "选择/移动", icon: MousePointer2 },
    { id: "add-point", label: "加点", icon: MapPin },
    { id: "add-segment", label: "连线", icon: Slash },
    { id: "add-angle", label: "标角/直角", icon: Compass },
    { id: "add-circle", label: "画圆", icon: CircleIcon },
    { id: "add-curve", label: "画曲线", icon: Spline },
    { id: "add-axes", label: "坐标系", icon: Axis3d },
    { id: "add-label", label: "加文本", icon: Type },
];

/**
 * 2D 平面图「图结构」可视化编辑器。
 * 支持画布自由绘制、交叉点与几何吸附、点击两条线自动标角/直角、双击元素修改参数及全屏高倍放大。
 */
export function FigureSpecEditor({
    value,
    onChange,
    compact = false,
    fillHeight = false,
    onScaleApplied,
}: FigureSpecEditorProps) {
    const [tool, setTool] = useState<FigureTool>("select");
    const [toolSession, setToolSession] = useState(0);
    const [segmentStyle, setSegmentStyle] = useState<"solid" | "dashed">("solid");
    const [strokeWidth, setStrokeWidth] = useState<number>(2);
    const [dotRadius, setDotRadius] = useState<number>(2.8);
    const [curveMode, setCurveMode] = useState<CurveDrawMode>("smooth");
    const [autoLabelCurve, setAutoLabelCurve] = useState(true);
    const [plotDialogOpen, setPlotDialogOpen] = useState(false);
    const [showGrid, setShowGrid] = useState(false);
    const [snapToGrid, setSnapToGrid] = useState(false);
    const [snapToAxesGrid, setSnapToAxesGrid] = useState(true);
    const [boxSelectMode, setBoxSelectMode] = useState(false);
    const [zoom, setZoom] = useState<number>(1);
    const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [selections, setSelections] = useState<FigureSelectionItem[]>([]);
    const [editingElement, setEditingElement] = useState<FigureSelection>(null);
    const [undoStack, setUndoStack] = useState<FigureSpec[]>([]);

    const handleSpecChange = useCallback(
        (next: FigureSpec, recordUndo: boolean = true) => {
            if (recordUndo) {
                setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), value]);
            }
            onChange(next);
        },
        [onChange, value]
    );

    const handleUndo = () => {
        if (undoStack.length === 0) return;
        const previous = undoStack[undoStack.length - 1];
        setUndoStack((prev) => prev.slice(0, -1));
        onChange(previous);
        setSelections([]);
        setEditingElement(null);
    };

    const handleClear = () => {
        handleSpecChange(
            createEmptyFigureSpec(
                value.width || DEFAULT_FIGURE_WIDTH,
                value.height || DEFAULT_FIGURE_HEIGHT
            ),
            true
        );
        setSelections([]);
        setEditingElement(null);
        setPanOffset({ x: 0, y: 0 });
    };

    const handleSelectTool = (nextTool: FigureTool) => {
        setTool(nextTool);
        setToolSession((s) => s + 1);
        if (nextTool !== "select" && boxSelectMode) {
            setBoxSelectMode(false);
        }
        if (nextTool === "add-axes" && !value.axes) {
            const w = value.width || DEFAULT_FIGURE_WIDTH;
            const h = value.height || DEFAULT_FIGURE_HEIGHT;
            handleSpecChange({ ...value, axes: createDefaultFigureAxes(w, h, "full") }, true);
            setSelections([{ kind: "axes" }]);
        }
    };

    const handleToggleCurveMode = () => {
        const nextMode: CurveDrawMode = curveMode === "smooth" ? "parabola" : "smooth";
        setCurveMode(nextMode);
        setToolSession((s) => s + 1);
        if (nextMode === "parabola") {
            if (!value.axes) {
                const w = value.width || DEFAULT_FIGURE_WIDTH;
                const h = value.height || DEFAULT_FIGURE_HEIGHT;
                handleSpecChange({ ...value, axes: createDefaultFigureAxes(w, h, "full") }, true);
            }
            if (!snapToGrid) {
                setSnapToGrid(true);
            }
        }
    };

    // 支持 Delete / Backspace 快捷删除、Escape 清空选中、Ctrl+A 全选图元
    useEffect(() => {
        if (editingElement) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.isContentEditable)
            ) {
                return;
            }
            if ((e.key === "Delete" || e.key === "Backspace") && selections.length > 0) {
                e.preventDefault();
                handleSpecChange(removeSelectionsFromSpec(value, selections), true);
                setSelections([]);
                return;
            }
            if (e.key === "Escape" && selections.length > 0 && tool === "select") {
                setSelections([]);
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && tool === "select") {
                const all: FigureSelectionItem[] = [
                    ...value.points.map((_, index) => ({ kind: "point" as const, index })),
                    ...value.segments.map((_, index) => ({ kind: "segment" as const, index })),
                    ...value.circles.map((_, index) => ({ kind: "circle" as const, index })),
                    ...value.arcs.map((_, index) => ({ kind: "arc" as const, index })),
                    ...(value.curves ?? []).map((_, index) => ({ kind: "curve" as const, index })),
                    ...value.labels.map((_, index) => ({ kind: "label" as const, index })),
                    ...(value.axes ? [{ kind: "axes" as const }] : []),
                ];
                if (all.length > 0) {
                    e.preventDefault();
                    setSelections(all);
                }
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [selections, editingElement, tool, value, handleSpecChange]);

    const curvesCount = (value.curves ?? []).length;
    const singleSelection = selections.length === 1 ? selections[0] : null;
    const hasSelectedStrokes = selections.some(
        (s) =>
            s.kind === "segment" ||
            s.kind === "circle" ||
            s.kind === "arc" ||
            s.kind === "curve"
    );
    const hasSelectedPoints = selections.some((s) => s.kind === "point");
    const hasAnyElement =
        Boolean(value.axes) ||
        value.points.length > 0 ||
        value.segments.length > 0 ||
        value.circles.length > 0 ||
        value.arcs.length > 0 ||
        curvesCount > 0 ||
        value.labels.length > 0;

    const applyZoom = useCallback((nextZoom: number) => {
        setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom)));
    }, []);

    const cycleZoom = () => {
        const next =
            zoom < 1
                ? 1
                : zoom < 1.5
                ? 1.5
                : zoom < 2
                ? 2
                : zoom < 3
                ? 3
                : zoom < 4
                ? 4
                : zoom < 5
                ? 5
                : 1;
        applyZoom(next);
    };

    const handleFitToContent = () => {
        const fitted = normalizeFigureSpecBounds(value, { tight: true });
        if (fitted !== value) {
            handleSpecChange(fitted, true);
        }
        setPanOffset({ x: 0, y: 0 });
        setZoom(1);
    };

    const handleScaleFigure = (factor: number) => {
        if (!hasAnyElement) return;
        const scaled = scaleFigureSpec(value, factor);
        if (scaled !== value) {
            handleSpecChange(scaled, true);
            onScaleApplied?.();
        }
    };

    const renderWorkspace = (fullscreenMode: boolean) => (
        <div
            className={
                fullscreenMode || fillHeight
                    ? "flex flex-col h-full min-h-0 gap-2.5"
                    : "space-y-2.5"
            }
        >
            {/* 顶部工具栏 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 p-2 shrink-0">
                <div className="flex flex-wrap items-center gap-1">
                    {TOOLS.map((item) => {
                        const Icon = item.icon;
                        const active = tool === item.id;
                        return (
                            <Button
                                key={item.id}
                                type="button"
                                variant={active ? "default" : "ghost"}
                                size="sm"
                                onClick={() => handleSelectTool(item.id)}
                                className="h-7 px-2 text-xs gap-1"
                            >
                                <Icon className="h-3.5 w-3.5" />
                                <span>{item.label}</span>
                            </Button>
                        );
                    })}

                    {tool === "select" && (
                        <Button
                            type="button"
                            variant={boxSelectMode ? "secondary" : "outline"}
                            size="sm"
                            aria-pressed={boxSelectMode}
                            onClick={() => setBoxSelectMode((prev) => !prev)}
                            className="h-7 px-2 text-xs gap-1 ml-1"
                            title="开启框选模式（也可按住 Shift 拖拽或 Ctrl/Shift+点击多选）"
                        >
                            <BoxSelect className="h-3.5 w-3.5" />
                            <span>{boxSelectMode ? "框选: 开" : "框选"}</span>
                        </Button>
                    )}

                    {(tool === "add-point" || tool === "add-circle") && (
                        <select
                            value={String(dotRadius)}
                            onChange={(e) => {
                                const nextDr = Number(e.target.value);
                                if (Number.isFinite(nextDr) && nextDr > 0) {
                                    setDotRadius(nextDr);
                                }
                            }}
                            aria-label="点大小"
                            title="设置新添加点的圆点半径大小"
                            className="h-7 rounded-md border bg-background px-1.5 text-xs ml-1"
                        >
                            {DOT_RADIUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={String(opt.value)}>
                                    点: {opt.label}
                                </option>
                            ))}
                        </select>
                    )}

                    {(tool === "add-segment" || tool === "add-circle" || tool === "add-curve") && (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    setSegmentStyle((prev) => (prev === "solid" ? "dashed" : "solid"))
                                }
                                className="h-7 px-2 text-xs ml-1"
                                title="切换新绘制线条的实线/虚线样式"
                            >
                                {segmentStyle === "dashed" ? "当前: 虚线" : "当前: 实线"}
                            </Button>
                            <select
                                value={String(strokeWidth)}
                                onChange={(e) => {
                                    const nextSw = Number(e.target.value);
                                    if (Number.isFinite(nextSw) && nextSw > 0) {
                                        setStrokeWidth(nextSw);
                                    }
                                }}
                                aria-label="线条粗细"
                                title="设置新绘制线条/圆/曲线的粗细"
                                className="h-7 rounded-md border bg-background px-1.5 text-xs"
                            >
                                {STROKE_WIDTH_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={String(opt.value)}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </>
                    )}

                    {tool === "add-curve" && (
                        <>
                            <Button
                                type="button"
                                variant={curveMode === "parabola" ? "secondary" : "outline"}
                                size="sm"
                                onClick={handleToggleCurveMode}
                                className="h-7 px-2 text-xs"
                                title="切换普通平滑曲线或坐标系多点抛物线拟合"
                            >
                                {curveMode === "parabola" ? "模式: 抛物线拟合" : "模式: 平滑曲线"}
                            </Button>
                            {curveMode === "parabola" && (
                                <Button
                                    type="button"
                                    variant={autoLabelCurve ? "secondary" : "outline"}
                                    size="sm"
                                    onClick={() => setAutoLabelCurve((prev) => !prev)}
                                    className="h-7 px-2 text-xs"
                                    title="拟合抛物线时自动添加解析式文本标注"
                                >
                                    {autoLabelCurve ? "标式: 开" : "标式: 关"}
                                </Button>
                            )}
                        </>
                    )}

                    {(tool === "add-curve" || tool === "add-axes") && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPlotDialogOpen(true)}
                            className="h-7 px-2 text-xs gap-1 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                            title="输入解析式（如 y = x^2 - 2x）直接生成函数图像"
                        >
                            <FunctionSquare className="h-3.5 w-3.5" />
                            <span>输入解析式</span>
                        </Button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                    {/* 缩放控制（25% ~ 500%） */}
                    <div className="flex items-center rounded-md border bg-background px-0.5 mr-1">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => applyZoom(Math.max(MIN_ZOOM, Math.round((zoom - 0.25) * 100) / 100))}
                            disabled={zoom <= MIN_ZOOM}
                            className="h-6 w-6 p-0"
                            aria-label="缩小画布"
                            title="缩小画布以查看更多区域（最小 25%，也可用 Ctrl + 滚轮）"
                        >
                            <ZoomOut className="h-3.5 w-3.5" />
                        </Button>
                        <button
                            type="button"
                            onClick={cycleZoom}
                            className="px-1.5 text-[11px] font-mono text-muted-foreground hover:text-foreground min-w-[44px] text-center"
                            title="点击循环切换倍率（最大 500%，或 Ctrl + 滚轮缩放）"
                        >
                            {Math.round(zoom * 100)}%
                        </button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => applyZoom(Math.min(MAX_ZOOM, Math.round((zoom + 0.25) * 100) / 100))}
                            disabled={zoom >= MAX_ZOOM}
                            className="h-6 w-6 p-0"
                            aria-label="放大画布"
                            title="放大画布（最大 500%）"
                        >
                            <ZoomIn className="h-3.5 w-3.5" />
                        </Button>
                    </div>

                    <Button
                        type="button"
                        variant={showGrid ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => setShowGrid((prev) => !prev)}
                        className="h-7 px-2 text-xs gap-1"
                        title="显示/隐藏 20px 参考网格"
                    >
                        <Grid3x3 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">网格</span>
                    </Button>
                    <Button
                        type="button"
                        variant={snapToGrid ? "secondary" : "ghost"}
                        size="sm"
                        aria-pressed={snapToGrid}
                        onClick={() => {
                            setSnapToGrid((prev) => {
                                const next = !prev;
                                if (next) setShowGrid(true);
                                return next;
                            });
                        }}
                        className="h-7 px-2 text-xs gap-1"
                        title="开启或关闭网格交叉点吸附（20px 交叉点）"
                    >
                        <Magnet className="h-3.5 w-3.5" />
                        <span>{snapToGrid ? "网格吸附: 开" : "网格吸附: 关"}</span>
                    </Button>
                    {value.axes && (
                        <Button
                            type="button"
                            variant={snapToAxesGrid ? "secondary" : "ghost"}
                            size="sm"
                            aria-pressed={snapToAxesGrid}
                            onClick={() => setSnapToAxesGrid((prev) => !prev)}
                            className="h-7 px-2 text-xs gap-1"
                            title="开启或关闭坐标系整点刻度交点吸附"
                        >
                            <Crosshair className="h-3.5 w-3.5" />
                            <span>{snapToAxesGrid ? "整点吸附: 开" : "整点吸附: 关"}</span>
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleUndo}
                        disabled={undoStack.length === 0}
                        className="h-7 px-2 text-xs gap-1"
                        title="撤销上一步"
                    >
                        <Undo2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">撤销</span>
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleClear}
                        className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-destructive"
                        title="清空全部元素"
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">清空</span>
                    </Button>

                    <div className="h-4 w-px bg-border mx-1" aria-hidden="true" />

                    <Button
                        type="button"
                        variant={fullscreenMode ? "default" : "outline"}
                        size="sm"
                        onClick={() => setIsFullscreen((prev) => !prev)}
                        className={
                            fullscreenMode
                                ? "h-7 px-2.5 text-xs gap-1.5 font-medium bg-slate-900 text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 shadow-sm"
                                : "h-7 px-2.5 text-xs gap-1.5 font-medium border-emerald-500/50 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 hover:text-emerald-800 dark:text-emerald-300"
                        }
                        aria-label={fullscreenMode ? "退出全屏" : "全屏放大"}
                        title={fullscreenMode ? "退出全屏编辑（Esc）" : "全屏放大编辑"}
                    >
                        {fullscreenMode ? (
                            <Minimize2 className="h-3.5 w-3.5" />
                        ) : (
                            <Maximize2 className="h-3.5 w-3.5" />
                        )}
                        <span>{fullscreenMode ? "退出全屏" : "全屏放大"}</span>
                    </Button>
                </div>
            </div>

            {/* 交互画布（完整宽度） */}
            <FigureCanvas
                key={fullscreenMode ? "fs" : "norm"}
                spec={value}
                tool={tool}
                toolSession={toolSession}
                segmentStyle={segmentStyle}
                strokeWidth={strokeWidth}
                dotRadius={dotRadius}
                curveMode={curveMode}
                autoLabelCurve={autoLabelCurve}
                showGrid={showGrid}
                snapToGrid={snapToGrid}
                snapToAxesGrid={snapToAxesGrid}
                boxSelectMode={boxSelectMode}
                gridStep={DEFAULT_GRID_STEP}
                zoom={zoom}
                panOffset={panOffset}
                fullscreen={fullscreenMode}
                fillHeight={fillHeight}
                onZoomChange={applyZoom}
                onPanChange={setPanOffset}
                selections={selections}
                onSelectionsChange={setSelections}
                onEditElement={setEditingElement}
                onChange={handleSpecChange}
            />

            {/* 底部状态与快捷操作栏 */}
            <div
                className={`flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground px-1 shrink-0 ${
                    compact ? "pt-0" : ""
                }`}
            >
                <div className="flex flex-wrap items-center gap-2">
                    <span>
                        {value.points.length} 点 · {value.segments.length} 线 ·{" "}
                        {value.circles.length + value.arcs.length} 圆/弧 · {curvesCount} 曲线 ·{" "}
                        {value.labels.length} 文本
                    </span>
                    {singleSelection && (
                        <div className="inline-flex items-center gap-1 rounded-md border bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-2 py-0.5">
                            <span className="font-medium">
                                已选中：{formatSelectionsSummary(value, selections)}
                            </span>
                            <button
                                type="button"
                                onClick={() => setEditingElement(singleSelection)}
                                className="inline-flex items-center gap-0.5 ml-1 underline hover:opacity-80"
                            >
                                <Pencil className="h-2.5 w-2.5" />
                                修改参数
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    handleSpecChange(removeSelectionsFromSpec(value, selections), true);
                                    setSelections([]);
                                }}
                                className="ml-1 text-destructive hover:opacity-80"
                                title="删除选中元素（Delete）"
                                aria-label="删除选中元素"
                            >
                                <Trash2 className="h-3 w-3" />
                            </button>
                        </div>
                    )}
                    {selections.length > 1 && (
                        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-md border bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-2 py-0.5">
                            <span className="font-medium">
                                已选中：{formatSelectionsSummary(value, selections)}
                            </span>
                            {hasSelectedStrokes && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            handleSpecChange(
                                                updateSelectionsStyleInSpec(value, selections, {
                                                    style: "solid",
                                                }),
                                                true
                                            )
                                        }
                                        className="rounded border border-emerald-500/30 bg-background/80 px-1.5 py-0.5 text-[10px] hover:bg-background"
                                    >
                                        设为实线
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            handleSpecChange(
                                                updateSelectionsStyleInSpec(value, selections, {
                                                    style: "dashed",
                                                }),
                                                true
                                            )
                                        }
                                        className="rounded border border-emerald-500/30 bg-background/80 px-1.5 py-0.5 text-[10px] hover:bg-background"
                                    >
                                        设为虚线
                                    </button>
                                    <select
                                        defaultValue=""
                                        aria-label="批量修改线宽"
                                        onChange={(e) => {
                                            const sw = Number(e.target.value);
                                            if (Number.isFinite(sw) && sw > 0) {
                                                handleSpecChange(
                                                    updateSelectionsStyleInSpec(value, selections, {
                                                        strokeWidth: sw,
                                                    }),
                                                    true
                                                );
                                            }
                                            e.target.value = "";
                                        }}
                                        className="h-5 rounded border border-emerald-500/30 bg-background/90 px-1 text-[10px]"
                                    >
                                        <option value="" disabled>
                                            改线宽
                                        </option>
                                        {STROKE_WIDTH_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={String(opt.value)}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </>
                            )}
                            {hasSelectedPoints && (
                                <select
                                    defaultValue=""
                                    aria-label="批量修改点大小"
                                    onChange={(e) => {
                                        const dr = Number(e.target.value);
                                        if (Number.isFinite(dr) && dr > 0) {
                                            handleSpecChange(
                                                updateSelectionsStyleInSpec(value, selections, {
                                                    showDot: true,
                                                    dotRadius: dr,
                                                }),
                                                true
                                            );
                                        }
                                        e.target.value = "";
                                    }}
                                    className="h-5 rounded border border-emerald-500/30 bg-background/90 px-1 text-[10px]"
                                >
                                    <option value="" disabled>
                                        改点大小
                                    </option>
                                    {DOT_RADIUS_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={String(opt.value)}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            )}
                            <button
                                type="button"
                                onClick={() => setSelections([])}
                                className="underline hover:opacity-80"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    handleSpecChange(removeSelectionsFromSpec(value, selections), true);
                                    setSelections([]);
                                }}
                                className="text-destructive hover:opacity-80"
                                title="批量删除选中元素（Delete）"
                                aria-label="批量删除选中元素"
                            >
                                <Trash2 className="h-3 w-3" />
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center rounded border bg-background/70 px-1">
                        <Scaling className="h-3 w-3 text-muted-foreground mr-1" />
                        <span className="text-[10px] text-muted-foreground mr-1">整体缩放</span>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={!hasAnyElement}
                            onClick={() => handleScaleFigure(0.85)}
                            className="h-5 w-5 p-0 text-xs"
                            aria-label="整体缩小图形"
                            title="按比例缩小整幅图形（相对题干更小）"
                        >
                            -
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={!hasAnyElement}
                            onClick={() => handleScaleFigure(1.2)}
                            className="h-5 w-5 p-0 text-xs"
                            aria-label="整体放大图形"
                            title="按比例放大整幅图形（相对题干更大）"
                        >
                            +
                        </Button>
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleFitToContent}
                        className="h-6 px-1.5 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                        title="紧贴图形自动调整画布尺寸并居中视图"
                    >
                        <Scan className="h-3 w-3" />
                        <span>适应图形</span>
                    </Button>
                    <span>画布</span>
                    <NumericTextInput
                        min={100}
                        max={4000}
                        integer
                        value={value.width || DEFAULT_FIGURE_WIDTH}
                        onValueChange={(nextWidth) => {
                            onScaleApplied?.();
                            handleSpecChange({ ...value, width: nextWidth }, false);
                        }}
                        aria-label="画布宽度"
                        className="h-6 w-14 px-1 text-[11px] font-mono text-center"
                    />
                    <span>×</span>
                    <NumericTextInput
                        min={100}
                        max={4000}
                        integer
                        value={value.height || DEFAULT_FIGURE_HEIGHT}
                        onValueChange={(nextHeight) => {
                            onScaleApplied?.();
                            handleSpecChange({ ...value, height: nextHeight }, false);
                        }}
                        aria-label="画布高度"
                        className="h-6 w-14 px-1 text-[11px] font-mono text-center"
                    />
                </div>
            </div>
        </div>
    );

    return (
        <>
            {!isFullscreen && renderWorkspace(false)}

            {/* 全屏放大工作区：基于 Radix Dialog Portal 确保在任意弹窗/页面内均能铺满视口并保持焦点正常 */}
            <DialogPrimitive.Root open={isFullscreen} onOpenChange={setIsFullscreen}>
                <DialogPrimitive.Portal>
                    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xs" />
                    <DialogPrimitive.Content
                        onPointerDownOutside={(e) => e.preventDefault()}
                        className="fixed inset-0 z-50 w-screen h-screen bg-background p-3 sm:p-4 flex flex-col outline-none"
                    >
                        <DialogPrimitive.Title className="sr-only">
                            平面图全屏编辑器
                        </DialogPrimitive.Title>
                        <DialogPrimitive.Description className="sr-only">
                            全屏放大查看并编辑几何图形，支持双击元素修改参数与自动标角。
                        </DialogPrimitive.Description>
                        {isFullscreen && renderWorkspace(true)}
                    </DialogPrimitive.Content>
                </DialogPrimitive.Portal>
            </DialogPrimitive.Root>

            {/* 双击画布图元弹出的参数编辑弹窗（挂载在全屏工作区之后，确保层级始终在最上层） */}
            <FigureElementEditorDialog
                target={editingElement}
                spec={value}
                onClose={() => setEditingElement(null)}
                onChange={handleSpecChange}
                onDeleted={() => setSelections([])}
            />

            {/* 输入函数解析式直接绘图的弹窗 */}
            {plotDialogOpen && (
                <PlotFunctionDialog
                    open={plotDialogOpen}
                    onOpenChange={setPlotDialogOpen}
                    spec={value}
                    defaultStyle={segmentStyle}
                    defaultStrokeWidth={strokeWidth}
                    onApply={(nextSpec, selectCurveIdx) => {
                        handleSpecChange(nextSpec, true);
                        setSelections([{ kind: "curve", index: selectCurveIdx }]);
                    }}
                />
            )}
        </>
    );
}
