import { buildFunctionPlotFromFormula } from "@/lib/figure-function-plot";
import {
    computeSegmentLengthAndAngle,
    roundCoord,
    type FigureAxes,
    type FigureCurve,
    type FigureLabel,
    type FigurePoint,
    type FigureSpec,
} from "@/lib/figure-spec";
import type { FigureSelectionItem } from "./types";

/**
 * 重命名顶点，并同步更新线段、圆、弧上的点引用；若名称与其他顶点冲突则仅更新显示标签。
 */
export function renamePointInSpec(
    spec: FigureSpec,
    index: number,
    rawNewName: string
): FigureSpec | null {
    const newName = rawNewName.trim();
    const oldPt = spec.points[index];
    if (!oldPt || !newName) return null;

    const oldDisplay = oldPt.label !== undefined && oldPt.label !== "" ? oldPt.label : oldPt.id;
    if (newName === oldPt.id && (oldPt.label === undefined || oldPt.label === oldPt.id)) {
        return null;
    }

    const hasCollision = spec.points.some((p, i) => i !== index && p.id === newName);
    if (hasCollision) {
        if (oldDisplay === newName && oldPt.label === newName) return null;
        const nextPoints = spec.points.map((p, i) =>
            i === index ? { ...p, label: newName } : p
        );
        return { ...spec, points: nextPoints };
    }

    const oldId = oldPt.id;
    const nextPoints = spec.points.map((p, i) => {
        if (i !== index) return p;
        const nextPt: FigurePoint = { ...p, id: newName };
        delete nextPt.label;
        return nextPt;
    });
    const nextSegments = spec.segments.map((s) => ({
        ...s,
        from: s.from === oldId ? newName : s.from,
        to: s.to === oldId ? newName : s.to,
    }));
    const nextCircles = spec.circles.map((c) => ({
        ...c,
        ...(c.center === oldId ? { center: newName } : {}),
        ...(c.through === oldId ? { through: newName } : {}),
    }));
    const nextArcs = spec.arcs.map((a) => ({
        ...a,
        ...(a.center === oldId ? { center: newName } : {}),
        ...(a.through === oldId ? { through: newName } : {}),
    }));

    return {
        ...spec,
        points: nextPoints,
        segments: nextSegments,
        circles: nextCircles,
        arcs: nextArcs,
    };
}

const POINT_LETTER_RE = /^[A-Za-z](?:[0-9₀-₉]{1,2}|['′]{1,2})?$/;
const CURVE_EQUATION_RE = /^(?:[yf]\s*(?:\([^)]+\))?\s*=|.*=\s*.*(?:x|²|\/))/i;

function minDistToCurve(lbl: FigureLabel, curve: FigureCurve): number {
    let min = Infinity;
    const pts = curve.points;
    for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const d = Math.hypot(lbl.x - pt.x, lbl.y - pt.y);
        if (d < min) min = d;
        if (i + 1 < pts.length) {
            const next = pts[i + 1];
            const mx = (pt.x + next.x) / 2;
            const my = (pt.y + next.y) / 2;
            const dm = Math.hypot(lbl.x - mx, lbl.y - my);
            if (dm < min) min = dm;
        }
    }
    return min;
}

/**
 * 为新建函数曲线与方程标注生成唯一关联分组 ID。
 */
