"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    buildArcPathD,
    buildCurvePathD,
    computeAutoPointLabelOffset,
    DEFAULT_FIGURE_HEIGHT,
    DEFAULT_FIGURE_WIDTH,
    getNextPointId,
    resolveCircleCenter,
    resolveCircleRadius,
    type FigureCurvePoint,
    type FigurePoint,
    type FigureSpec,
} from "@/lib/figure-spec";
import type { FigureSelection, FigureTool } from "./types";

interface FigureCanvasProps {
    spec: FigureSpec;
    tool: FigureTool;
    segmentStyle: "solid" | "dashed";
    showGrid: boolean;
    snapToGrid: boolean;
    gridStep?: number;
    selection: FigureSelection;
    onSelect: (sel: FigureSelection) => void;
    onChange: (next: FigureSpec, recordUndo?: boolean) => void;
    onRequestFocusLabel?: (index: number) => void;
}

export const DEFAULT_GRID_STEP = 20;

function round1(val: number): number {
    return Math.round(val * 10) / 10;
}

/**
 * 将屏幕指针坐标精准换算为 SVG viewBox 坐标。
 * 优先使用浏览器原生的 getScreenCTM().inverse()；若环境不支持（如单测 jsdom），
 * 则按 preserveAspectRatio="xMidYMid meet" 的实际缩放与居中留白进行精确换算。
 */
export function clientPointToSvgCoords(
    svgEl: SVGSVGElement | null,
    clientX: number,
    clientY: number,
    viewBoxWidth: number,
    viewBoxHeight: number,
    options?: { snapToGrid?: boolean; gridStep?: number }
): { x: number; y: number } {
    if (!svgEl) return { x: viewBoxWidth / 2, y: viewBoxHeight / 2 };

    let rawX: number | null = null;
    let rawY: number | null = null;

    if (typeof svgEl.getScreenCTM === "function" && typeof svgEl.createSVGPoint === "function") {
        const ctm = svgEl.getScreenCTM();
        if (ctm) {
            try {
                const pt = svgEl.createSVGPoint();
                pt.x = clientX;
                pt.y = clientY;
                const transformed = pt.matrixTransform(ctm.inverse());
                if (Number.isFinite(transformed.x) && Number.isFinite(transformed.y)) {
                    rawX = transformed.x;
                    rawY = transformed.y;
                }
            } catch {
                // ignore singular CTM and fall back to rect calculation
            }
        }
    }

    if (rawX === null || rawY === null) {
        const rect = svgEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            return { x: viewBoxWidth / 2, y: viewBoxHeight / 2 };
        }
        // preserveAspectRatio="xMidYMid meet" 下的等比缩放与居中偏移
        const scale = Math.min(rect.width / viewBoxWidth, rect.height / viewBoxHeight);
        const renderedWidth = viewBoxWidth * scale;
        const renderedHeight = viewBoxHeight * scale;
        const offsetX = (rect.width - renderedWidth) / 2;
        const offsetY = (rect.height - renderedHeight) / 2;
        rawX = (clientX - rect.left - offsetX) / scale;
        rawY = (clientY - rect.top - offsetY) / scale;
    }

    const clampedX = Math.max(0, Math.min(viewBoxWidth, rawX));
    const clampedY = Math.max(0, Math.min(viewBoxHeight, rawY));

    if (options?.snapToGrid) {
        const step = options.gridStep && options.gridStep > 0 ? options.gridStep : DEFAULT_GRID_STEP;
        return {
            x: Math.max(0, Math.min(viewBoxWidth, Math.round(clampedX / step) * step)),
            y: Math.max(0, Math.min(viewBoxHeight, Math.round(clampedY / step) * step)),
        };
    }

    return { x: round1(clampedX), y: round1(clampedY) };
}

