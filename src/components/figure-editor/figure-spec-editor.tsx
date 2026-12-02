"use client";

import { useState } from "react";
import {
    Circle as CircleIcon,
    Grid3x3,
    Magnet,
    MapPin,
    MousePointer2,
    Slash,
    Spline,
    Trash2,
    Type,
    Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    createEmptyFigureSpec,
    DEFAULT_FIGURE_HEIGHT,
    DEFAULT_FIGURE_WIDTH,
    type FigureSpec,
} from "@/lib/figure-spec";
import { DEFAULT_GRID_STEP, FigureCanvas } from "./figure-canvas";
import { FigureElementsPanel } from "./figure-elements-panel";
import type { FigureElementTab, FigureSelection, FigureTool } from "./types";

interface FigureSpecEditorProps {
    value: FigureSpec;
    onChange: (next: FigureSpec) => void;
    compact?: boolean;
}

const MAX_UNDO_STEPS = 30;

/**
 * 2D 平面图「图结构」可视化编辑器。
 * 支持画布点击/拖拽、交叉点吸附开关、曲线绘制、精确长度/角度设置与数学符号标注。
 */
export function FigureSpecEditor({ value, onChange, compact = false }: FigureSpecEditorProps) {
    const [tool, setTool] = useState<FigureTool>("select");
    const [segmentStyle, setSegmentStyle] = useState<"solid" | "dashed">("solid");
    const [showGrid, setShowGrid] = useState(true);
    const [snapToGrid, setSnapToGrid] = useState(true);
    const [selection, setSelection] = useState<FigureSelection>(null);
    const [activeTab, setActiveTab] = useState<FigureElementTab>("points");
    const [undoStack, setUndoStack] = useState<FigureSpec[]>([]);
    const [focusLabelIndex, setFocusLabelIndex] = useState<number | null>(null);

    const handleSpecChange = (next: FigureSpec, recordUndo: boolean = true) => {
        if (recordUndo) {
            setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), value]);
        }
        onChange(next);
    };

    const handleUndo = () => {
        if (undoStack.length === 0) return;
        const previous = undoStack[undoStack.length - 1];
        setUndoStack((prev) => prev.slice(0, -1));
        onChange(previous);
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
    };

    const handleSelect = (sel: FigureSelection) => {
        setSelection(sel);
        if (!sel) return;
        if (sel.kind === "point") setActiveTab("points");
        else if (sel.kind === "segment") setActiveTab("segments");
        else if (sel.kind === "circle" || sel.kind === "arc") setActiveTab("circles");
        else if (sel.kind === "curve") setActiveTab("curves");
        else if (sel.kind === "label") setActiveTab("labels");
    };

    const tools: Array<{ id: FigureTool; label: string; icon: typeof MousePointer2 }> = [
        { id: "select", label: "选择/移动", icon: MousePointer2 },
        { id: "add-point", label: "加点", icon: MapPin },
        { id: "add-segment", label: "连线", icon: Slash },
        { id: "add-circle", label: "画圆", icon: CircleIcon },
        { id: "add-curve", label: "画曲线", icon: Spline },
        { id: "add-label", label: "加文本", icon: Type },
    ];

    const curvesCount = (value.curves ?? []).length;

    return (
        <div className="space-y-3">
            {/* 工具栏 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 p-2">
                <div className="flex flex-wrap items-center gap-1">
                    {tools.map((item) => {
                        const Icon = item.icon;
                        const active = tool === item.id;
                        return (
                            <Button
                                key={item.id}
                                type="button"
                                variant={active ? "default" : "ghost"}
                                size="sm"
                                onClick={() => setTool(item.id)}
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
                </div>

                <div className="flex flex-wrap items-center gap-1">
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
                        <span>{snapToGrid ? "吸附: 开" : "吸附: 关"}</span>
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
                </div>
            </div>

            {/* 画布 + 结构化面板 */}
            <div className={compact ? "space-y-3" : "grid gap-4 lg:grid-cols-12 items-start"}>
                <div className={compact ? "" : "lg:col-span-6"}>
                    <FigureCanvas
                        key={tool}
                        spec={value}
                        tool={tool}
                        segmentStyle={segmentStyle}
                        showGrid={showGrid}
                        snapToGrid={snapToGrid}
                        gridStep={DEFAULT_GRID_STEP}
                        selection={selection}
                        onSelect={handleSelect}
                        onChange={handleSpecChange}
                        onRequestFocusLabel={(idx) => {
                            setActiveTab("labels");
                            setFocusLabelIndex(idx);
                        }}
                    />
                    {/* 画布尺寸微调 */}
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground px-1">
                        <span>
                            {value.points.length} 点 · {value.segments.length} 线 ·{" "}
                            {value.circles.length + value.arcs.length} 圆/弧 · {curvesCount} 曲线 ·{" "}
                            {value.labels.length} 文本
                        </span>
                        <div className="flex items-center gap-1.5">
                            <span>画布</span>
                            <Input
                                type="number"
                                min={100}
                                max={800}
                                value={Math.round(value.width || DEFAULT_FIGURE_WIDTH)}
                                onChange={(e) =>
                                    handleSpecChange(
                                        { ...value, width: Math.max(100, Math.min(800, Number(e.target.value) || DEFAULT_FIGURE_WIDTH)) },
                                        false
                                    )
                                }
                                aria-label="画布宽度"
                                className="h-6 w-14 px-1 text-[11px] font-mono text-center"
                            />
                            <span>×</span>
                            <Input
                                type="number"
                                min={100}
                                max={800}
                                value={Math.round(value.height || DEFAULT_FIGURE_HEIGHT)}
                                onChange={(e) =>
                                    handleSpecChange(
                                        { ...value, height: Math.max(100, Math.min(800, Number(e.target.value) || DEFAULT_FIGURE_HEIGHT)) },
                                        false
                                    )
                                }
                                aria-label="画布高度"
                                className="h-6 w-14 px-1 text-[11px] font-mono text-center"
                            />
                        </div>
                    </div>
                </div>

                <div className={compact ? "" : "lg:col-span-6"}>
                    <FigureElementsPanel
                        spec={value}
                        activeTab={activeTab}
                        onTabChange={setActiveTab}
                        selection={selection}
                        onSelect={handleSelect}
                        onChange={handleSpecChange}
                        focusLabelIndex={focusLabelIndex}
                        onFocusedLabel={() => setFocusLabelIndex(null)}
                    />
                </div>
            </div>
        </div>
    );
}
