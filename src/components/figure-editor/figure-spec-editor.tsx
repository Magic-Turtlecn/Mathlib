"use client";

import { useCallback, useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
    Axis3d,
    Circle as CircleIcon,
    Compass,
    FunctionSquare,
    Grid3x3,
    Magnet,
    MapPin,
    Maximize2,
    Minimize2,
    MousePointer2,
    Pencil,
    Scan,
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
    type FigureSpec,
} from "@/lib/figure-spec";
import { DEFAULT_GRID_STEP, FigureCanvas } from "./figure-canvas";
import { FigureElementEditorDialog } from "./figure-element-editor-dialog";
import { formatSelectionSummary, removeSelectionFromSpec } from "./figure-spec-mutations";
import { NumericTextInput } from "./numeric-text-input";
import { PlotFunctionDialog } from "./plot-function-dialog";
import type { CurveDrawMode, FigureSelection, FigureTool } from "./types";

interface FigureSpecEditorProps {
    value: FigureSpec;
    onChange: (next: FigureSpec) => void;
    compact?: boolean;
    fillHeight?: boolean;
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
}: FigureSpecEditorProps) {
    const [tool, setTool] = useState<FigureTool>("select");
    const [toolSession, setToolSession] = useState(0);
    const [segmentStyle, setSegmentStyle] = useState<"solid" | "dashed">("solid");
    const [curveMode, setCurveMode] = useState<CurveDrawMode>("smooth");
    const [autoLabelCurve, setAutoLabelCurve] = useState(true);
    const [plotDialogOpen, setPlotDialogOpen] = useState(false);
    const [showGrid, setShowGrid] = useState(false);
    const [snapToGrid, setSnapToGrid] = useState(false);
    const [zoom, setZoom] = useState<number>(1);
    const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [selection, setSelection] = useState<FigureSelection>(null);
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
        setSelection(null);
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
        setSelection(null);
        setEditingElement(null);
        setPanOffset({ x: 0, y: 0 });
    };

    const handleSelectTool = (nextTool: FigureTool) => {
        setTool(nextTool);
        setToolSession((s) => s + 1);
        if (nextTool === "add-axes" && !value.axes) {
            const w = value.width || DEFAULT_FIGURE_WIDTH;
            const h = value.height || DEFAULT_FIGURE_HEIGHT;
            handleSpecChange({ ...value, axes: createDefaultFigureAxes(w, h, "full") }, true);
            setSelection({ kind: "axes" });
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

    // 支持 Delete / Backspace 快捷删除当前选中图元
    useEffect(() => {
        if (!selection || editingElement) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Delete" && e.key !== "Backspace") return;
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
            e.preventDefault();
            handleSpecChange(removeSelectionFromSpec(value, selection), true);
            setSelection(null);
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [selection, editingElement, value, handleSpecChange]);

    const curvesCount = (value.curves ?? []).length;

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

                    {(tool === "add-segment" || tool === "add-circle" || tool === "add-curve") && (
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
                curveMode={curveMode}
                autoLabelCurve={autoLabelCurve}
                showGrid={showGrid}
                snapToGrid={snapToGrid}
                gridStep={DEFAULT_GRID_STEP}
                zoom={zoom}
                panOffset={panOffset}
                fullscreen={fullscreenMode}
                fillHeight={fillHeight}
                onZoomChange={applyZoom}
                onPanChange={setPanOffset}
                selection={selection}
                onSelect={setSelection}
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
                    {selection && (
                        <div className="inline-flex items-center gap-1 rounded-md border bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-2 py-0.5">
                            <span className="font-medium">
                                已选中：{formatSelectionSummary(value, selection)}
                            </span>
                            <button
                                type="button"
                                onClick={() => setEditingElement(selection)}
                                className="inline-flex items-center gap-0.5 ml-1 underline hover:opacity-80"
                            >
                                <Pencil className="h-2.5 w-2.5" />
                                修改参数
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    handleSpecChange(removeSelectionFromSpec(value, selection), true);
                                    setSelection(null);
                                }}
                                className="ml-1 text-destructive hover:opacity-80"
                                title="删除选中元素（Delete）"
                                aria-label="删除选中元素"
                            >
                                <Trash2 className="h-3 w-3" />
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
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
                        onValueChange={(nextWidth) =>
                            handleSpecChange({ ...value, width: nextWidth }, false)
                        }
                        aria-label="画布宽度"
                        className="h-6 w-14 px-1 text-[11px] font-mono text-center"
                    />
                    <span>×</span>
                    <NumericTextInput
                        min={100}
                        max={4000}
                        integer
                        value={value.height || DEFAULT_FIGURE_HEIGHT}
                        onValueChange={(nextHeight) =>
                            handleSpecChange({ ...value, height: nextHeight }, false)
                        }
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
                onDeleted={() => setSelection(null)}
            />

            {/* 输入函数解析式直接绘图的弹窗 */}
            {plotDialogOpen && (
                <PlotFunctionDialog
                    open={plotDialogOpen}
                    onOpenChange={setPlotDialogOpen}
                    spec={value}
                    defaultStyle={segmentStyle}
                    onApply={(nextSpec, selectCurveIdx) => {
                        handleSpecChange(nextSpec, true);
                        setSelection({ kind: "curve", index: selectCurveIdx });
                    }}
                />
            )}
        </>
    );
}