export function createCurveGroupId(): string {
    return `eq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * 批量删除选中的图元（删除点时会一并清理关联线段、圆/弧引用及对应的点字母标注）。
 */
export function removeSelectionsFromSpec(
    spec: FigureSpec,
    targets: FigureSelectionItem[]
): FigureSpec {
    if (targets.length === 0) return spec;

    const removedPointIndices = new Set<number>();
    const removedSegIndices = new Set<number>();
    const removedCircleIndices = new Set<number>();
    const removedArcIndices = new Set<number>();
    const removedCurveIndices = new Set<number>();
    const removedLabelIndices = new Set<number>();
    let removeAxes = false;

    for (const target of targets) {
        switch (target.kind) {
            case "point":
                removedPointIndices.add(target.index);
                break;
            case "segment":
                removedSegIndices.add(target.index);
                break;
            case "circle":
                removedCircleIndices.add(target.index);
                break;
            case "arc":
                removedArcIndices.add(target.index);
                break;
            case "curve":
                removedCurveIndices.add(target.index);
                break;
            case "label":
                removedLabelIndices.add(target.index);
                break;
            case "axes":
                removeAxes = true;
                break;
        }
    }

    const removedPoints: FigurePoint[] = [];
    const removedPointIds = new Set<string>();
    const remainingPoints: FigurePoint[] = [];

    spec.points.forEach((pt, idx) => {
        if (removedPointIndices.has(idx)) {
            removedPoints.push(pt);
            removedPointIds.add(pt.id);
        } else {
            remainingPoints.push(pt);
        }
    });

    const nextSegments = spec.segments.filter(
        (s, idx) =>
            !removedSegIndices.has(idx) &&
            !removedPointIds.has(s.from) &&
            !removedPointIds.has(s.to)
    );

    const nextCircles = spec.circles
        .filter((c, idx) => {
            if (removedCircleIndices.has(idx)) return false;
            if (c.center && removedPointIds.has(c.center)) return false;
            if (c.through && removedPointIds.has(c.through) && !c.r) return false;
            return true;
        })
        .map((c) => {
            if (c.through && removedPointIds.has(c.through)) {
                const next = { ...c };
                delete next.through;
                return next;
            }
            return c;
        });

    const nextArcs = spec.arcs
        .filter((a, idx) => {
            if (removedArcIndices.has(idx)) return false;
            if (a.center && removedPointIds.has(a.center)) return false;
            if (a.through && removedPointIds.has(a.through) && !a.r) return false;
            return true;
        })
        .map((a) => {
            if (a.through && removedPointIds.has(a.through)) {
                const next = { ...a };
                delete next.through;
                return next;
            }
            return a;
        });

    const allCurves = spec.curves ?? [];
    const removedCurves: FigureCurve[] = [];
    const nextCurves: FigureCurve[] = [];
    allCurves.forEach((cv, idx) => {
        if (removedCurveIndices.has(idx)) {
            removedCurves.push(cv);
        } else {
            nextCurves.push(cv);
        }
    });

    const removedGroupIds = new Set(
        removedCurves.map((cv) => cv.groupId).filter((id): id is string => Boolean(id))
    );
    const remainingGroupIds = new Set(
        nextCurves.map((cv) => cv.groupId).filter((id): id is string => Boolean(id))
    );

    const nextLabels = spec.labels.filter((lbl, idx) => {
        if (removedLabelIndices.has(idx)) return false;

        // 1. 删除曲线时同步删除与该曲线关联的方程标注（仅当该组已无剩余曲线时）
        if (lbl.groupId && removedGroupIds.has(lbl.groupId) && !remainingGroupIds.has(lbl.groupId)) {
            return false;
        }
        if (!lbl.groupId && removedCurves.length > 0) {
            const text = lbl.text.trim();
            if (text && CURVE_EQUATION_RE.test(text)) {
                let bestDeletedDist = Infinity;
                for (const cv of removedCurves) {
                    const d = minDistToCurve(lbl, cv);
                    if (d < bestDeletedDist) bestDeletedDist = d;
                }
                if (bestDeletedDist <= 48) {
                    const closerToRemaining = nextCurves.some(
                        (other) => minDistToCurve(lbl, other) <= bestDeletedDist
                    );
                    if (!closerToRemaining) {
                        return false;
                    }
                }
            }
        }

        // 2. 删除点时同步清理对应的字母标注
        if (removedPoints.length === 0) return true;
        const text = lbl.text.trim();
        if (!text) return true;

        for (const pt of removedPoints) {
            const dist = Math.hypot(lbl.x - pt.x, lbl.y - pt.y);
            const names = new Set(
                [pt.id.trim(), ...(pt.label ? [pt.label.trim()] : [])].filter(Boolean)
            );
            if (names.has(text) && dist <= 60) {
                return false;
            }
            if (POINT_LETTER_RE.test(text) && dist <= 44) {
                const closerToRemaining = remainingPoints.some(
                    (other) => Math.hypot(lbl.x - other.x, lbl.y - other.y) <= dist
                );
                if (!closerToRemaining) {
                    return false;
                }
            }
        }
        return true;
    });

    return {
        ...spec,
        axes: removeAxes ? null : spec.axes,
        points: remainingPoints,
        segments: nextSegments,
        circles: nextCircles,
        arcs: nextArcs,
        curves: nextCurves,
        labels: nextLabels,
    };
}

/**
 * 删除指定选中的图元（删除点时会一并清理关联线段及对应的字母标注）。
 */
export function removeSelectionFromSpec(
    spec: FigureSpec,
    target: FigureSelectionItem
): FigureSpec {
    return removeSelectionsFromSpec(spec, [target]);
}

/**
 * 批量平移多个选中图元（基于快照偏移 dx/dy，避免累加漂移）。
 */
export function moveSelectionsInSpec(
    spec: FigureSpec,
    targets: FigureSelectionItem[],
    dx: number,
    dy: number
): FigureSpec {
    if (targets.length === 0 || (dx === 0 && dy === 0)) return spec;

    const pointIndices = new Set<number>();
    const pointIdToIndex = new Map<string, number>();
    spec.points.forEach((pt, idx) => pointIdToIndex.set(pt.id, idx));

    const circleIndices = new Set<number>();
    const arcIndices = new Set<number>();
    const curveIndices = new Set<number>();
    const labelIndices = new Set<number>();
    let moveAxes = false;

    for (const target of targets) {
        switch (target.kind) {
            case "point":
                pointIndices.add(target.index);
                break;
            case "segment": {
                const seg = spec.segments[target.index];
                if (seg) {
                    const i1 = pointIdToIndex.get(seg.from);
                    const i2 = pointIdToIndex.get(seg.to);
                    if (i1 !== undefined) pointIndices.add(i1);
                    if (i2 !== undefined) pointIndices.add(i2);
                }
                break;
            }
            case "circle": {
                circleIndices.add(target.index);
                const c = spec.circles[target.index];
                if (c?.center) {
                    const ci = pointIdToIndex.get(c.center);
                    if (ci !== undefined) pointIndices.add(ci);
                }
                break;
            }
            case "arc": {
                arcIndices.add(target.index);
                const a = spec.arcs[target.index];
                if (a?.center) {
                    const ai = pointIdToIndex.get(a.center);
                    if (ai !== undefined) pointIndices.add(ai);
                }
                break;
            }
            case "curve":
                curveIndices.add(target.index);
                break;
            case "label":
                labelIndices.add(target.index);
                break;
            case "axes":
                moveAxes = true;
                break;
        }
    }

    return {
        ...spec,
        axes:
            moveAxes && spec.axes
                ? {
                      ...spec.axes,
                      originX: roundCoord(spec.axes.originX + dx),
                      originY: roundCoord(spec.axes.originY + dy),
                  }
                : spec.axes,
        points: spec.points.map((pt, idx) =>
            pointIndices.has(idx)
                ? { ...pt, x: roundCoord(pt.x + dx), y: roundCoord(pt.y + dy) }
                : pt
        ),
        circles: spec.circles.map((c, idx) =>
            circleIndices.has(idx) && !c.center && typeof c.cx === "number" && typeof c.cy === "number"
                ? { ...c, cx: roundCoord(c.cx + dx), cy: roundCoord(c.cy + dy) }
                : c
        ),
        arcs: spec.arcs.map((a, idx) =>
            arcIndices.has(idx) && !a.center && typeof a.cx === "number" && typeof a.cy === "number"
                ? { ...a, cx: roundCoord(a.cx + dx), cy: roundCoord(a.cy + dy) }
                : a
        ),
        curves: (spec.curves ?? []).map((cv, idx) =>
            curveIndices.has(idx)
                ? {
                      ...cv,
                      points: cv.points.map((p) => ({
                          x: roundCoord(p.x + dx),
                          y: roundCoord(p.y + dy),
                      })),
                  }
                : cv
        ),
        labels: spec.labels.map((lbl, idx) =>
            labelIndices.has(idx)
                ? { ...lbl, x: roundCoord(lbl.x + dx), y: roundCoord(lbl.y + dy) }
                : lbl
        ),
    };
}

/**
 * 更新坐标系参数，并同步变换画布上所有已绘制的点、圆/弧、曲线、文本与函数图像，
 * 使图形的数学坐标与函数解析式跟随坐标系一起平移、缩放或随范围延展。
 */
export function updateAxesInSpec(spec: FigureSpec, nextAxes: FigureAxes): FigureSpec {
    const prev = spec.axes;
    if (!prev) {
        return { ...spec, axes: nextAxes };
    }

    const prevStep = Math.max(8, Math.min(80, prev.step ?? 20));
    const nextStep = Math.max(8, Math.min(80, nextAxes.step ?? 20));
    const stepRatio = nextStep / prevStep;
    const originChanged = prev.originX !== nextAxes.originX || prev.originY !== nextAxes.originY;
    const stepChanged = Math.abs(stepRatio - 1) > 1e-6;
    const rangeChanged =
        prev.xMin !== nextAxes.xMin ||
        prev.xMax !== nextAxes.xMax ||
        prev.yMin !== nextAxes.yMin ||
        prev.yMax !== nextAxes.yMax;

    if (!originChanged && !stepChanged && !rangeChanged) {
        return { ...spec, axes: nextAxes };
    }

    const mapX = (x: number) =>
        roundCoord(nextAxes.originX + ((x - prev.originX) / prevStep) * nextStep);
    const mapY = (y: number) =>
        roundCoord(nextAxes.originY - ((prev.originY - y) / prevStep) * nextStep);

    const nextPoints =
        originChanged || stepChanged
            ? spec.points.map((pt) => ({ ...pt, x: mapX(pt.x), y: mapY(pt.y) }))
            : spec.points;

    const nextCircles =
        originChanged || stepChanged
            ? spec.circles.map((c) => ({
                  ...c,
                  ...(typeof c.cx === "number" ? { cx: mapX(c.cx) } : {}),
                  ...(typeof c.cy === "number" ? { cy: mapY(c.cy) } : {}),
                  ...(stepChanged && typeof c.r === "number"
                      ? { r: roundCoord(Math.max(2, c.r * stepRatio)) }
                      : {}),
              }))
            : spec.circles;

    const nextArcs =
        originChanged || stepChanged
            ? spec.arcs.map((a) => ({
                  ...a,
                  ...(typeof a.cx === "number" ? { cx: mapX(a.cx) } : {}),
                  ...(typeof a.cy === "number" ? { cy: mapY(a.cy) } : {}),
                  ...(stepChanged && typeof a.r === "number" && !a.rightAngle
                      ? { r: roundCoord(Math.max(4, a.r * stepRatio)) }
                      : {}),
              }))
            : spec.arcs;

    const nextCurves: FigureCurve[] = [];
    const processedFormulaGroups = new Set<string>();
    const replottedLabelPos = new Map<string, FigureLabel>();

    for (const cv of spec.curves ?? []) {
        if (cv.formula) {
            if (cv.groupId && processedFormulaGroups.has(cv.groupId)) {
                continue;
            }
            if (cv.groupId) processedFormulaGroups.add(cv.groupId);

            const replot = buildFunctionPlotFromFormula(cv.formula, nextAxes, cv.style ?? "solid");
            if (replot.ok && replot.curves.length > 0) {
                for (const rc of replot.curves) {
                    nextCurves.push({
                        ...rc,
                        ...(cv.strokeWidth !== undefined ? { strokeWidth: cv.strokeWidth } : {}),
                        ...(cv.arrow ? { arrow: true } : {}),
                        ...(cv.groupId ? { groupId: cv.groupId } : {}),
                        formula: cv.formula,
                    });
                }
                if (cv.groupId && replot.suggestedLabel) {
                    replottedLabelPos.set(cv.groupId, replot.suggestedLabel);
                }
                continue;
            }
        }

        if (originChanged || stepChanged) {
            nextCurves.push({
                ...cv,
                points: cv.points.map((p) => ({ x: mapX(p.x), y: mapY(p.y) })),
            });
        } else {
            nextCurves.push(cv);
        }
    }

    const nextLabels = spec.labels.map((lbl) => {
        if (rangeChanged && lbl.groupId && replottedLabelPos.has(lbl.groupId)) {
            const suggested = replottedLabelPos.get(lbl.groupId)!;
            return {
                ...lbl,
                x: suggested.x,
                y: suggested.y,
                ...(suggested.anchor ? { anchor: suggested.anchor } : {}),
            };
        }
        if (originChanged || stepChanged) {
            return { ...lbl, x: mapX(lbl.x), y: mapY(lbl.y) };
        }
        return lbl;
    });

    return {
        ...spec,
        axes: nextAxes,
        points: nextPoints,
        circles: nextCircles,
        arcs: nextArcs,
        curves: nextCurves,
        labels: nextLabels,
    };
}

/**
 * 批量更新选中图元的样式、线宽或点大小。
 */
export function updateSelectionsStyleInSpec(
    spec: FigureSpec,
    targets: FigureSelectionItem[],
    patch: {
        style?: "solid" | "dashed";
        strokeWidth?: number;
        arrow?: boolean;
        showDot?: boolean;
        dotRadius?: number;
    }
): FigureSpec {
    if (targets.length === 0) return spec;

    const pointSet = new Set<number>();
    const segSet = new Set<number>();
    const circleSet = new Set<number>();
    const arcSet = new Set<number>();
    const curveSet = new Set<number>();

    for (const t of targets) {
        if (t.kind === "point") pointSet.add(t.index);
        else if (t.kind === "segment") segSet.add(t.index);
        else if (t.kind === "circle") circleSet.add(t.index);
        else if (t.kind === "arc") arcSet.add(t.index);
        else if (t.kind === "curve") curveSet.add(t.index);
    }

    const linePatch = {
        ...(patch.style !== undefined ? { style: patch.style } : {}),
        ...(patch.strokeWidth !== undefined ? { strokeWidth: patch.strokeWidth } : {}),
        ...(patch.arrow !== undefined ? { arrow: patch.arrow } : {}),
    };

    return {
        ...spec,
        points:
            pointSet.size > 0 && (patch.showDot !== undefined || patch.dotRadius !== undefined)
                ? spec.points.map((pt, i) =>
                      pointSet.has(i)
                          ? {
                                ...pt,
                                ...(patch.showDot !== undefined ? { showDot: patch.showDot } : {}),
                                ...(patch.dotRadius !== undefined ? { dotRadius: patch.dotRadius } : {}),
                            }
                          : pt
                  )
                : spec.points,
        segments:
            segSet.size > 0
                ? spec.segments.map((s, i) => (segSet.has(i) ? { ...s, ...linePatch } : s))
                : spec.segments,
        circles:
            circleSet.size > 0
                ? spec.circles.map((c, i) =>
                      circleSet.has(i)
                          ? {
                                ...c,
                                ...(patch.style !== undefined ? { style: patch.style } : {}),
                                ...(patch.strokeWidth !== undefined
                                    ? { strokeWidth: patch.strokeWidth }
                                    : {}),
                            }
                          : c
                  )
                : spec.circles,
        arcs:
            arcSet.size > 0
                ? spec.arcs.map((a, i) =>
                      arcSet.has(i)
                          ? {
                                ...a,
                                ...(patch.style !== undefined ? { style: patch.style } : {}),
                                ...(patch.strokeWidth !== undefined
                                    ? { strokeWidth: patch.strokeWidth }
                                    : {}),
                            }
                          : a
                  )
                : spec.arcs,
        curves:
            curveSet.size > 0
                ? (spec.curves ?? []).map((cv, i) =>
                      curveSet.has(i) ? { ...cv, ...linePatch } : cv
                  )
                : spec.curves,
    };
}

/**
 * 为底部状态栏生成当前选中图元的简短摘要文本。
 */
export function formatSelectionSummary(
    spec: FigureSpec,
    selection: FigureSelectionItem
): string {
    switch (selection.kind) {
        case "point": {
            const pt = spec.points[selection.index];
            if (!pt) return "点";
            const name = pt.label !== undefined && pt.label !== "" ? pt.label : pt.id;
            return `顶点 ${name || pt.id} (${Math.round(pt.x)}, ${Math.round(pt.y)})`;
        }
        case "segment": {
            const seg = spec.segments[selection.index];
            if (!seg) return "线段";
            const p1 = spec.points.find((p) => p.id === seg.from);
            const p2 = spec.points.find((p) => p.id === seg.to);
            if (p1 && p2) {
                const { length, angleDeg } = computeSegmentLengthAndAngle(p1, p2);
                return `线段 ${seg.from}${seg.to} (${Math.round(length)}px · ${Math.round(angleDeg)}°)`;
            }
            return `线段 ${seg.from}${seg.to}`;
        }
        case "circle": {
            const c = spec.circles[selection.index];
            if (!c) return "圆";
            return `圆${c.center ? ` (圆心 ${c.center})` : ""}`;
        }
        case "arc": {
            const a = spec.arcs[selection.index];
            if (!a) return "圆弧";
            return a.rightAngle ? "直角标记 ┐" : "角度弧";
        }
        case "curve":
            return `曲线 #${selection.index + 1}`;
        case "label": {
            const lbl = spec.labels[selection.index];
            return lbl ? `文本「${lbl.text}」` : "文本标注";
        }
        case "axes":
            return "平面直角坐标系";
    }
}

/**
 * 为多选状态栏生成已选中元素的摘要。
 */
export function formatSelectionsSummary(
    spec: FigureSpec,
    selections: FigureSelectionItem[]
): string {
    if (selections.length === 0) return "";
    if (selections.length === 1) return formatSelectionSummary(spec, selections[0]);

    const counts: Partial<Record<FigureSelectionItem["kind"], number>> = {};
    for (const item of selections) {
        counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    }
    const parts: string[] = [];
    if (counts.point) parts.push(`${counts.point} 点`);
    if (counts.segment) parts.push(`${counts.segment} 线`);
    if (counts.circle) parts.push(`${counts.circle} 圆`);
    if (counts.arc) parts.push(`${counts.arc} 弧`);
    if (counts.curve) parts.push(`${counts.curve} 曲线`);
    if (counts.label) parts.push(`${counts.label} 文本`);
    if (counts.axes) parts.push("坐标系");
    return `${selections.length} 个元素 (${parts.join(" · ")})`;
}
