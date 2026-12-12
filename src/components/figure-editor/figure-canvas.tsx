"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    buildArcPathD,
    buildCurvePathD,
    buildRightAnglePathD,
    computeAngleAnnotationFromSegments,
    computeAutoPointLabelOffset,
    computeAxesPrimitives,
    createDefaultFigureAxes,
    DEFAULT_FIGURE_HEIGHT,
    DEFAULT_FIGURE_WIDTH,
    getNextPointId,
    resolveCircleCenter,
    resolveCircleRadius,
    type FigureCurvePoint,
    type FigurePoint,
    type FigureSpec,
} from "@/lib/figure-spec";
import { fitParabolaFromCanvasPoints } from "@/lib/figure-function-plot";
import { computeSmartSnap, type SnapResult } from "./figure-snap";
import {
    createCurveGroupId,
    moveSelectionsInSpec,
    updateAxesInSpec,
} from "./figure-spec-mutations";
import {
    hasFigureSelection,
    isSameFigureSelection,
    type CurveDrawMode,
    type FigureSelection,
    type FigureSelectionItem,
    type FigureTool,
} from "./types";

interface FigureCanvasProps {
    spec: FigureSpec;
    tool: FigureTool;
    toolSession?: number;
    segmentStyle: "solid" | "dashed";
    strokeWidth?: number;
    dotRadius?: number;
    curveMode?: CurveDrawMode;
    autoLabelCurve?: boolean;
    showGrid: boolean;
    snapToGrid: boolean;
    snapToAxesGrid?: boolean;
    boxSelectMode?: boolean;
    gridStep?: number;
    zoom?: number;
    panOffset?: { x: number; y: number };
    fullscreen?: boolean;
    fillHeight?: boolean;
    onZoomChange?: (nextZoom: number) => void;
    onPanChange?: (nextPan: { x: number; y: number }) => void;
    selection?: FigureSelection;
    selections?: FigureSelectionItem[];
    onSelect?: (sel: FigureSelection) => void;
    onSelectionsChange?: (sels: FigureSelectionItem[]) => void;
    onEditElement?: (sel: FigureSelectionItem) => void;
    onChange: (next: FigureSpec, recordUndo?: boolean) => void;
}

type DragState =
    | { kind: "point"; index: number; recorded: boolean }
    | {
          kind: "segment-endpoint";
          segmentIndex: number;
          pointId: string;
          fixedPoint: { x: number; y: number };
          unitDir: { ux: number; uy: number } | null;
          recorded: boolean;
      }
    | {
          kind: "point-label";
          index: number;
          startRaw: { x: number; y: number };
          startDx: number;
          startDy: number;
          recorded: boolean;
      }
    | { kind: "label"; index: number; recorded: boolean }
    | { kind: "curve-point"; curveIndex: number; pointIndex: number; recorded: boolean }
    | { kind: "axes-origin"; snapshot: FigureSpec; recorded: boolean }
    | {
          kind: "axes-range";
          edge: "xMin" | "xMax" | "yMin" | "yMax";
          startRaw: { x: number; y: number };
          startValue: number;
          snapshot: FigureSpec;
          recorded: boolean;
      }
    | {
          kind: "axes-scale";
          snapshot: FigureSpec;
          recorded: boolean;
      }
    | {
          kind: "multi-drag";
          startRaw: { x: number; y: number };
          snapshot: FigureSpec;
          recorded: boolean;
      }
    | {
          kind: "marquee";
          startRaw: { x: number; y: number };
          currentRaw: { x: number; y: number };
          additive: boolean;
      }
    | {
          kind: "canvas";
          startClientX: number;
          startClientY: number;
          startScrollLeft: number;
          startScrollTop: number;
          startPanX: number;
          startPanY: number;
      };

type PendingToolState = {
    session: number;
    segmentFrom: string | null;
    circleCenter: string | null;
    curvePoints: FigureCurvePoint[];
    curveFeedback: string | null;
    angleFirst: { index: number; clickPoint: { x: number; y: number } } | null;
    angleFeedback: string | null;
};

export const DEFAULT_GRID_STEP = 20;

function round1(val: number): number {
    return Math.round(val * 10) / 10;
}

function segmentIntersectsBox(
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
): boolean {
    const inside = (x: number, y: number) =>
        x >= minX && x <= maxX && y >= minY && y <= maxY;
    if (inside(p1.x, p1.y) || inside(p2.x, p2.y)) return true;
    const segMinX = Math.min(p1.x, p2.x);
    const segMaxX = Math.max(p1.x, p2.x);
    const segMinY = Math.min(p1.y, p2.y);
    const segMaxY = Math.max(p1.y, p2.y);
    if (segMaxX < minX || segMinX > maxX || segMaxY < minY || segMinY > maxY) {
        return false;
    }
    // 采样检测线段是否穿过框内
    const steps = 8;
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (inside(p1.x + (p2.x - p1.x) * t, p1.y + (p2.y - p1.y) * t)) return true;
    }
    return false;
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
    options?: {
        snapToGrid?: boolean;
        gridStep?: number;
        viewBoxMinX?: number;
        viewBoxMinY?: number;
        clampToBounds?: boolean;
    }
): { x: number; y: number } {
    if (!svgEl) return { x: viewBoxWidth / 2, y: viewBoxHeight / 2 };

    let vbMinX = options?.viewBoxMinX ?? 0;
    let vbMinY = options?.viewBoxMinY ?? 0;
    let vbW = viewBoxWidth;
    let vbH = viewBoxHeight;

    const vbAttr = typeof svgEl.getAttribute === "function" ? svgEl.getAttribute("viewBox") : null;
    if (vbAttr) {
        const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
            [vbMinX, vbMinY, vbW, vbH] = parts;
        }
    }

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
            return { x: vbMinX + vbW / 2, y: vbMinY + vbH / 2 };
        }
        const par =
            typeof svgEl.getAttribute === "function" ? svgEl.getAttribute("preserveAspectRatio") : null;
        if (par === "none") {
            rawX = vbMinX + ((clientX - rect.left) / rect.width) * vbW;
            rawY = vbMinY + ((clientY - rect.top) / rect.height) * vbH;
        } else {
            // preserveAspectRatio="xMidYMid meet" 下的等比缩放与居中偏移
            const scale = Math.min(rect.width / vbW, rect.height / vbH);
            const renderedWidth = vbW * scale;
            const renderedHeight = vbH * scale;
            const offsetX = (rect.width - renderedWidth) / 2;
            const offsetY = (rect.height - renderedHeight) / 2;
            rawX = vbMinX + (clientX - rect.left - offsetX) / scale;
            rawY = vbMinY + (clientY - rect.top - offsetY) / scale;
        }
    }

    const finalX = options?.clampToBounds ? Math.max(0, Math.min(viewBoxWidth, rawX)) : rawX;
    const finalY = options?.clampToBounds ? Math.max(0, Math.min(viewBoxHeight, rawY)) : rawY;

    if (options?.snapToGrid) {
        const step = options.gridStep && options.gridStep > 0 ? options.gridStep : DEFAULT_GRID_STEP;
        const snappedX = Math.round(finalX / step) * step;
        const snappedY = Math.round(finalY / step) * step;
        return {
            x: options?.clampToBounds ? Math.max(0, Math.min(viewBoxWidth, snappedX)) : snappedX,
            y: options?.clampToBounds ? Math.max(0, Math.min(viewBoxHeight, snappedY)) : snappedY,
        };
    }

    return { x: round1(finalX), y: round1(finalY) };
}