/** 交互式 2D 图结构画布：支持精准坐标映射、网格交叉点吸附、拖拽点/曲线/文本、连线、画圆与画曲线 */
export function FigureCanvas({
    spec,
    tool,
    segmentStyle,
    showGrid,
    snapToGrid,
    gridStep = DEFAULT_GRID_STEP,
    selection,
    onSelect,
    onChange,
    onRequestFocusLabel,
}: FigureCanvasProps) {
    const svgRef = useRef<SVGSVGElement | null>(null);
    const width = spec.width || DEFAULT_FIGURE_WIDTH;
    const height = spec.height || DEFAULT_FIGURE_HEIGHT;

    const [dragging, setDragging] = useState<
        | { kind: "point"; index: number; recorded: boolean }
        | { kind: "label"; index: number; recorded: boolean }
        | { kind: "curve-point"; curveIndex: number; pointIndex: number; recorded: boolean }
        | null
    >(null);
    const [pendingSegmentFrom, setPendingSegmentFrom] = useState<string | null>(null);
    const [pendingCircleCenter, setPendingCircleCenter] = useState<string | null>(null);
    const [pendingCurvePoints, setPendingCurvePoints] = useState<FigureCurvePoint[]>([]);
    const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number } | null>(null);

    const pointMap = useMemo(() => {
        const map = new Map<string, FigurePoint>();
        for (const pt of spec.points) {
            if (pt.id.trim()) map.set(pt.id.trim(), pt);
        }
        return map;
    }, [spec.points]);

    const toSvgCoords = useCallback(
        (clientX: number, clientY: number) =>
            clientPointToSvgCoords(svgRef.current, clientX, clientY, width, height, {
                snapToGrid,
                gridStep,
            }),
        [width, height, snapToGrid, gridStep]
    );

    const finishPendingCurve = useCallback(() => {
        if (pendingCurvePoints.length < 2) {
            setPendingCurvePoints([]);
            return;
        }
        const nextCurves = [
            ...(spec.curves ?? []),
            {
                points: pendingCurvePoints,
                mode: "smooth" as const,
                style: segmentStyle,
            },
        ];
        onChange({ ...spec, curves: nextCurves }, true);
        onSelect({ kind: "curve", index: nextCurves.length - 1 });
        setPendingCurvePoints([]);
    }, [pendingCurvePoints, spec, segmentStyle, onChange, onSelect]);

    // 按 Enter 完成当前曲线，按 Escape 取消
    useEffect(() => {
        if (tool !== "add-curve" || pendingCurvePoints.length === 0) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Enter") {
                e.preventDefault();
                finishPendingCurve();
            } else if (e.key === "Escape") {
                setPendingCurvePoints([]);
            }
        };
        window.addEventListener("keydown", handleKey);
        return () => window.removeEventListener("keydown", handleKey);
    }, [tool, pendingCurvePoints.length, finishPendingCurve]);

    const findNearestPointIndex = useCallback(
        (x: number, y: number, threshold: number = 14): number => {
            let bestIdx = -1;
            let bestDist = threshold;
            spec.points.forEach((pt, idx) => {
                const d = Math.hypot(pt.x - x, pt.y - y);
                if (d <= bestDist) {
                    bestDist = d;
                    bestIdx = idx;
                }
            });
            return bestIdx;
        },
        [spec.points]
    );

    const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        if (e.button !== 0) return;
        const pos = toSvgCoords(e.clientX, e.clientY);

        if (tool === "add-point") {
            const id = getNextPointId(spec.points);
            const nextPoints = [...spec.points, { id, x: pos.x, y: pos.y, showDot: true }];
            onChange({ ...spec, points: nextPoints }, true);
            onSelect({ kind: "point", index: nextPoints.length - 1 });
            return;
        }

        if (tool === "add-label") {
            const nextLabels = [...spec.labels, { text: "标注", x: pos.x, y: pos.y, fontSize: 14 }];
            onChange({ ...spec, labels: nextLabels }, true);
            const newIdx = nextLabels.length - 1;
            onSelect({ kind: "label", index: newIdx });
            onRequestFocusLabel?.(newIdx);
            return;
        }

        if (tool === "add-curve") {
            const last = pendingCurvePoints[pendingCurvePoints.length - 1];
            if (last && Math.hypot(last.x - pos.x, last.y - pos.y) < 3) {
                return;
            }
            setPendingCurvePoints((prev) => [...prev, pos]);
            return;
        }

        if (tool === "add-segment") {
            const hitIdx = findNearestPointIndex(pos.x, pos.y);
            let targetId: string;
            let nextPoints = spec.points;

            if (hitIdx !== -1) {
                targetId = spec.points[hitIdx].id;
            } else {
                targetId = getNextPointId(spec.points);
                nextPoints = [...spec.points, { id: targetId, x: pos.x, y: pos.y }];
            }

            if (!pendingSegmentFrom || !nextPoints.some((p) => p.id === pendingSegmentFrom)) {
                if (nextPoints !== spec.points) {
                    onChange({ ...spec, points: nextPoints }, true);
                }
                setPendingSegmentFrom(targetId);
            } else if (pendingSegmentFrom === targetId) {
                setPendingSegmentFrom(null);
            } else {
                const nextSegments = [
                    ...spec.segments,
                    { from: pendingSegmentFrom, to: targetId, style: segmentStyle },
                ];
                onChange({ ...spec, points: nextPoints, segments: nextSegments }, true);
                onSelect({ kind: "segment", index: nextSegments.length - 1 });
                setPendingSegmentFrom(null);
            }
            return;
        }

        if (tool === "add-circle") {
            const hitIdx = findNearestPointIndex(pos.x, pos.y);
            if (!pendingCircleCenter || !spec.points.some((p) => p.id === pendingCircleCenter)) {
                let centerId: string;
                let nextPoints = spec.points;
                if (hitIdx !== -1) {
                    centerId = spec.points[hitIdx].id;
                } else {
                    centerId = spec.points.some((p) => p.id === "O")
                        ? getNextPointId(spec.points)
                        : "O";
                    nextPoints = [...spec.points, { id: centerId, x: pos.x, y: pos.y, showDot: true }];
                    onChange({ ...spec, points: nextPoints }, true);
                }
                setPendingCircleCenter(centerId);
            } else {
                const centerPt = pointMap.get(pendingCircleCenter);
                if (centerPt) {
                    const radius = Math.max(10, round1(Math.hypot(pos.x - centerPt.x, pos.y - centerPt.y)));
                    const nextCircles = [
                        ...spec.circles,
                        { center: pendingCircleCenter, r: radius, style: segmentStyle },
                    ];
                    onChange({ ...spec, circles: nextCircles }, true);
                    onSelect({ kind: "circle", index: nextCircles.length - 1 });
                }
                setPendingCircleCenter(null);
            }
            return;
        }

        if (tool === "select") {
            onSelect(null);
        }
    };

    const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        const pos = toSvgCoords(e.clientX, e.clientY);
        setHoverCoord(pos);

        if (!dragging) return;
        if (dragging.kind === "point") {
            const nextPoints = spec.points.map((pt, idx) =>
                idx === dragging.index ? { ...pt, x: pos.x, y: pos.y } : pt
            );
            onChange({ ...spec, points: nextPoints }, !dragging.recorded);
            if (!dragging.recorded) {
                setDragging({ ...dragging, recorded: true });
            }
        } else if (dragging.kind === "label") {
            const nextLabels = spec.labels.map((lbl, idx) =>
                idx === dragging.index ? { ...lbl, x: pos.x, y: pos.y } : lbl
            );
            onChange({ ...spec, labels: nextLabels }, !dragging.recorded);
            if (!dragging.recorded) {
                setDragging({ ...dragging, recorded: true });
            }
        } else if (dragging.kind === "curve-point") {
            const nextCurves = (spec.curves ?? []).map((cv, cIdx) => {
                if (cIdx !== dragging.curveIndex) return cv;
                const nextPts = cv.points.map((pt, pIdx) =>
                    pIdx === dragging.pointIndex ? { x: pos.x, y: pos.y } : pt
                );
                return { ...cv, points: nextPts };
            });
            onChange({ ...spec, curves: nextCurves }, !dragging.recorded);
            if (!dragging.recorded) {
                setDragging({ ...dragging, recorded: true });
            }
        }
    };

    const stopDragging = () => {
        setDragging(null);
    };

    const gridLines = useMemo(() => {
        if (!showGrid) return null;
        const verticals: number[] = [];
        const horizontals: number[] = [];
        for (let x = gridStep; x < width; x += gridStep) verticals.push(x);
        for (let y = gridStep; y < height; y += gridStep) horizontals.push(y);
        return { verticals, horizontals };
    }, [showGrid, width, height, gridStep]);

    const pendingFromPoint = pendingSegmentFrom ? pointMap.get(pendingSegmentFrom) : undefined;
    const pendingCirclePt = pendingCircleCenter ? pointMap.get(pendingCircleCenter) : undefined;

    const previewCurveD = useMemo(() => {
        if (tool !== "add-curve" || pendingCurvePoints.length === 0) return null;
        const pts = hoverCoord ? [...pendingCurvePoints, hoverCoord] : pendingCurvePoints;
        return buildCurvePathD({ points: pts, mode: "smooth", style: segmentStyle });
    }, [tool, pendingCurvePoints, hoverCoord, segmentStyle]);

    return (
        <div className="space-y-1.5">
            <div className="relative flex justify-center overflow-hidden rounded-xl border bg-white shadow-inner p-1">
                <svg
                    ref={svgRef}
                    viewBox={`0 0 ${width} ${height}`}
                    preserveAspectRatio="xMidYMid meet"
                    className="block w-full h-auto max-h-[340px] select-none touch-none"
                    style={{
                        aspectRatio: `${width} / ${height}`,
                        cursor:
                            tool === "select"
                                ? dragging
                                    ? "grabbing"
                                    : "default"
                                : "crosshair",
                    }}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={stopDragging}
                    onDoubleClick={() => {
                        if (tool === "add-curve" && pendingCurvePoints.length >= 2) {
                            finishPendingCurve();
                        }
                    }}
                    onPointerLeave={() => {
                        setHoverCoord(null);
                        stopDragging();
                    }}
                >
                    <defs>
                        <marker
                            id="editor-arrow"
                            viewBox="0 0 10 10"
                            refX="8"
                            refY="5"
                            markerWidth="6"
                            markerHeight="6"
                            orient="auto-start-reverse"
                        >
                            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#000000" />
                        </marker>
                    </defs>

                    {/* 辅助网格与交叉点（仅编辑器内可见，不写入导出 SVG） */}
                    {gridLines && (
                        <g className="pointer-events-none" opacity={0.45}>
                            {gridLines.verticals.map((x) => (
                                <line key={`vx-${x}`} x1={x} y1={0} x2={x} y2={height} stroke="#cbd5e1" strokeWidth={0.75} />
                            ))}
                            {gridLines.horizontals.map((y) => (
                                <line key={`hy-${y}`} x1={0} y1={y} x2={width} y2={y} stroke="#cbd5e1" strokeWidth={0.75} />
                            ))}
                            {snapToGrid &&
                                gridLines.verticals.map((x) =>
                                    gridLines.horizontals.map((y) => (
                                        <circle
                                            key={`gx-${x}-${y}`}
                                            cx={x}
                                            cy={y}
                                            r={1.1}
                                            fill="#94a3b8"
                                        />
                                    ))
                                )}
                        </g>
                    )}

                    {/* 吸附交叉点高亮提示环 */}
                    {snapToGrid && hoverCoord && (
                        <circle
                            cx={hoverCoord.x}
                            cy={hoverCoord.y}
                            r={4}
                            fill="rgba(16, 185, 129, 0.18)"
                            stroke="#10b981"
                            strokeWidth={1.2}
                            className="pointer-events-none"
                        />
                    )}

                    {/* 圆 */}
                    {spec.circles.map((c, idx) => {
                        const center = resolveCircleCenter(c, pointMap);
                        if (!center) return null;
                        const r = resolveCircleRadius(c, center, pointMap);
                        if (!r) return null;
                        const isSelected = selection?.kind === "circle" && selection.index === idx;
                        return (
                            <circle
                                key={`circle-${idx}`}
                                cx={center.x}
                                cy={center.y}
                                r={r}
                                fill={c.fill === "light" ? "rgba(0,0,0,0.06)" : "none"}
                                stroke={isSelected ? "#059669" : "#000000"}
                                strokeWidth={isSelected ? 2.8 : 2}
                                strokeDasharray={c.style === "dashed" ? "5,4" : undefined}
                                className={tool === "select" ? "cursor-pointer" : undefined}
                                onPointerDown={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    onSelect({ kind: "circle", index: idx });
                                }}
                            />
                        );
                    })}

                    {/* 圆弧 */}
                    {spec.arcs.map((a, idx) => {
                        const center = resolveCircleCenter(a, pointMap);
                        if (!center) return null;
                        const r = resolveCircleRadius(a, center, pointMap);
                        if (!r) return null;
                        const d = buildArcPathD(center.x, center.y, r, a.startAngle, a.endAngle);
                        if (!d) return null;
                        const isSelected = selection?.kind === "arc" && selection.index === idx;
                        return (
                            <path
                                key={`arc-${idx}`}
                                d={d}
                                fill="none"
                                stroke={isSelected ? "#059669" : "#000000"}
                                strokeWidth={isSelected ? 2.8 : 2}
                                strokeLinecap="round"
                                strokeDasharray={a.style === "dashed" ? "5,4" : undefined}
                                className={tool === "select" ? "cursor-pointer" : undefined}
                                onPointerDown={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    onSelect({ kind: "arc", index: idx });
                                }}
                            />
                        );
                    })}

                    {/* 平滑曲线 */}
                    {(spec.curves ?? []).map((cv, idx) => {
                        const d = buildCurvePathD(cv);
                        if (!d) return null;
                        const isSelected = selection?.kind === "curve" && selection.index === idx;
                        return (
                            <g key={`curve-${idx}`}>
                                <path
                                    d={d}
                                    fill="none"
                                    stroke="transparent"
                                    strokeWidth={12}
                                    className={tool === "select" ? "cursor-pointer" : undefined}
                                    onPointerDown={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        onSelect({ kind: "curve", index: idx });
                                    }}
                                />
                                <path
                                    d={d}
                                    fill="none"
                                    stroke={isSelected ? "#059669" : "#000000"}
                                    strokeWidth={isSelected ? 2.8 : cv.strokeWidth || 2}
                                    strokeLinecap="round"
                                    strokeDasharray={cv.style === "dashed" ? "5,4" : undefined}
                                    markerEnd={cv.arrow ? "url(#editor-arrow)" : undefined}
                                    className="pointer-events-none"
                                />
                                {/* 选中曲线时展示控制点可拖拽 */}
                                {isSelected &&
                                    tool === "select" &&
                                    cv.points.map((cpt, pIdx) => (
                                        <circle
                                            key={`cv-pt-${idx}-${pIdx}`}
                                            cx={cpt.x}
                                            cy={cpt.y}
                                            r={5.5}
                                            fill="#10b981"
                                            stroke="#ffffff"
                                            strokeWidth={1.5}
                                            className="cursor-grab active:cursor-grabbing"
                                            onPointerDown={(e) => {
                                                e.stopPropagation();
                                                setDragging({
                                                    kind: "curve-point",
                                                    curveIndex: idx,
                                                    pointIndex: pIdx,
                                                    recorded: false,
                                                });
                                            }}
                                        />
                                    ))}
                            </g>
                        );
                    })}

                    {/* 正在绘制中的曲线预览 */}
                    {tool === "add-curve" && pendingCurvePoints.length > 0 && (
                        <g className="pointer-events-none">
                            {previewCurveD && (
                                <path
                                    d={previewCurveD}
                                    fill="none"
                                    stroke="#059669"
                                    strokeWidth={2}
                                    strokeDasharray={segmentStyle === "dashed" ? "5,4" : "4,3"}
                                />
                            )}
                            {pendingCurvePoints.map((pt, idx) => (
                                <circle
                                    key={`pending-cv-${idx}`}
                                    cx={pt.x}
                                    cy={pt.y}
                                    r={3.5}
                                    fill="#059669"
                                    stroke="#ffffff"
                                    strokeWidth={1}
                                />
                            ))}
                        </g>
                    )}

                    {/* 线段 */}
                    {spec.segments.map((seg, idx) => {
                        const p1 = pointMap.get(seg.from);
                        const p2 = pointMap.get(seg.to);
                        if (!p1 || !p2) return null;
                        const isSelected = selection?.kind === "segment" && selection.index === idx;
                        return (
                            <g key={`seg-${idx}`}>
                                <line
                                    x1={p1.x}
                                    y1={p1.y}
                                    x2={p2.x}
                                    y2={p2.y}
                                    stroke="transparent"
                                    strokeWidth={12}
                                    className={tool === "select" ? "cursor-pointer" : undefined}
                                    onPointerDown={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        onSelect({ kind: "segment", index: idx });
                                    }}
                                />
                                <line
                                    x1={p1.x}
                                    y1={p1.y}
                                    x2={p2.x}
                                    y2={p2.y}
                                    stroke={isSelected ? "#059669" : "#000000"}
                                    strokeWidth={isSelected ? 3 : seg.strokeWidth || 2}
                                    strokeLinecap="round"
                                    strokeDasharray={seg.style === "dashed" ? "5,4" : undefined}
                                    markerEnd={seg.arrow ? "url(#editor-arrow)" : undefined}
                                    className="pointer-events-none"
                                />
                            </g>
                        );
                    })}

                    {/* 连线 / 画圆 实时橡皮筋预览 */}
                    {tool === "add-segment" && pendingFromPoint && hoverCoord && (
                        <line
                            x1={pendingFromPoint.x}
                            y1={pendingFromPoint.y}
                            x2={hoverCoord.x}
                            y2={hoverCoord.y}
                            stroke="#059669"
                            strokeWidth={1.8}
                            strokeDasharray={segmentStyle === "dashed" ? "5,4" : "3,3"}
                            className="pointer-events-none"
                        />
                    )}
                    {tool === "add-circle" && pendingCirclePt && hoverCoord && (
                        <circle
                            cx={pendingCirclePt.x}
                            cy={pendingCirclePt.y}
                            r={Math.max(10, Math.hypot(hoverCoord.x - pendingCirclePt.x, hoverCoord.y - pendingCirclePt.y))}
                            fill="none"
                            stroke="#059669"
                            strokeWidth={1.5}
                            strokeDasharray="4,3"
                            className="pointer-events-none"
                        />
                    )}

                    {/* 点与点名标签 */}
                    {spec.points.map((pt, idx) => {
                        const isSelected = selection?.kind === "point" && selection.index === idx;
                        const isPending =
                            (tool === "add-segment" && pendingSegmentFrom === pt.id) ||
                            (tool === "add-circle" && pendingCircleCenter === pt.id);
                        const displayLabel = pt.label !== undefined ? pt.label : pt.id;
                        const offset = computeAutoPointLabelOffset(pt, pointMap, spec.segments);
                        const tx = Math.max(10, Math.min(width - 10, pt.x + offset.dx));
                        const ty = Math.max(14, Math.min(height - 6, pt.y + offset.dy));

                        return (
                            <g key={`pt-${pt.id}-${idx}`}>
                                {pt.showDot && (
                                    <circle cx={pt.x} cy={pt.y} r={2.8} fill="#000000" className="pointer-events-none" />
                                )}
                                {displayLabel.trim() && (
                                    <text
                                        x={tx}
                                        y={ty}
                                        fontFamily="sans-serif"
                                        fontSize={14}
                                        fontWeight="bold"
                                        textAnchor="middle"
                                        fill={isSelected ? "#059669" : "#000000"}
                                        className="pointer-events-none"
                                    >
                                        {displayLabel.trim()}
                                    </text>
                                )}
                                <circle
                                    cx={pt.x}
                                    cy={pt.y}
                                    r={10}
                                    fill={
                                        isPending
                                            ? "rgba(16, 185, 129, 0.25)"
                                            : isSelected
                                            ? "rgba(16, 185, 129, 0.16)"
                                            : "rgba(59, 130, 246, 0.08)"
                                    }
                                    stroke={isPending || isSelected ? "#059669" : "#3b82f6"}
                                    strokeWidth={isPending || isSelected ? 1.8 : 0.8}
                                    strokeDasharray={isSelected || isPending ? undefined : "2,2"}
                                    className={tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}
                                    onPointerDown={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        onSelect({ kind: "point", index: idx });
                                        setDragging({ kind: "point", index: idx, recorded: false });
                                    }}
                                />
                            </g>
                        );
                    })}

                    {/* 自由文本标注 */}
                    {spec.labels.map((lbl, idx) => {
                        const isSelected = selection?.kind === "label" && selection.index === idx;
                        return (
                            <g
                                key={`lbl-${idx}`}
                                className={tool === "select" ? "cursor-grab active:cursor-grabbing" : undefined}
                                onPointerDown={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    onSelect({ kind: "label", index: idx });
                                    setDragging({ kind: "label", index: idx, recorded: false });
                                }}
                            >
                                <text
                                    x={lbl.x}
                                    y={lbl.y}
                                    fontFamily="sans-serif"
                                    fontSize={lbl.fontSize || 14}
                                    textAnchor={lbl.anchor || "middle"}
                                    fill={isSelected ? "#059669" : "#000000"}
                                >
                                    {lbl.text}
                                </text>
                                {isSelected && (
                                    <circle
                                        cx={lbl.x}
                                        cy={lbl.y - 4}
                                        r={14}
                                        fill="none"
                                        stroke="#059669"
                                        strokeWidth={1}
                                        strokeDasharray="3,2"
                                        className="pointer-events-none"
                                    />
                                )}
                            </g>
                        );
                    })}
                </svg>

                {/* 画曲线过程中的快捷完成按钮 */}
                {tool === "add-curve" && pendingCurvePoints.length > 0 && (
                    <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-lg border bg-background/95 px-2 py-1 shadow-sm">
                        <span className="text-[11px] text-muted-foreground mr-1">
                            已取 {pendingCurvePoints.length} 点
                        </span>
                        {pendingCurvePoints.length >= 2 && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={finishPendingCurve}
                                className="h-6 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                            >
                                <Check className="h-3 w-3" />
                                完成曲线
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setPendingCurvePoints([])}
                            className="h-6 px-1.5 text-[11px]"
                        >
                            <X className="h-3 w-3" />
                        </Button>
                    </div>
                )}
            </div>

            {/* 操作提示与当前坐标 */}
            <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                <span>
                    {tool === "select" && "提示：直接拖拽点、曲线控制点或文本调整位置；点击图元可选中编辑。"}
                    {tool === "add-point" && "点击画布任意位置添加新顶点。"}
                    {tool === "add-segment" &&
                        (pendingSegmentFrom
                            ? `已选起点「${pendingSegmentFrom}」，请点击终点完成连线（可点空白处自动新建点）。`
                            : "依次点击两个点（或画布空白处）连接线段。")}
                    {tool === "add-circle" &&
                        (pendingCircleCenter
                            ? `已选圆心「${pendingCircleCenter}」，请点击圆周位置确定半径。`
                            : "点击已有顶点或空白处确定圆心。")}
                    {tool === "add-curve" &&
                        (pendingCurvePoints.length >= 2
                            ? "继续点击添加曲线经过点，双击画布或按 Enter / 点「完成曲线」结束。"
                            : "依次点击曲线经过的 2 个及以上点（如抛物线左点、顶点、右点）。")}
                    {tool === "add-label" && "点击画布任意位置添加文本标注（支持数学符号与下标）。"}
                </span>
                {hoverCoord && (
                    <span className="font-mono shrink-0 ml-2">
                        ({Math.round(hoverCoord.x)}, {Math.round(hoverCoord.y)})
                    </span>
                )}
            </div>
        </div>
    );
}