/** 交互式 2D 图结构画布：支持精准坐标映射、全屏与高倍缩放、智能几何吸附、点击两线自动标角/直角及双击修改参数 */
export function FigureCanvas({
    spec,
    tool,
    toolSession = 0,
    segmentStyle,
    strokeWidth = 2,
    dotRadius = 2.8,
    curveMode = "smooth",
    autoLabelCurve = true,
    showGrid,
    snapToGrid,
    snapToAxesGrid = true,
    boxSelectMode = false,
    gridStep = DEFAULT_GRID_STEP,
    zoom = 1,
    panOffset,
    fullscreen = false,
    fillHeight = false,
    onZoomChange,
    onPanChange,
    selection,
    selections,
    onSelect,
    onSelectionsChange,
    onEditElement,
    onChange,
}: FigureCanvasProps) {
    const selectedList: FigureSelectionItem[] = useMemo(
        () => selections ?? (selection ? [selection] : []),
        [selections, selection]
    );

    const setSelections = useCallback(
        (next: FigureSelectionItem[]) => {
            if (onSelectionsChange) {
                onSelectionsChange(next);
            } else if (onSelect) {
                onSelect(next[next.length - 1] ?? null);
            }
        },
        [onSelectionsChange, onSelect]
    );

    const isItemSelected = useCallback(
        (item: FigureSelectionItem) => hasFigureSelection(selectedList, item),
        [selectedList]
    );

    const selectFromPointer = useCallback(
        (item: FigureSelectionItem, e: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }) => {
            const additive = Boolean(e.shiftKey || e.ctrlKey || e.metaKey || boxSelectMode);
            if (additive) {
                if (hasFigureSelection(selectedList, item)) {
                    setSelections(selectedList.filter((x) => !isSameFigureSelection(x, item)));
                } else {
                    setSelections([...selectedList, item]);
                }
                return { toggled: true, keepMulti: false };
            }
            if (selectedList.length > 1 && hasFigureSelection(selectedList, item)) {
                return { toggled: false, keepMulti: true };
            }
            setSelections([item]);
            return { toggled: false, keepMulti: false };
        },
        [boxSelectMode, selectedList, setSelections]
    );
    const svgRef = useRef<SVGSVGElement | null>(null);
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const dragRecordedRef = useRef(false);
    const width = spec.width || DEFAULT_FIGURE_WIDTH;
    const height = spec.height || DEFAULT_FIGURE_HEIGHT;

    const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
        width: 0,
        height: 0,
    });
    const [spacePanning, setSpacePanning] = useState(false);

    useEffect(() => {
        const el = scrollContainerRef.current;
        if (!el) return;
        const updateSize = () => {
            const w = el.clientWidth;
            const h = el.clientHeight;
            setViewportSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
        };
        updateSize();
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(updateSize);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const isEditableTarget = (target: EventTarget | null) => {
            const el = target as HTMLElement | null;
            return Boolean(
                el &&
                    (el.tagName === "INPUT" ||
                        el.tagName === "TEXTAREA" ||
                        el.tagName === "SELECT" ||
                        el.isContentEditable)
            );
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.code === "Space" && !e.repeat && !isEditableTarget(e.target)) {
                e.preventDefault();
                setSpacePanning(true);
            }
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            if (e.code === "Space") {
                setSpacePanning(false);
            }
        };
        const handleBlur = () => setSpacePanning(false);
        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        window.addEventListener("blur", handleBlur);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
            window.removeEventListener("blur", handleBlur);
        };
    }, []);

    const [internalPanOffset, setInternalPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const currentPan = panOffset ?? internalPanOffset;
    const setPan = useCallback(
        (nextPan: { x: number; y: number }) => {
            if (onPanChange) {
                onPanChange(nextPan);
            } else {
                setInternalPanOffset(nextPan);
            }
        },
        [onPanChange]
    );

    const [dragging, setDragging] = useState<DragState | null>(null);
    const [pendingState, setPendingState] = useState<PendingToolState>({
        session: toolSession,
        segmentFrom: null,
        circleCenter: null,
        curvePoints: [],
        curveFeedback: null,
        angleFirst: null,
        angleFeedback: null,
    });
    const activePending = pendingState.session === toolSession ? pendingState : null;
    const pendingSegmentFrom = tool === "add-segment" ? (activePending?.segmentFrom ?? null) : null;
    const pendingCircleCenter = tool === "add-circle" ? (activePending?.circleCenter ?? null) : null;
    const pendingCurvePoints = useMemo(
        () => (tool === "add-curve" ? (activePending?.curvePoints ?? []) : []),
        [tool, activePending]
    );
    const curveFeedback = tool === "add-curve" ? (activePending?.curveFeedback ?? null) : null;
    const pendingAngleFirst = tool === "add-angle" ? (activePending?.angleFirst ?? null) : null;
    const angleFeedback = tool === "add-angle" ? (activePending?.angleFeedback ?? null) : null;

    const setPendingSegmentFrom = useCallback(
        (segmentFrom: string | null) => {
            setPendingState({
                session: toolSession,
                segmentFrom,
                circleCenter: null,
                curvePoints: [],
                curveFeedback: null,
                angleFirst: null,
                angleFeedback: null,
            });
        },
        [toolSession]
    );

    const setPendingCircleCenter = useCallback(
        (circleCenter: string | null) => {
            setPendingState({
                session: toolSession,
                segmentFrom: null,
                circleCenter,
                curvePoints: [],
                curveFeedback: null,
                angleFirst: null,
                angleFeedback: null,
            });
        },
        [toolSession]
    );

    const setPendingCurvePoints = useCallback(
        (nextOrUpdater: FigureCurvePoint[] | ((prev: FigureCurvePoint[]) => FigureCurvePoint[])) => {
            setPendingState((prev) => {
                const prevPts =
                    prev.session === toolSession ? prev.curvePoints : [];
                const curvePoints =
                    typeof nextOrUpdater === "function" ? nextOrUpdater(prevPts) : nextOrUpdater;
                return {
                    session: toolSession,
                    segmentFrom: null,
                    circleCenter: null,
                    curvePoints,
                    curveFeedback: null,
                    angleFirst: null,
                    angleFeedback: null,
                };
            });
        },
        [toolSession]
    );

    const setCurveFeedback = useCallback(
        (feedback: string | null) => {
            setPendingState((prev) => ({
                session: toolSession,
                segmentFrom: null,
                circleCenter: null,
                curvePoints: prev.session === toolSession ? prev.curvePoints : [],
                curveFeedback: feedback,
                angleFirst: null,
                angleFeedback: null,
            }));
        },
        [toolSession]
    );

    const setPendingAngleFirst = useCallback(
        (angleFirst: { index: number; clickPoint: { x: number; y: number } } | null) => {
            setPendingState((prev) => ({
                session: toolSession,
                segmentFrom: null,
                circleCenter: null,
                curvePoints: [],
                curveFeedback: null,
                angleFirst,
                angleFeedback: prev.session === toolSession ? prev.angleFeedback : null,
            }));
        },
        [toolSession]
    );

    const setAngleFeedback = useCallback(
        (feedback: string | null) => {
            setPendingState((prev) => ({
                session: toolSession,
                segmentFrom: null,
                circleCenter: null,
                curvePoints: [],
                curveFeedback: null,
                angleFirst: prev.session === toolSession ? prev.angleFirst : null,
                angleFeedback: feedback,
            }));
        },
        [toolSession]
    );

    const [hoveredSegmentIdx, setHoveredSegmentIdx] = useState<number | null>(null);
    const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);
    const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number } | null>(null);
    const [hoverSnap, setHoverSnap] = useState<SnapResult | null>(null);

    const hasViewport = viewportSize.width > 0 && viewportSize.height > 0;
    const fitScale = hasViewport
        ? Math.min(viewportSize.width / width, viewportSize.height / height)
        : 1;
    // 限制小画布的基准放大倍率，使既有图形清晰适中且周围可见区域自然成为可自由绘制的画布；大画布则完整适配视口
    const baseScale = hasViewport ? Math.min(1.8, fitScale) : 1;
    const effectiveScale = baseScale * zoom;
    const hitScale = hasViewport ? 1 / Math.max(0.4, Math.min(2.5, effectiveScale)) : 1;

    const activeViewBox = useMemo(() => {
        if (!hasViewport) {
            return { x: 0, y: 0, width, height };
        }
        const vbW = viewportSize.width / effectiveScale;
        const vbH = viewportSize.height / effectiveScale;
        const vbX = (width - vbW) / 2 - currentPan.x / effectiveScale;
        const vbY = (height - vbH) / 2 - currentPan.y / effectiveScale;
        return { x: vbX, y: vbY, width: vbW, height: vbH };
    }, [
        hasViewport,
        viewportSize.width,
        viewportSize.height,
        effectiveScale,
        width,
        height,
        currentPan.x,
        currentPan.y,
    ]);

    const pointMap = useMemo(() => {
        const map = new Map<string, FigurePoint>();
        for (const pt of spec.points) {
            if (pt.id.trim()) map.set(pt.id.trim(), pt);
        }
        return map;
    }, [spec.points]);

    const toRawSvgCoords = useCallback(
        (clientX: number, clientY: number) =>
            clientPointToSvgCoords(svgRef.current, clientX, clientY, activeViewBox.width, activeViewBox.height, {
                snapToGrid: false,
                viewBoxMinX: activeViewBox.x,
                viewBoxMinY: activeViewBox.y,
            }),
        [activeViewBox.x, activeViewBox.y, activeViewBox.width, activeViewBox.height]
    );

    const computePosAndSnap = useCallback(
        (clientX: number, clientY: number): { raw: { x: number; y: number }; snap: SnapResult } => {
            const raw = toRawSvgCoords(clientX, clientY);
            let originPoint: { x: number; y: number } | null = null;
            let excludePointId: string | undefined;

            if (tool === "add-segment" && pendingSegmentFrom) {
                originPoint = pointMap.get(pendingSegmentFrom) ?? null;
                excludePointId = pendingSegmentFrom;
            } else if (tool === "add-circle" && pendingCircleCenter) {
                originPoint = pointMap.get(pendingCircleCenter) ?? null;
                excludePointId = pendingCircleCenter;
            } else if (dragging?.kind === "point") {
                excludePointId = spec.points[dragging.index]?.id;
            } else if (dragging?.kind === "segment-endpoint") {
                originPoint = dragging.fixedPoint;
                excludePointId = dragging.pointId;
            }

            let snap = computeSmartSnap(raw, spec, pointMap, {
                snapToGrid,
                snapToAxesGrid,
                gridStep,
                excludePointId,
                originPoint,
                minOriginDistance: 3.5 * hitScale,
                snapScale: hitScale,
            });

            if (dragging?.kind === "segment-endpoint") {
                const { fixedPoint, unitDir } = dragging;
                const vx = raw.x - fixedPoint.x;
                const vy = raw.y - fixedPoint.y;
                const dist = Math.hypot(vx, vy);
                if (
                    unitDir &&
                    dist >= 6 &&
                    snap.kind !== "vertex" &&
                    snap.kind !== "perp-foot" &&
                    snap.kind !== "midpoint" &&
                    snap.kind !== "horizontal" &&
                    snap.kind !== "vertical"
                ) {
                    const proj = vx * unitDir.ux + vy * unitDir.uy;
                    if (proj >= 4) {
                        const angleErr = Math.acos(Math.min(1, proj / dist));
                        if (angleErr <= (8 * Math.PI) / 180) {
                            const sx = round1(fixedPoint.x + proj * unitDir.ux);
                            const sy = round1(fixedPoint.y + proj * unitDir.uy);
                            snap = {
                                x: sx,
                                y: sy,
                                kind: "parallel-ray",
                                label: `沿原方向 · 长度 ${Math.round(proj)}px`,
                            };
                        }
                    }
                }
                if (!snap.label || snap.kind === "free") {
                    const segLen = Math.round(Math.hypot(snap.x - fixedPoint.x, snap.y - fixedPoint.y));
                    snap = { ...snap, label: `长度 ${segLen}px` };
                }
            }
            return { raw, snap };
        },
        [
            toRawSvgCoords,
            tool,
            pendingSegmentFrom,
            pendingCircleCenter,
            dragging,
            spec,
            pointMap,
            snapToGrid,
            snapToAxesGrid,
            gridStep,
            hitScale,
        ]
    );

    const isParabolaMode = tool === "add-curve" && curveMode === "parabola" && Boolean(spec.axes);

    const finishPendingCurve = useCallback(() => {
        if (isParabolaMode && spec.axes) {
            if (pendingCurvePoints.length < 3) {
                setCurveFeedback("抛物线拟合至少需要点击 3 个点");
                return;
            }
            const fit = fitParabolaFromCanvasPoints(pendingCurvePoints, spec.axes, segmentStyle);
            if (!fit.ok) {
                setCurveFeedback("请点击至少 3 个不同横坐标的点以拟合抛物线");
                return;
            }
            if (fit.curves.length === 0) {
                setCurveFeedback("拟合抛物线超出当前坐标系可视范围");
                return;
            }
            const existingCurves = spec.curves ?? [];
            const groupId = createCurveGroupId();
            const styledFitCurves = fit.curves.map((cv) => ({
                ...cv,
                groupId,
                formula: fit.formulaText,
                ...(strokeWidth !== 2 ? { strokeWidth } : {}),
            }));
            const nextCurves = [...existingCurves, ...styledFitCurves];
            const nextLabels =
                autoLabelCurve && fit.suggestedLabel
                    ? [...spec.labels, { ...fit.suggestedLabel, groupId }]
                    : spec.labels;
            onChange({ ...spec, curves: nextCurves, labels: nextLabels }, true);
            setSelections([{ kind: "curve", index: existingCurves.length }]);
            setPendingCurvePoints([]);
            return;
        }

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
                ...(strokeWidth !== 2 ? { strokeWidth } : {}),
            },
        ];
        onChange({ ...spec, curves: nextCurves }, true);
        setSelections([{ kind: "curve", index: nextCurves.length - 1 }]);
        setPendingCurvePoints([]);
    }, [
        isParabolaMode,
        pendingCurvePoints,
        spec,
        segmentStyle,
        strokeWidth,
        autoLabelCurve,
        onChange,
        setSelections,
        setPendingCurvePoints,
        setCurveFeedback,
    ]);

    // 按 Enter 完成当前曲线，按 Escape 取消未完成操作
    useEffect(() => {
        const hasPending =
            (tool === "add-curve" && pendingCurvePoints.length > 0) ||
            (tool === "add-segment" && pendingSegmentFrom !== null) ||
            (tool === "add-circle" && pendingCircleCenter !== null) ||
            (tool === "add-angle" && pendingAngleFirst !== null);
        if (!hasPending) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Enter" && tool === "add-curve") {
                e.preventDefault();
                finishPendingCurve();
            } else if (e.key === "Escape") {
                setPendingCurvePoints([]);
                setPendingSegmentFrom(null);
                setPendingCircleCenter(null);
                setPendingAngleFirst(null);
            }
        };
        window.addEventListener("keydown", handleKey);
        return () => window.removeEventListener("keydown", handleKey);
    }, [tool, pendingCurvePoints.length, pendingSegmentFrom, pendingCircleCenter, pendingAngleFirst, finishPendingCurve, setPendingCurvePoints, setPendingSegmentFrom, setPendingCircleCenter, setPendingAngleFirst]);

    const handleSegmentAngleClick = useCallback(
        (segIdx: number, e: React.PointerEvent<SVGElement>) => {
            if (tool !== "add-angle") return;
            e.stopPropagation();
            const raw = toRawSvgCoords(e.clientX, e.clientY);

            if (!pendingAngleFirst) {
                setPendingAngleFirst({ index: segIdx, clickPoint: raw });
                setAngleFeedback(null);
                setSelections([{ kind: "segment", index: segIdx }]);
                return;
            }

            if (pendingAngleFirst.index === segIdx) {
                setPendingAngleFirst(null);
                return;
            }

            const segA = spec.segments[pendingAngleFirst.index];
            const segB = spec.segments[segIdx];
            if (!segA || !segB) {
                setPendingAngleFirst(null);
                return;
            }

            const result = computeAngleAnnotationFromSegments(segA, segB, pointMap, {
                clickA: pendingAngleFirst.clickPoint,
                clickB: raw,
                width,
                height,
                existingPoints: spec.points,
                unbounded: true,
            });

            setPendingAngleFirst(null);

            if (!result.ok) {
                const msg =
                    result.reason === "parallel"
                        ? "两条线段平行，无交点夹角"
                        : result.reason === "collinear"
                        ? "两条线段共线，无法形成夹角"
                        : "未找到有效的画布内交点";
                setAngleFeedback(msg);
                return;
            }

            // 若同一位置与同一角方向已存在弧/直角标记，则直接更新，避免重复叠加
            const targetCenter = resolveCircleCenter(result.arc, pointMap);
            const existingIdx = spec.arcs.findIndex((existing) => {
                const c = resolveCircleCenter(existing, pointMap);
                if (!c || !targetCenter) return false;
                if (Math.hypot(c.x - targetCenter.x, c.y - targetCenter.y) > 2) return false;
                return (
                    Math.abs(existing.startAngle - result.arc.startAngle) < 2 &&
                    Math.abs(existing.endAngle - result.arc.endAngle) < 2
                );
            });

            let nextArcs: typeof spec.arcs;
            let selectedArcIdx: number;
            if (existingIdx !== -1) {
                nextArcs = spec.arcs.map((a, i) => (i === existingIdx ? result.arc : a));
                selectedArcIdx = existingIdx;
            } else {
                nextArcs = [...spec.arcs, result.arc];
                selectedArcIdx = nextArcs.length - 1;
            }

            const hasSameLabel = result.label
                ? spec.labels.some(
                      (l) =>
                          l.text === result.label!.text &&
                          Math.hypot(l.x - result.label!.x, l.y - result.label!.y) < 12
                  )
                : false;
            const nextLabels =
                result.label && !hasSameLabel ? [...spec.labels, result.label] : spec.labels;
            onChange({ ...spec, arcs: nextArcs, labels: nextLabels }, true);
            setSelections([{ kind: "arc", index: selectedArcIdx }]);
            setAngleFeedback(
                result.isRightAngle
                    ? "已自动标注直角 ┐ (90°)"
                    : `已自动标注 ${result.label?.text ?? `${result.angleDeg}°`}`
            );
        },
        [tool, toRawSvgCoords, pendingAngleFirst, spec, pointMap, width, height, onChange, setSelections, setPendingAngleFirst, setAngleFeedback]
    );

    const findNearestPointIndex = useCallback(
        (x: number, y: number, threshold: number = 8, excludeId?: string): number => {
            let bestIdx = -1;
            let bestDist = threshold;
            spec.points.forEach((pt, idx) => {
                if (excludeId && pt.id === excludeId) return;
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
        if (e.button === 1 || (e.button === 0 && spacePanning)) {
            e.preventDefault();
            const container = scrollContainerRef.current;
            dragRecordedRef.current = false;
            setDragging({
                kind: "canvas",
                startClientX: e.clientX,
                startClientY: e.clientY,
                startScrollLeft: container?.scrollLeft ?? 0,
                startScrollTop: container?.scrollTop ?? 0,
                startPanX: currentPan.x,
                startPanY: currentPan.y,
            });
            return;
        }
        if (e.button !== 0) return;
        const { raw, snap } = computePosAndSnap(e.clientX, e.clientY);
        const pos = { x: snap.x, y: snap.y };

        if (tool === "add-point") {
            const id = getNextPointId(spec.points);
            const nextPoints = [
                ...spec.points,
                {
                    id,
                    x: pos.x,
                    y: pos.y,
                    showDot: true,
                    ...(Math.abs(dotRadius - 2.8) > 0.05 ? { dotRadius } : {}),
                },
            ];
            onChange({ ...spec, points: nextPoints }, true);
            setSelections([{ kind: "point", index: nextPoints.length - 1 }]);
            return;
        }

        if (tool === "add-axes") {
            const step = spec.axes?.step ?? 20;
            if (spec.axes) {
                const nextAxes = { ...spec.axes, originX: pos.x, originY: pos.y };
                onChange(updateAxesInSpec(spec, nextAxes), true);
            } else {
                const base = createDefaultFigureAxes(width, height, "full");
                const xMin = -Math.max(4, Math.min(8, Math.floor((pos.x - activeViewBox.x - 24) / step)));
                const xMax = Math.max(4, Math.min(8, Math.floor((activeViewBox.x + activeViewBox.width - pos.x - 24) / step)));
                const yMax = Math.max(3, Math.min(7, Math.floor((pos.y - activeViewBox.y - 24) / step)));
                const yMin = -Math.max(3, Math.min(7, Math.floor((activeViewBox.y + activeViewBox.height - pos.y - 24) / step)));
                onChange(
                    {
                        ...spec,
                        axes: { ...base, originX: pos.x, originY: pos.y, xMin, xMax, yMin, yMax },
                    },
                    true
                );
            }
            setSelections([{ kind: "axes" }]);
            return;
        }

        if (tool === "add-label") {
            const nextLabels = [...spec.labels, { text: "标注", x: pos.x, y: pos.y, fontSize: 14 }];
            onChange({ ...spec, labels: nextLabels }, true);
            const newIdx = nextLabels.length - 1;
            setSelections([{ kind: "label", index: newIdx }]);
            onEditElement?.({ kind: "label", index: newIdx });
            return;
        }

        if (tool === "add-curve") {
            const last = pendingCurvePoints[pendingCurvePoints.length - 1];
            if (last && Math.hypot(last.x - pos.x, last.y - pos.y) < 3 * hitScale) {
                return;
            }
            setPendingCurvePoints((prev) => [...prev, pos]);
            return;
        }

        if (tool === "add-segment") {
            const fromPt = pendingSegmentFrom ? pointMap.get(pendingSegmentFrom) : undefined;
            if (fromPt && Math.hypot(raw.x - fromPt.x, raw.y - fromPt.y) < 3.5 * hitScale) {
                setPendingSegmentFrom(null);
                return;
            }

            const hitIdx = findNearestPointIndex(
                pos.x,
                pos.y,
                8 * hitScale,
                pendingSegmentFrom ?? undefined
            );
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
                    {
                        from: pendingSegmentFrom,
                        to: targetId,
                        style: segmentStyle,
                        ...(strokeWidth !== 2 ? { strokeWidth } : {}),
                    },
                ];
                onChange({ ...spec, points: nextPoints, segments: nextSegments }, true);
                setSelections([{ kind: "segment", index: nextSegments.length - 1 }]);
                setPendingSegmentFrom(null);
            }
            return;
        }

        if (tool === "add-circle") {
            const hitIdx = findNearestPointIndex(pos.x, pos.y, 9 * hitScale);
            if (!pendingCircleCenter || !spec.points.some((p) => p.id === pendingCircleCenter)) {
                let centerId: string;
                let nextPoints = spec.points;
                if (hitIdx !== -1) {
                    centerId = spec.points[hitIdx].id;
                } else {
                    centerId = spec.points.some((p) => p.id === "O")
                        ? getNextPointId(spec.points)
                        : "O";
                    nextPoints = [
                        ...spec.points,
                        {
                            id: centerId,
                            x: pos.x,
                            y: pos.y,
                            showDot: true,
                            ...(Math.abs(dotRadius - 2.8) > 0.05 ? { dotRadius } : {}),
                        },
                    ];
                    onChange({ ...spec, points: nextPoints }, true);
                }
                setPendingCircleCenter(centerId);
            } else {
                const centerPt = pointMap.get(pendingCircleCenter);
                if (centerPt) {
                    const radius = Math.max(6, round1(Math.hypot(pos.x - centerPt.x, pos.y - centerPt.y)));
                    const nextCircles = [
                        ...spec.circles,
                        {
                            center: pendingCircleCenter,
                            r: radius,
                            style: segmentStyle,
                            ...(strokeWidth !== 2 ? { strokeWidth } : {}),
                        },
                    ];
                    onChange({ ...spec, circles: nextCircles }, true);
                    setSelections([{ kind: "circle", index: nextCircles.length - 1 }]);
                }
                setPendingCircleCenter(null);
            }
            return;
        }

        if (tool === "select") {
            if (e.shiftKey || boxSelectMode) {
                setDragging({
                    kind: "marquee",
                    startRaw: raw,
                    currentRaw: raw,
                    additive: Boolean(e.ctrlKey || e.metaKey),
                });
                return;
            }
            const container = scrollContainerRef.current;
            setSelections([]);
            dragRecordedRef.current = false;
            setDragging({
                kind: "canvas",
                startClientX: e.clientX,
                startClientY: e.clientY,
                startScrollLeft: container?.scrollLeft ?? 0,
                startScrollTop: container?.scrollTop ?? 0,
                startPanX: currentPan.x,
                startPanY: currentPan.y,
            });
        }
    };

    const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (tool !== "select" || e.button !== 0) return;
        if (e.target !== scrollContainerRef.current) return;
        if (e.shiftKey || boxSelectMode) {
            const raw = toRawSvgCoords(e.clientX, e.clientY);
            setDragging({
                kind: "marquee",
                startRaw: raw,
                currentRaw: raw,
                additive: Boolean(e.ctrlKey || e.metaKey),
            });
            return;
        }
        const container = scrollContainerRef.current;
        setSelections([]);
        dragRecordedRef.current = false;
        setDragging({
            kind: "canvas",
            startClientX: e.clientX,
            startClientY: e.clientY,
            startScrollLeft: container?.scrollLeft ?? 0,
            startScrollTop: container?.scrollTop ?? 0,
            startPanX: currentPan.x,
            startPanY: currentPan.y,
        });
    };

    const processDragMove = useCallback(
        (clientX: number, clientY: number) => {
            if (!dragging) return;
            if (dragging.kind === "canvas") {
                const dx = clientX - dragging.startClientX;
                const dy = clientY - dragging.startClientY;
                if (hasViewport) {
                    setPan({
                        x: Math.round(dragging.startPanX + dx),
                        y: Math.round(dragging.startPanY + dy),
                    });
                    return;
                }
                const container = scrollContainerRef.current;
                const maxScrollX = container
                    ? Math.max(0, container.scrollWidth - container.clientWidth)
                    : 0;
                const maxScrollY = container
                    ? Math.max(0, container.scrollHeight - container.clientHeight)
                    : 0;

                let nextPanX = dragging.startPanX;
                let nextPanY = dragging.startPanY;
                let panChanged = false;

                if (container && maxScrollX > 1) {
                    container.scrollLeft = Math.max(
                        0,
                        Math.min(maxScrollX, dragging.startScrollLeft - dx)
                    );
                } else {
                    const boundX = Math.max(160, Math.round((container?.clientWidth ?? width) * 0.7));
                    nextPanX = Math.max(
                        -boundX,
                        Math.min(boundX, Math.round(dragging.startPanX + dx))
                    );
                    panChanged = true;
                }

                if (container && maxScrollY > 1) {
                    container.scrollTop = Math.max(
                        0,
                        Math.min(maxScrollY, dragging.startScrollTop - dy)
                    );
                } else {
                    const boundY = Math.max(120, Math.round((container?.clientHeight ?? height) * 0.7));
                    nextPanY = Math.max(
                        -boundY,
                        Math.min(boundY, Math.round(dragging.startPanY + dy))
                    );
                    panChanged = true;
                }

                if (panChanged) {
                    setPan({ x: nextPanX, y: nextPanY });
                }
                return;
            }

            if (tool !== "select") return;

            if (dragging.kind === "marquee") {
                const raw = toRawSvgCoords(clientX, clientY);
                setDragging({ ...dragging, currentRaw: raw });
                return;
            }

            if (dragging.kind === "multi-drag") {
                const raw = toRawSvgCoords(clientX, clientY);
                const dx = round1(raw.x - dragging.startRaw.x);
                const dy = round1(raw.y - dragging.startRaw.y);
                const shouldRecord = !dragRecordedRef.current;
                if (shouldRecord) dragRecordedRef.current = true;
                onChange(
                    moveSelectionsInSpec(dragging.snapshot, selectedList, dx, dy),
                    shouldRecord
                );
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
                return;
            }

            if (dragging.kind === "point-label") {
                const raw = toRawSvgCoords(clientX, clientY);
                const targetPt = spec.points[dragging.index];
                if (!targetPt) return;
                const nextTx = targetPt.x + dragging.startDx + (raw.x - dragging.startRaw.x);
                const nextTy = targetPt.y + dragging.startDy + (raw.y - dragging.startRaw.y);
                const nextDx = round1(nextTx - targetPt.x);
                const nextDy = round1(nextTy - targetPt.y);
                const shouldRecord = !dragRecordedRef.current;
                if (shouldRecord) dragRecordedRef.current = true;
                const nextPoints = spec.points.map((pt, idx) =>
                    idx === dragging.index ? { ...pt, labelDx: nextDx, labelDy: nextDy } : pt
                );
                onChange({ ...spec, points: nextPoints }, shouldRecord);
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
                return;
            }

            if (dragging.kind === "axes-range" && dragging.snapshot.axes) {
                const baseAxes = dragging.snapshot.axes;
                const raw = toRawSvgCoords(clientX, clientY);
                const step = Math.max(8, Math.min(80, baseAxes.step ?? 20));
                const shouldRecord = !dragRecordedRef.current;
                let nextVal = dragging.startValue;
                if (dragging.edge === "xMin") {
                    nextVal = Math.min(0, dragging.startValue + Math.round((raw.x - dragging.startRaw.x) / step));
                } else if (dragging.edge === "xMax") {
                    nextVal = Math.max(1, dragging.startValue + Math.round((raw.x - dragging.startRaw.x) / step));
                } else if (dragging.edge === "yMin") {
                    nextVal = Math.min(0, dragging.startValue + Math.round((dragging.startRaw.y - raw.y) / step));
                } else if (dragging.edge === "yMax") {
                    nextVal = Math.max(1, dragging.startValue + Math.round((dragging.startRaw.y - raw.y) / step));
                }
                if (!spec.axes || nextVal !== spec.axes[dragging.edge]) {
                    if (shouldRecord) dragRecordedRef.current = true;
                    const nextAxes = { ...baseAxes, [dragging.edge]: nextVal };
                    onChange(updateAxesInSpec(dragging.snapshot, nextAxes), shouldRecord);
                }
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
                return;
            }

            if (dragging.kind === "axes-scale" && dragging.snapshot.axes) {
                const baseAxes = dragging.snapshot.axes;
                const raw = toRawSvgCoords(clientX, clientY);
                const xMax = Math.max(1, Math.round(baseAxes.xMax));
                const yMax = Math.max(1, Math.round(baseAxes.yMax));
                const stepX = (raw.x - baseAxes.originX) / xMax;
                const stepY = (baseAxes.originY - raw.y) / yMax;
                const nextStep = Math.max(8, Math.min(80, Math.round((stepX + stepY) / 2)));
                const shouldRecord = !dragRecordedRef.current;
                if (!spec.axes || nextStep !== (spec.axes.step ?? 20)) {
                    if (shouldRecord) dragRecordedRef.current = true;
                    const nextAxes = { ...baseAxes, step: nextStep };
                    onChange(updateAxesInSpec(dragging.snapshot, nextAxes), shouldRecord);
                }
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
                return;
            }

            const { snap } = computePosAndSnap(clientX, clientY);
            const pos = { x: snap.x, y: snap.y };
            const shouldRecord = !dragRecordedRef.current;
            if (shouldRecord) dragRecordedRef.current = true;

            if (dragging.kind === "point") {
                const nextPoints = spec.points.map((pt, idx) =>
                    idx === dragging.index ? { ...pt, x: pos.x, y: pos.y } : pt
                );
                onChange({ ...spec, points: nextPoints }, shouldRecord);
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
            } else if (dragging.kind === "segment-endpoint") {
                if (Math.hypot(pos.x - dragging.fixedPoint.x, pos.y - dragging.fixedPoint.y) < 4) {
                    return;
                }
                const nextPoints = spec.points.map((pt) =>
                    pt.id === dragging.pointId ? { ...pt, x: pos.x, y: pos.y } : pt
                );
                onChange({ ...spec, points: nextPoints }, shouldRecord);
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
            } else if (dragging.kind === "label") {
                const nextLabels = spec.labels.map((lbl, idx) =>
                    idx === dragging.index ? { ...lbl, x: pos.x, y: pos.y } : lbl
                );
                onChange({ ...spec, labels: nextLabels }, shouldRecord);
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
                onChange({ ...spec, curves: nextCurves }, shouldRecord);
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
            } else if (dragging.kind === "axes-origin" && dragging.snapshot.axes) {
                const nextAxes = { ...dragging.snapshot.axes, originX: pos.x, originY: pos.y };
                onChange(updateAxesInSpec(dragging.snapshot, nextAxes), shouldRecord);
                if (!dragging.recorded) {
                    setDragging({ ...dragging, recorded: true });
                }
            }
        },
        [dragging, tool, hasViewport, width, height, setPan, toRawSvgCoords, spec, selectedList, onChange, computePosAndSnap]
    );

    const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        if (
            dragging?.kind === "canvas" ||
            dragging?.kind === "marquee" ||
            dragging?.kind === "multi-drag" ||
            dragging?.kind === "point-label" ||
            dragging?.kind === "axes-range" ||
            dragging?.kind === "axes-scale"
        ) {
            setHoverCoord(null);
            setHoverSnap(null);
            processDragMove(e.clientX, e.clientY);
            return;
        }
        const { snap } = computePosAndSnap(e.clientX, e.clientY);
        const pos = { x: snap.x, y: snap.y };
        setHoverCoord(pos);
        setHoverSnap(snap);

        if (dragging) {
            processDragMove(e.clientX, e.clientY);
        }
    };

    const stopDragging = useCallback(() => {
        if (dragging?.kind === "marquee") {
            const minX = Math.min(dragging.startRaw.x, dragging.currentRaw.x);
            const maxX = Math.max(dragging.startRaw.x, dragging.currentRaw.x);
            const minY = Math.min(dragging.startRaw.y, dragging.currentRaw.y);
            const maxY = Math.max(dragging.startRaw.y, dragging.currentRaw.y);
            if (maxX - minX < 3 && maxY - minY < 3) {
                if (!dragging.additive) {
                    setSelections([]);
                }
            } else {
                const hits: FigureSelectionItem[] = [];
                spec.points.forEach((pt, idx) => {
                    if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
                        hits.push({ kind: "point", index: idx });
                    }
                });
                spec.segments.forEach((seg, idx) => {
                    const p1 = pointMap.get(seg.from);
                    const p2 = pointMap.get(seg.to);
                    if (p1 && p2 && segmentIntersectsBox(p1, p2, minX, minY, maxX, maxY)) {
                        hits.push({ kind: "segment", index: idx });
                    }
                });
                spec.circles.forEach((c, idx) => {
                    const center = resolveCircleCenter(c, pointMap);
                    if (!center) return;
                    const r = resolveCircleRadius(c, center, pointMap);
                    if (!r) return;
                    const nearX = Math.max(minX, Math.min(center.x, maxX));
                    const nearY = Math.max(minY, Math.min(center.y, maxY));
                    const minDist = Math.hypot(center.x - nearX, center.y - nearY);
                    const farX = Math.abs(center.x - minX) > Math.abs(center.x - maxX) ? minX : maxX;
                    const farY = Math.abs(center.y - minY) > Math.abs(center.y - maxY) ? minY : maxY;
                    const maxDist = Math.hypot(center.x - farX, center.y - farY);
                    if (minDist <= r + 4 && maxDist >= r - 4) {
                        hits.push({ kind: "circle", index: idx });
                    }
                });
                spec.arcs.forEach((a, idx) => {
                    const center = resolveCircleCenter(a, pointMap);
                    if (!center) return;
                    const r = resolveCircleRadius(a, center, pointMap);
                    if (!r) return;
                    if (
                        center.x + r >= minX &&
                        center.x - r <= maxX &&
                        center.y + r >= minY &&
                        center.y - r <= maxY
                    ) {
                        hits.push({ kind: "arc", index: idx });
                    }
                });
                (spec.curves ?? []).forEach((cv, idx) => {
                    if (cv.points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY)) {
                        hits.push({ kind: "curve", index: idx });
                    }
                });
                spec.labels.forEach((lbl, idx) => {
                    if (
                        lbl.x >= minX - 10 &&
                        lbl.x <= maxX + 10 &&
                        lbl.y >= minY - 12 &&
                        lbl.y <= maxY + 6
                    ) {
                        hits.push({ kind: "label", index: idx });
                    }
                });
                if (
                    spec.axes &&
                    spec.axes.originX >= minX &&
                    spec.axes.originX <= maxX &&
                    spec.axes.originY >= minY &&
                    spec.axes.originY <= maxY
                ) {
                    hits.push({ kind: "axes" });
                }

                if (dragging.additive) {
                    const merged = [...selectedList];
                    for (const h of hits) {
                        if (!hasFigureSelection(merged, h)) {
                            merged.push(h);
                        }
                    }
                    setSelections(merged);
                } else {
                    setSelections(hits);
                }
            }
        }
        dragRecordedRef.current = false;
        setDragging(null);
    }, [dragging, pointMap, selectedList, setSelections, spec]);

    useEffect(() => {
        if (!dragging) return;
        const handleWindowMove = (e: PointerEvent) => {
            if (e.target && svgRef.current && svgRef.current.contains(e.target as Node)) {
                return;
            }
            processDragMove(e.clientX, e.clientY);
        };
        const handleWindowUp = () => {
            stopDragging();
        };
        window.addEventListener("pointermove", handleWindowMove);
        window.addEventListener("pointerup", handleWindowUp);
        window.addEventListener("pointercancel", handleWindowUp);
        return () => {
            window.removeEventListener("pointermove", handleWindowMove);
            window.removeEventListener("pointerup", handleWindowUp);
            window.removeEventListener("pointercancel", handleWindowUp);
        };
    }, [dragging, processDragMove, stopDragging]);

    const gridLines = useMemo(() => {
        if (!showGrid) return null;
        const verticals: number[] = [];
        const horizontals: number[] = [];
        for (let x = gridStep; x < width; x += gridStep) verticals.push(x);
        for (let y = gridStep; y < height; y += gridStep) horizontals.push(y);
        return { verticals, horizontals };
    }, [showGrid, width, height, gridStep]);

    const axesPrimitives = useMemo(() => {
        if (!spec.axes) return null;
        return computeAxesPrimitives(spec.axes, width, height, { unbounded: true });
    }, [spec.axes, width, height]);

    const pendingFromPoint = pendingSegmentFrom ? pointMap.get(pendingSegmentFrom) : undefined;
    const pendingCirclePt = pendingCircleCenter ? pointMap.get(pendingCircleCenter) : undefined;

    const previewParabola = useMemo(() => {
        if (!isParabolaMode || !spec.axes || pendingCurvePoints.length < 2) return null;
        const ptsWithHover = hoverCoord
            ? [...pendingCurvePoints, hoverCoord]
            : pendingCurvePoints;
        let fit =
            ptsWithHover.length >= 3
                ? fitParabolaFromCanvasPoints(ptsWithHover, spec.axes, segmentStyle)
                : null;
        if ((!fit || !fit.ok) && pendingCurvePoints.length >= 3) {
            fit = fitParabolaFromCanvasPoints(pendingCurvePoints, spec.axes, segmentStyle);
        }
        if (!fit || !fit.ok || fit.curves.length === 0) return null;
        const paths = fit.curves
            .map((cv) => buildCurvePathD(cv))
            .filter((d): d is string => Boolean(d));
        if (paths.length === 0) return null;
        return { paths, formulaText: fit.formulaText };
    }, [isParabolaMode, spec.axes, pendingCurvePoints, hoverCoord, segmentStyle]);

    const previewCurveD = useMemo(() => {
        if (tool !== "add-curve" || pendingCurvePoints.length === 0 || previewParabola) return null;
        const pts = hoverCoord ? [...pendingCurvePoints, hoverCoord] : pendingCurvePoints;
        return buildCurvePathD({ points: pts, mode: "smooth", style: segmentStyle });
    }, [tool, pendingCurvePoints, hoverCoord, segmentStyle, previewParabola]);

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        if (!onZoomChange || (!e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.25 : -0.25;
        const nextZoom = Math.max(0.25, Math.min(5, Math.round((zoom + delta) * 100) / 100));
        if (nextZoom === zoom) return;
        if (hasViewport && onPanChange && scrollContainerRef.current) {
            const rect = scrollContainerRef.current.getBoundingClientRect();
            const sx = e.clientX - rect.left - rect.width / 2;
            const sy = e.clientY - rect.top - rect.height / 2;
            const ratio = nextZoom / zoom;
            onPanChange({
                x: Math.round(sx * (1 - ratio) + currentPan.x * ratio),
                y: Math.round(sy * (1 - ratio) + currentPan.y * ratio),
            });
        }
        onZoomChange(nextZoom);
    };

    const isEmptySpec =
        !spec.axes &&
        spec.points.length === 0 &&
        spec.segments.length === 0 &&
        spec.circles.length === 0 &&
        spec.arcs.length === 0 &&
        (spec.curves?.length ?? 0) === 0 &&
        spec.labels.length === 0;

    return (
        <div className={fullscreen || fillHeight ? "flex flex-col flex-1 min-h-0 gap-1.5" : "space-y-1.5"}>
            <div
                ref={scrollContainerRef}
                onWheel={handleWheel}
                onPointerDown={handleContainerPointerDown}
                className={`relative rounded-xl border bg-white shadow-inner ${
                    hasViewport ? "overflow-hidden" : "overflow-auto p-2"
                } ${
                    fullscreen || fillHeight
                        ? "flex-1 min-h-0"
                        : "h-[420px] sm:h-[520px]"
                } ${!hasViewport && zoom <= 1 ? "flex items-center justify-center" : ""} ${
                    spacePanning || tool === "select"
                        ? dragging?.kind === "canvas"
                            ? "cursor-grabbing"
                            : "cursor-grab"
                        : ""
                }`}
            >
                <svg
                    ref={svgRef}
                    viewBox={`${activeViewBox.x} ${activeViewBox.y} ${activeViewBox.width} ${activeViewBox.height}`}
                    preserveAspectRatio={hasViewport ? "none" : "xMidYMid meet"}
                    className="block select-none touch-none shrink-0"
                    style={
                        hasViewport
                            ? {
                                  width: "100%",
                                  height: "100%",
                                  cursor:
                                      spacePanning || tool === "select"
                                          ? dragging?.kind === "canvas"
                                              ? "grabbing"
                                              : "grab"
                                          : "crosshair",
                              }
                            : {
                                  width: zoom <= 1 ? "100%" : `${zoom * 100}%`,
                                  height: zoom <= 1 ? "100%" : "auto",
                                  aspectRatio: `${width} / ${height}`,
                                  transform:
                                      currentPan.x !== 0 || currentPan.y !== 0
                                          ? `translate(${currentPan.x}px, ${currentPan.y}px)`
                                          : undefined,
                                  cursor:
                                      spacePanning || tool === "select"
                                          ? dragging
                                              ? "grabbing"
                                              : "grab"
                                          : "crosshair",
                              }
                    }
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={stopDragging}
                    onDoubleClick={() => {
                        const minPts = isParabolaMode ? 3 : 2;
                        if (tool === "add-curve" && pendingCurvePoints.length >= minPts) {
                            finishPendingCurve();
                        }
                    }}
                    onPointerLeave={() => {
                        setHoverCoord(null);
                        setHoverSnap(null);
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
                        {showGrid && (
                            <pattern
                                id="editor-grid-pattern"
                                width={gridStep}
                                height={gridStep}
                                patternUnits="userSpaceOnUse"
                            >
                                <line
                                    x1={0}
                                    y1={0}
                                    x2={0}
                                    y2={gridStep}
                                    stroke="#cbd5e1"
                                    strokeWidth={0.75}
                                    vectorEffect="non-scaling-stroke"
                                />
                                <line
                                    x1={0}
                                    y1={0}
                                    x2={gridStep}
                                    y2={0}
                                    stroke="#cbd5e1"
                                    strokeWidth={0.75}
                                    vectorEffect="non-scaling-stroke"
                                />
                                {snapToGrid && (
                                    <>
                                        <circle cx={0} cy={0} r={1.1 * hitScale} fill="#94a3b8" />
                                        <circle cx={gridStep} cy={0} r={1.1 * hitScale} fill="#94a3b8" />
                                        <circle cx={0} cy={gridStep} r={1.1 * hitScale} fill="#94a3b8" />
                                        <circle cx={gridStep} cy={gridStep} r={1.1 * hitScale} fill="#94a3b8" />
                                    </>
                                )}
                            </pattern>
                        )}
                    </defs>

                    {/* 辅助网格与交叉点（覆盖整个可见视口，仅编辑器内可见，不写入导出 SVG） */}
                    {showGrid && (
                        <g className="pointer-events-none" opacity={0.5}>
                            {hasViewport ? (
                                <rect
                                    x={activeViewBox.x}
                                    y={activeViewBox.y}
                                    width={activeViewBox.width}
                                    height={activeViewBox.height}
                                    fill="url(#editor-grid-pattern)"
                                />
                            ) : (
                                gridLines && (
                                    <>
                                        {gridLines.verticals.map((x) => (
                                            <line
                                                key={`vx-${x}`}
                                                x1={x}
                                                y1={0}
                                                x2={x}
                                                y2={height}
                                                stroke="#cbd5e1"
                                                strokeWidth={0.75}
                                            />
                                        ))}
                                        {gridLines.horizontals.map((y) => (
                                            <line
                                                key={`hy-${y}`}
                                                x1={0}
                                                y1={y}
                                                x2={width}
                                                y2={y}
                                                stroke="#cbd5e1"
                                                strokeWidth={0.75}
                                            />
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
                                    </>
                                )
                            )}
                        </g>
                    )}

                    {/* 平面直角坐标系预览与原点拖拽柄 */}
                    {spec.axes && axesPrimitives && (
                        <g>
                            {axesPrimitives.gridLines.map((g, i) => (
                                <line
                                    key={`ax-g-${i}`}
                                    x1={g.x1}
                                    y1={g.y1}
                                    x2={g.x2}
                                    y2={g.y2}
                                    stroke="#e2e8f0"
                                    strokeWidth={1}
                                    className="pointer-events-none"
                                />
                            ))}
                            <line
                                x1={axesPrimitives.xAxis.x1}
                                y1={axesPrimitives.xAxis.y1}
                                x2={axesPrimitives.xAxis.x2}
                                y2={axesPrimitives.xAxis.y2}
                                stroke="transparent"
                                strokeWidth={12}
                                data-figure-hit="axes-x"
                                className={tool === "select" ? "cursor-pointer" : "pointer-events-none"}
                                onPointerDown={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    selectFromPointer({ kind: "axes" }, e);
                                }}
                                onDoubleClick={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    setSelections([{ kind: "axes" }]);
                                    onEditElement?.({ kind: "axes" });
                                }}
                            />
                            <line
                                x1={axesPrimitives.xAxis.x1}
                                y1={axesPrimitives.xAxis.y1}
                                x2={axesPrimitives.xAxis.x2}
                                y2={axesPrimitives.xAxis.y2}
                                stroke={isItemSelected({ kind: "axes" }) ? "#059669" : "#000000"}
                                strokeWidth={1.6}
                                markerEnd="url(#editor-arrow)"
                                className="pointer-events-none"
                            />
                            <line
                                x1={axesPrimitives.yAxis.x1}
                                y1={axesPrimitives.yAxis.y1}
                                x2={axesPrimitives.yAxis.x2}
                                y2={axesPrimitives.yAxis.y2}
                                stroke="transparent"
                                strokeWidth={12}
                                data-figure-hit="axes-y"
                                className={tool === "select" ? "cursor-pointer" : "pointer-events-none"}
                                onPointerDown={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    selectFromPointer({ kind: "axes" }, e);
                                }}
                                onDoubleClick={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    setSelections([{ kind: "axes" }]);
                                    onEditElement?.({ kind: "axes" });
                                }}
                            />
                            <line
                                x1={axesPrimitives.yAxis.x1}
                                y1={axesPrimitives.yAxis.y1}
                                x2={axesPrimitives.yAxis.x2}
                                y2={axesPrimitives.yAxis.y2}
                                stroke={isItemSelected({ kind: "axes" }) ? "#059669" : "#000000"}
                                strokeWidth={1.6}
                                markerEnd="url(#editor-arrow)"
                                className="pointer-events-none"
                            />
                            {axesPrimitives.ticks.map((tk, i) => (
                                <line
                                    key={`ax-tk-${i}`}
                                    x1={tk.x1}
                                    y1={tk.y1}
                                    x2={tk.x2}
                                    y2={tk.y2}
                                    stroke="#000000"
                                    strokeWidth={1.2}
                                    className="pointer-events-none"
                                />
                            ))}
                            {axesPrimitives.tickLabels.map((tl, i) => (
                                <text
                                    key={`ax-tl-${i}`}
                                    x={tl.x}
                                    y={tl.y}
                                    fontFamily="sans-serif"
                                    fontSize={10}
                                    textAnchor={tl.anchor}
                                    fill="#334155"
                                    className="pointer-events-none"
                                >
                                    {tl.text}
                                </text>
                            ))}
                            {axesPrimitives.axisLabels.map((al, i) => (
                                <text
                                    key={`ax-lbl-${i}`}
                                    x={al.x}
                                    y={al.y}
                                    fontFamily="serif"
                                    fontSize={13}
                                    fontStyle={al.italic ? "italic" : "normal"}
                                    textAnchor="middle"
                                    fill="#000000"
                                    className="pointer-events-none"
                                >
                                    {al.text}
                                </text>
                            ))}
                            {tool === "select" && spec.axes && (
                                <>
                                    <circle
                                        cx={spec.axes.originX}
                                        cy={spec.axes.originY}
                                        r={9}
                                        fill="transparent"
                                        stroke="none"
                                        data-figure-hit="axes-origin"
                                        className="cursor-grab active:cursor-grabbing"
                                        onPointerDown={(e) => {
                                            e.stopPropagation();
                                            dragRecordedRef.current = false;
                                            const res = selectFromPointer({ kind: "axes" }, e);
                                            if (res.toggled) return;
                                            if (res.keepMulti) {
                                                setDragging({
                                                    kind: "multi-drag",
                                                    startRaw: toRawSvgCoords(e.clientX, e.clientY),
                                                    snapshot: spec,
                                                    recorded: false,
                                                });
                                                return;
                                            }
                                            setDragging({ kind: "axes-origin", snapshot: spec, recorded: false });
                                        }}
                                        onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            setSelections([{ kind: "axes" }]);
                                            onEditElement?.({ kind: "axes" });
                                        }}
                                    >
                                        <title>拖拽移动坐标原点，双击编辑坐标系参数</title>
                                    </circle>

                                    {/* 4 个轴端手柄：直接拖拽即可扩展或收缩 X/Y 轴刻度范围 */}
                                    {(
                                        [
                                            {
                                                edge: "xMin" as const,
                                                cx: Math.min(axesPrimitives.xAxis.x1, spec.axes.originX - 14),
                                                cy: axesPrimitives.xAxis.y1,
                                                cursor: "cursor-ew-resize",
                                                hit: "axes-xmin",
                                                title: "左右拖拽调整 X 轴负半轴范围",
                                            },
                                            {
                                                edge: "xMax" as const,
                                                cx: axesPrimitives.xAxis.x2,
                                                cy: axesPrimitives.xAxis.y2,
                                                cursor: "cursor-ew-resize",
                                                hit: "axes-xmax",
                                                title: "左右拖拽调整 X 轴正半轴范围",
                                            },
                                            {
                                                edge: "yMin" as const,
                                                cx: axesPrimitives.yAxis.x1,
                                                cy: Math.max(axesPrimitives.yAxis.y1, spec.axes.originY + 14),
                                                cursor: "cursor-ns-resize",
                                                hit: "axes-ymin",
                                                title: "上下拖拽调整 Y 轴负半轴范围",
                                            },
                                            {
                                                edge: "yMax" as const,
                                                cx: axesPrimitives.yAxis.x2,
                                                cy: axesPrimitives.yAxis.y2,
                                                cursor: "cursor-ns-resize",
                                                hit: "axes-ymax",
                                                title: "上下拖拽调整 Y 轴正半轴范围",
                                            },
                                        ]
                                    ).map((handle) => (
                                        <circle
                                            key={handle.hit}
                                            cx={handle.cx}
                                            cy={handle.cy}
                                            r={9}
                                            fill="transparent"
                                            stroke="none"
                                            data-figure-hit={handle.hit}
                                            className={handle.cursor}
                                            onPointerDown={(e) => {
                                                if (!spec.axes) return;
                                                e.stopPropagation();
                                                dragRecordedRef.current = false;
                                                const raw = toRawSvgCoords(e.clientX, e.clientY);
                                                setSelections([{ kind: "axes" }]);
                                                setDragging({
                                                    kind: "axes-range",
                                                    edge: handle.edge,
                                                    startRaw: raw,
                                                    startValue: spec.axes[handle.edge],
                                                    snapshot: spec,
                                                    recorded: false,
                                                });
                                            }}
                                        >
                                            <title>{handle.title}</title>
                                        </circle>
                                    ))}

                                    {/* 选中坐标系时在右上角提供单位步长（整体大小）缩放手柄 */}
                                    {isItemSelected({ kind: "axes" }) && (
                                        <rect
                                            x={
                                                spec.axes.originX +
                                                Math.max(1, Math.round(spec.axes.xMax)) *
                                                    Math.max(8, Math.min(80, spec.axes.step ?? 20)) -
                                                4.5
                                            }
                                            y={
                                                spec.axes.originY -
                                                Math.max(1, Math.round(spec.axes.yMax)) *
                                                    Math.max(8, Math.min(80, spec.axes.step ?? 20)) -
                                                4.5
                                            }
                                            width={9}
                                            height={9}
                                            rx={2}
                                            fill="#10b981"
                                            stroke="#ffffff"
                                            strokeWidth={1.2}
                                            data-figure-hit="axes-scale"
                                            className="cursor-nwse-resize"
                                            onPointerDown={(e) => {
                                                e.stopPropagation();
                                                dragRecordedRef.current = false;
                                                setDragging({ kind: "axes-scale", snapshot: spec, recorded: false });
                                            }}
                                        >
                                            <title>斜向拖拽缩放坐标系单位刻度大小 (step)</title>
                                        </rect>
                                    )}
                                </>
                            )}
                        </g>
                    )}

                    {/* 智能吸附高亮提示与平行/垂直参考线 */}
                    {hoverCoord &&
                        (snapToGrid ||
                            (hoverSnap &&
                                hoverSnap.kind !== "free" &&
                                (hoverSnap.kind !== "axes-grid" || snapToAxesGrid))) && (
                        <g className="pointer-events-none">
                            {hoverSnap?.lineGuide && (
                                <>
                                    <line
                                        x1={hoverSnap.lineGuide.segAx}
                                        y1={hoverSnap.lineGuide.segAy}
                                        x2={hoverSnap.lineGuide.segBx}
                                        y2={hoverSnap.lineGuide.segBy}
                                        stroke="#10b981"
                                        strokeWidth={2.2}
                                        strokeDasharray="4,2"
                                        opacity={0.75}
                                    />
                                    {hoverSnap.lineGuide.footX !== undefined &&
                                        hoverSnap.lineGuide.footY !== undefined && (
                                            <circle
                                                cx={hoverSnap.lineGuide.footX}
                                                cy={hoverSnap.lineGuide.footY}
                                                r={3}
                                                fill="#10b981"
                                            />
                                        )}
                                </>
                            )}
                            {hoverSnap?.kind === "axes-grid" && spec.axes && (
                                <>
                                    <line
                                        x1={hoverCoord.x}
                                        y1={hoverCoord.y}
                                        x2={hoverCoord.x}
                                        y2={spec.axes.originY}
                                        stroke="#10b981"
                                        strokeWidth={1.2}
                                        strokeDasharray="3,3"
                                        opacity={0.6}
                                    />
                                    <line
                                        x1={hoverCoord.x}
                                        y1={hoverCoord.y}
                                        x2={spec.axes.originX}
                                        y2={hoverCoord.y}
                                        stroke="#10b981"
                                        strokeWidth={1.2}
                                        strokeDasharray="3,3"
                                        opacity={0.6}
                                    />
                                </>
                            )}
                            <circle
                                cx={hoverCoord.x}
                                cy={hoverCoord.y}
                                r={hoverSnap && hoverSnap.kind !== "grid" && hoverSnap.kind !== "free" ? 4.5 : 3.5}
                                fill="rgba(16, 185, 129, 0.22)"
                                stroke="#10b981"
                                strokeWidth={1.3}
                            />
                        </g>
                    )}

                    {/* 圆 */}
                    {spec.circles.map((c, idx) => {
                        const center = resolveCircleCenter(c, pointMap);
                        if (!center) return null;
                        const r = resolveCircleRadius(c, center, pointMap);
                        if (!r) return null;
                        const isSelected = isItemSelected({ kind: "circle", index: idx });
                        const baseSw = c.strokeWidth || 2;
                        return (
                            <g key={`circle-${idx}`}>
                                <circle
                                    cx={center.x}
                                    cy={center.y}
                                    r={r}
                                    fill={c.fill === "light" ? "rgba(0,0,0,0.06)" : "none"}
                                    stroke={isSelected ? "#059669" : "#000000"}
                                    strokeWidth={isSelected ? Math.max(2.8, baseSw + 0.8) : baseSw}
                                    strokeDasharray={c.style === "dashed" ? "5,4" : undefined}
                                    className="pointer-events-none"
                                />
                                <circle
                                    cx={center.x}
                                    cy={center.y}
                                    r={r}
                                    fill="none"
                                    stroke="transparent"
                                    strokeWidth={12}
                                    data-figure-hit={`circle-${idx}`}
                                    className={tool === "select" ? "cursor-pointer" : "pointer-events-none"}
                                    onPointerDown={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        const res = selectFromPointer({ kind: "circle", index: idx }, e);
                                        if (res.keepMulti) {
                                            setDragging({
                                                kind: "multi-drag",
                                                startRaw: toRawSvgCoords(e.clientX, e.clientY),
                                                snapshot: spec,
                                                recorded: false,
                                            });
                                        }
                                    }}
                                    onDoubleClick={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        setSelections([{ kind: "circle", index: idx }]);
                                        onEditElement?.({ kind: "circle", index: idx });
                                    }}
                                />
                            </g>
                        );
                    })}

                    {/* 圆弧与直角标记 */}
                    {spec.arcs.map((a, idx) => {
                        const center = resolveCircleCenter(a, pointMap);
                        if (!center) return null;
                        const r = resolveCircleRadius(a, center, pointMap);
                        if (!r) return null;
                        const d = a.rightAngle
                            ? buildRightAnglePathD(center.x, center.y, r, a.startAngle, a.endAngle)
                            : buildArcPathD(center.x, center.y, r, a.startAngle, a.endAngle);
                        if (!d) return null;
                        const isSelected = isItemSelected({ kind: "arc", index: idx });
                        const baseSw = a.strokeWidth || (a.rightAngle ? 1.6 : 2);
                        return (
                            <g key={`arc-${idx}`}>
                                <path
                                    d={d}
                                    fill="none"
                                    stroke={isSelected ? "#059669" : "#000000"}
                                    strokeWidth={isSelected ? Math.max(2.6, baseSw + 0.8) : baseSw}
                                    strokeLinecap={a.rightAngle ? "square" : "round"}
                                    strokeDasharray={!a.rightAngle && a.style === "dashed" ? "5,4" : undefined}
                                    className="pointer-events-none"
                                />
                                <path
                                    d={d}
                                    fill="none"
                                    stroke="transparent"
                                    strokeWidth={12}
                                    data-figure-hit={`arc-${idx}`}
                                    className={tool === "select" ? "cursor-pointer" : "pointer-events-none"}
                                    onPointerDown={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        const res = selectFromPointer({ kind: "arc", index: idx }, e);
                                        if (res.keepMulti) {
                                            setDragging({
                                                kind: "multi-drag",
                                                startRaw: toRawSvgCoords(e.clientX, e.clientY),
                                                snapshot: spec,
                                                recorded: false,
                                            });
                                        }
                                    }}
                                    onDoubleClick={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        setSelections([{ kind: "arc", index: idx }]);
                                        onEditElement?.({ kind: "arc", index: idx });
                                    }}
                                />
                            </g>
                        );
                    })}

                    {/* 平滑曲线 */}
                    {(spec.curves ?? []).map((cv, idx) => {
                        const d = buildCurvePathD(cv);
                        if (!d) return null;
                        const isSelected = isItemSelected({ kind: "curve", index: idx });
                        const baseSw = cv.strokeWidth || 2;
                        return (
                            <g key={`curve-${idx}`}>
                                <path
                                    d={d}
                                    fill="none"
                                    stroke="transparent"
                                    strokeWidth={12}
                                    data-figure-hit={`curve-${idx}`}
                                    className={tool === "select" ? "cursor-pointer" : undefined}
                                    onPointerDown={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        const res = selectFromPointer({ kind: "curve", index: idx }, e);
                                        if (res.keepMulti) {
                                            setDragging({
                                                kind: "multi-drag",
                                                startRaw: toRawSvgCoords(e.clientX, e.clientY),
                                                snapshot: spec,
                                                recorded: false,
                                            });
                                        }
                                    }}
                                    onDoubleClick={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        setSelections([{ kind: "curve", index: idx }]);
                                        onEditElement?.({ kind: "curve", index: idx });
                                    }}
                                />
                                <path
                                    d={d}
                                    fill="none"
                                    stroke={isSelected ? "#059669" : "#000000"}
                                    strokeWidth={isSelected ? Math.max(2.8, baseSw + 0.8) : baseSw}
                                    strokeLinecap="round"
                                    strokeDasharray={cv.style === "dashed" ? "5,4" : undefined}
                                    markerEnd={cv.arrow ? "url(#editor-arrow)" : undefined}
                                    className="pointer-events-none"
                                />
                                {/* 选中曲线时展示控制点可拖拽 */}
                                {isSelected &&
                                    selectedList.length === 1 &&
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
                                                dragRecordedRef.current = false;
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

                    {/* 正在绘制中的曲线 / 拟合抛物线预览 */}
                    {tool === "add-curve" && pendingCurvePoints.length > 0 && (
                        <g className="pointer-events-none">
                            {previewParabola?.paths.map((pd, pIdx) => (
                                <path
                                    key={`preview-pb-${pIdx}`}
                                    d={pd}
                                    fill="none"
                                    stroke="#059669"
                                    strokeWidth={2}
                                    strokeDasharray={segmentStyle === "dashed" ? "5,4" : "4,3"}
                                />
                            ))}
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
                        const isSelected = isItemSelected({ kind: "segment", index: idx });
                        const isAnglePicked = tool === "add-angle" && pendingAngleFirst?.index === idx;
                        const isAngleHover = tool === "add-angle" && hoveredSegmentIdx === idx;
                        const segInteractive = tool === "select" || tool === "add-angle";
                        const segStroke = isAnglePicked
                            ? "#0284c7"
                            : isAngleHover
                            ? "#0ea5e9"
                            : isSelected
                            ? "#059669"
                            : "#000000";
                        const baseSw = seg.strokeWidth || 2;
                        return (
                            <g key={`seg-${idx}`}>
                                <line
                                    x1={p1.x}
                                    y1={p1.y}
                                    x2={p2.x}
                                    y2={p2.y}
                                    stroke="transparent"
                                    strokeWidth={12}
                                    data-figure-hit={`segment-${idx}`}
                                    className={segInteractive ? "cursor-pointer" : undefined}
                                    onPointerEnter={() => {
                                        if (tool === "add-angle") setHoveredSegmentIdx(idx);
                                    }}
                                    onPointerLeave={() => {
                                        if (tool === "add-angle") {
                                            setHoveredSegmentIdx((prev) => (prev === idx ? null : prev));
                                        }
                                    }}
                                    onPointerDown={(e) => {
                                        if (tool === "add-angle") {
                                            handleSegmentAngleClick(idx, e);
                                            return;
                                        }
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        const res = selectFromPointer({ kind: "segment", index: idx }, e);
                                        if (res.keepMulti) {
                                            setDragging({
                                                kind: "multi-drag",
                                                startRaw: toRawSvgCoords(e.clientX, e.clientY),
                                                snapshot: spec,
                                                recorded: false,
                                            });
                                        }
                                    }}
                                    onDoubleClick={(e) => {
                                        if (tool !== "select") return;
                                        e.stopPropagation();
                                        setSelections([{ kind: "segment", index: idx }]);
                                        onEditElement?.({ kind: "segment", index: idx });
                                    }}
                                />
                                <line
                                    x1={p1.x}
                                    y1={p1.y}
                                    x2={p2.x}
                                    y2={p2.y}
                                    stroke={segStroke}
                                    strokeWidth={
                                        isSelected || isAnglePicked
                                            ? Math.max(3, baseSw + 0.8)
                                            : isAngleHover
                                            ? Math.max(2.6, baseSw + 0.4)
                                            : baseSw
                                    }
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

                    {/* 点与点名标签（无默认虚线圆，仅选中/悬停/待连线起点时显示简洁提示圈） */}
                    {spec.points.map((pt, idx) => {
                        const isSelected = isItemSelected({ kind: "point", index: idx });
                        const isHovered = tool === "select" && hoveredPointIdx === idx;
                        const isPending =
                            (tool === "add-segment" && pendingSegmentFrom === pt.id) ||
                            (tool === "add-circle" && pendingCircleCenter === pt.id);
                        const displayLabel = pt.label !== undefined ? pt.label : pt.id;
                        const offset = computeAutoPointLabelOffset(pt, pointMap, spec.segments);
                        const tx = pt.x + offset.dx;
                        const ty = pt.y + offset.dy;

                        return (
                            <g key={`pt-${pt.id}-${idx}`}>
                                {pt.showDot && (
                                    <circle
                                        cx={pt.x}
                                        cy={pt.y}
                                        r={pt.dotRadius || 2.8}
                                        fill="#000000"
                                        className="pointer-events-none"
                                    />
                                )}
                                {(isPending || isSelected || isHovered) && (
                                    <circle
                                        cx={pt.x}
                                        cy={pt.y}
                                        r={isPending ? 5 : 7}
                                        fill={
                                            isPending
                                                ? "rgba(16, 185, 129, 0.28)"
                                                : "rgba(16, 185, 129, 0.14)"
                                        }
                                        stroke="#059669"
                                        strokeWidth={1.4}
                                        className="pointer-events-none"
                                    />
                                )}
                                {tool === "select" && (
                                    <circle
                                        cx={pt.x}
                                        cy={pt.y}
                                        r={10}
                                        fill="transparent"
                                        stroke="none"
                                        data-figure-hit={`point-${idx}`}
                                        className="cursor-grab active:cursor-grabbing"
                                        onPointerEnter={() => setHoveredPointIdx(idx)}
                                        onPointerLeave={() => setHoveredPointIdx((prev) => (prev === idx ? null : prev))}
                                        onPointerDown={(e) => {
                                            e.stopPropagation();
                                            dragRecordedRef.current = false;
                                            const res = selectFromPointer({ kind: "point", index: idx }, e);
                                            if (res.toggled) return;
                                            if (res.keepMulti) {
                                                setDragging({
                                                    kind: "multi-drag",
                                                    startRaw: toRawSvgCoords(e.clientX, e.clientY),
                                                    snapshot: spec,
                                                    recorded: false,
                                                });
                                                return;
                                            }
                                            setDragging({ kind: "point", index: idx, recorded: false });
                                        }}
                                        onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            setSelections([{ kind: "point", index: idx }]);
                                            onEditElement?.({ kind: "point", index: idx });
                                        }}
                                    />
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
                                        data-figure-hit={`point-label-${idx}`}
                                        className={
                                            tool === "select"
                                                ? "cursor-grab active:cursor-grabbing"
                                                : "pointer-events-none"
                                        }
                                        onPointerDown={(e) => {
                                            if (tool !== "select") return;
                                            e.stopPropagation();
                                            dragRecordedRef.current = false;
                                            const raw = toRawSvgCoords(e.clientX, e.clientY);
                                            const res = selectFromPointer({ kind: "point", index: idx }, e);
                                            if (res.toggled) return;
                                            if (res.keepMulti) {
                                                setDragging({
                                                    kind: "multi-drag",
                                                    startRaw: raw,
                                                    snapshot: spec,
                                                    recorded: false,
                                                });
                                                return;
                                            }
                                            setDragging({
                                                kind: "point-label",
                                                index: idx,
                                                startRaw: raw,
                                                startDx: tx - pt.x,
                                                startDy: ty - pt.y,
                                                recorded: false,
                                            });
                                        }}
                                        onDoubleClick={(e) => {
                                            if (tool !== "select") return;
                                            e.stopPropagation();
                                            setSelections([{ kind: "point", index: idx }]);
                                            onEditElement?.({ kind: "point", index: idx });
                                        }}
                                    >
                                        {displayLabel.trim()}
                                    </text>
                                )}
                            </g>
                        );
                    })}

                    {/* 自由文本标注 */}
                    {spec.labels.map((lbl, idx) => {
                        const isSelected = isItemSelected({ kind: "label", index: idx });
                        return (
                            <g
                                key={`lbl-${idx}`}
                                data-figure-hit={`label-${idx}`}
                                className={tool === "select" ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"}
                                onPointerDown={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    dragRecordedRef.current = false;
                                    const res = selectFromPointer({ kind: "label", index: idx }, e);
                                    if (res.toggled) return;
                                    if (res.keepMulti) {
                                        setDragging({
                                            kind: "multi-drag",
                                            startRaw: toRawSvgCoords(e.clientX, e.clientY),
                                            snapshot: spec,
                                            recorded: false,
                                        });
                                        return;
                                    }
                                    setDragging({ kind: "label", index: idx, recorded: false });
                                }}
                                onDoubleClick={(e) => {
                                    if (tool !== "select") return;
                                    e.stopPropagation();
                                    setSelections([{ kind: "label", index: idx }]);
                                    onEditElement?.({ kind: "label", index: idx });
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

                    {/* 选中单条线段时在两端展示可拖拽端点手柄，支持拖拽改变长度与方向 */}
                    {tool === "select" &&
                        selectedList.length === 1 &&
                        selectedList[0].kind === "segment" && (() => {
                            const segIdx = selectedList[0].index;
                            const seg = spec.segments[segIdx];
                            if (!seg) return null;
                            const pFrom = pointMap.get(seg.from);
                            const pTo = pointMap.get(seg.to);
                            if (!pFrom || !pTo) return null;
                            const handles = [
                                { hit: "segment-end-from", pt: pFrom, fixed: pTo, pointId: seg.from },
                                { hit: "segment-end-to", pt: pTo, fixed: pFrom, pointId: seg.to },
                            ];
                            return (
                                <g>
                                    {handles.map((h) => {
                                        const dx0 = h.pt.x - h.fixed.x;
                                        const dy0 = h.pt.y - h.fixed.y;
                                        const len0 = Math.hypot(dx0, dy0);
                                        const unitDir =
                                            len0 > 1e-3 ? { ux: dx0 / len0, uy: dy0 / len0 } : null;
                                        return (
                                            <circle
                                                key={h.hit}
                                                cx={h.pt.x}
                                                cy={h.pt.y}
                                                r={5.5}
                                                fill="#10b981"
                                                stroke="#ffffff"
                                                strokeWidth={1.5}
                                                data-figure-hit={h.hit}
                                                className="cursor-grab active:cursor-grabbing"
                                                onPointerDown={(e) => {
                                                    e.stopPropagation();
                                                    dragRecordedRef.current = false;
                                                    setDragging({
                                                        kind: "segment-endpoint",
                                                        segmentIndex: segIdx,
                                                        pointId: h.pointId,
                                                        fixedPoint: { x: h.fixed.x, y: h.fixed.y },
                                                        unitDir,
                                                        recorded: false,
                                                    });
                                                }}
                                                onDoubleClick={(e) => {
                                                    e.stopPropagation();
                                                    onEditElement?.({ kind: "segment", index: segIdx });
                                                }}
                                            >
                                                <title>拖拽端点改变线段长度与方向（沿原方向可保持倾角）</title>
                                            </circle>
                                        );
                                    })}
                                </g>
                            );
                        })()}

                    {/* 框选矩形 */}
                    {dragging?.kind === "marquee" && (
                        <rect
                            x={Math.min(dragging.startRaw.x, dragging.currentRaw.x)}
                            y={Math.min(dragging.startRaw.y, dragging.currentRaw.y)}
                            width={Math.abs(dragging.currentRaw.x - dragging.startRaw.x)}
                            height={Math.abs(dragging.currentRaw.y - dragging.startRaw.y)}
                            fill="rgba(16, 185, 129, 0.12)"
                            stroke="#059669"
                            strokeWidth={1.2}
                            strokeDasharray="4,2"
                            className="pointer-events-none"
                        />
                    )}
                </svg>

                {/* 空白画布引导提示 */}
                {isEmptySpec && (
                    <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center p-4 text-center">
                        <span className="text-xs text-slate-300">
                            整个白色可见区域均可自由绘制 · 按住空格或鼠标中键可拖动画布，Ctrl + 滚轮缩放
                        </span>
                    </div>
                )}

                {/* 平移或缩放画布后的快捷复位按钮 */}
                {(currentPan.x !== 0 || currentPan.y !== 0 || zoom !== 1) && (
                    <div className="absolute top-2 right-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setPan({ x: 0, y: 0 });
                                onZoomChange?.(1);
                            }}
                            className="h-6 px-2 text-[11px] shadow-sm"
                            aria-label="复位画布位置"
                        >
                            复位画布
                        </Button>
                    </div>
                )}

                {/* 画曲线过程中的快捷完成按钮 */}
                {tool === "add-curve" && pendingCurvePoints.length > 0 && (
                    <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-lg border bg-background/95 px-2 py-1 shadow-sm">
                        <span className="text-[11px] text-muted-foreground mr-1">
                            已取 {pendingCurvePoints.length} 点
                            {previewParabola ? ` · ${previewParabola.formulaText}` : ""}
                        </span>
                        {pendingCurvePoints.length >= (isParabolaMode ? 3 : 2) && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={finishPendingCurve}
                                className="h-6 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                            >
                                <Check className="h-3 w-3" />
                                {isParabolaMode ? "完成拟合" : "完成曲线"}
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

            {/* 操作提示与当前坐标 / 吸附状态 */}
            <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                <span>
                    {tool === "select" &&
                        (boxSelectMode
                            ? "框选模式：直接拖拽画布即可框选多个元素，或点击元素逐个加选/减选；Shift + 拖拽也可框选。"
                            : "提示：选中线段可拖拽两端绿色手柄改变长度（沿原方向可保持倾角）；拖拽点/字母或 Shift+点击多选，拖拽空白处移动画布，双击改参数。")}
                    {tool === "add-point" && "点击画布任意位置添加新顶点（支持吸附线段/中点/圆周/网格）。"}
                    {tool === "add-segment" &&
                        (pendingSegmentFrom
                            ? `已选起点「${pendingSegmentFrom}」，点击终点连线（支持水平/竖直、平行 ∥、垂直 ⊥、垂足与线上吸附）。`
                            : "依次点击两个点（或线段/空白处）连接线段；支持水平/竖直、平行与垂直吸附。")}
                    {tool === "add-angle" &&
                        (pendingAngleFirst
                            ? `已选第 1 条线（${spec.segments[pendingAngleFirst.index]?.from ?? ""}${spec.segments[pendingAngleFirst.index]?.to ?? ""}），请点击第 2 条相交线自动标角/直角（Esc 取消）。`
                            : "依次点击两条相交线段，自动标注夹角度数或直角标记 ┐。")}
                    {tool === "add-circle" &&
                        (pendingCircleCenter
                            ? `已选圆心「${pendingCircleCenter}」，请点击圆周位置确定半径。`
                            : "点击已有顶点或空白处确定圆心。")}
                    {tool === "add-curve" &&
                        (isParabolaMode
                            ? pendingCurvePoints.length >= 3
                                ? "已满足 3 点拟合条件：可继续点选更多点，双击画布 / 按 Enter / 点「完成拟合」生成抛物线。"
                                : "抛物线拟合：在坐标系上顺次点击 ≥3 个点（建议点击整数刻度点），自动拟合 y = ax² + bx + c。"
                            : pendingCurvePoints.length >= 2
                            ? "继续点击添加曲线经过点，双击画布或按 Enter / 点「完成曲线」结束。"
                            : "依次点击曲线经过的 2 个及以上点（或切换「抛物线拟合」/「输入解析式」）。")}
                    {tool === "add-axes" && "点击画布任意位置放置（或移动）平面直角坐标系原点；双击坐标轴可改刻度。"}
                    {tool === "add-label" && "点击画布任意位置添加文本标注，随后可直接编辑文字与数学符号。"}
                </span>
                <span className="font-mono shrink-0 ml-2 flex items-center gap-1.5">
                    {tool === "add-angle" && angleFeedback && (
                        <span className="rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 px-1.5 py-0.5 text-[10px] font-sans font-medium">
                            {angleFeedback}
                        </span>
                    )}
                    {tool === "add-curve" && curveFeedback && (
                        <span className="rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-sans font-medium">
                            {curveFeedback}
                        </span>
                    )}
                    {hoverSnap?.label && (
                        <span className="rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-sans font-medium">
                            {hoverSnap.label}
                        </span>
                    )}
                    {hoverCoord && `(${Math.round(hoverCoord.x)}, ${Math.round(hoverCoord.y)})`}
                </span>
            </div>
        </div>
    );
}
