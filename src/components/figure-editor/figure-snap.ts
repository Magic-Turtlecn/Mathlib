import {
    resolveCircleCenter,
    resolveCircleRadius,
    type FigurePoint,
    type FigureSpec,
} from "@/lib/figure-spec";

export interface LineGuide {
    segAx: number;
    segAy: number;
    segBx: number;
    segBy: number;
    footX?: number;
    footY?: number;
}

export interface SnapResult {
    x: number;
    y: number;
    kind:
        | "vertex"
        | "perp-foot"
        | "perp-ray"
        | "parallel-ray"
        | "horizontal"
        | "vertical"
        | "midpoint"
        | "segment"
        | "circle"
        | "axes-grid"
        | "grid"
        | "free";
    label?: string;
    /** 参考线段或垂足辅助线 */
    lineGuide?: LineGuide;
}

export interface ComputeSmartSnapOptions {
    snapToGrid: boolean;
    /** 是否启用坐标系整点刻度交点吸附（默认 true） */
    snapToAxesGrid?: boolean;
    gridStep: number;
    /** 在查找已有顶点吸附时排除的顶点 ID（如当前拖拽点或连线起点） */
    excludePointId?: string;
    /** 若提供起点（连线橡皮筋或拖拽起点），启用水平/竖直/平行/垂直/垂足方向吸附，且避免误吸附回起点 */
    originPoint?: { x: number; y: number } | null;
    /** 允许吸附回 originPoint 的最小自由距离（用于短线保护） */
    minOriginDistance?: number;
    /** 视图缩放导致的命中阈值倍率（默认 1） */
    snapScale?: number;
}

function round1(val: number): number {
    return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, val));
}

/**
 * 画布智能几何吸附：
 * 优先级：
 * 1. 已有顶点
 * 2. 线段垂足 (⊥ 垂足)
 * 3. 方向约束（水平 — / 竖直 | / 平行于某线段 ∥ / 垂直于某线段 ⊥，按角度误差最小优先）
 * 4. 线段中点
 * 5. 线段上任意点
 * 6. 圆周上
 * 7. 坐标系整数刻度交点
 * 8. 背景网格（带短线保护，不会把短线吸回起点）
 */
export function computeSmartSnap(
    rawPos: { x: number; y: number },
    spec: FigureSpec,
    pointMap: Map<string, FigurePoint>,
    options: ComputeSmartSnapOptions
): SnapResult {
    const {
        snapToGrid,
        snapToAxesGrid = true,
        gridStep,
        excludePointId,
        originPoint,
        minOriginDistance = 4,
        snapScale = 1,
    } = options;
    const scale = Math.max(0.4, Math.min(3, snapScale));
    const vertexThreshold = 8 * scale;
    const footThreshold = 9 * scale;
    const midThreshold = 6 * scale;
    const segThreshold = 5 * scale;
    const circleThreshold = 6 * scale;
    const axesGridThreshold = 8 * scale;
    const orthoPixelThreshold = 6 * scale;

    const originDist = originPoint
        ? Math.hypot(rawPos.x - originPoint.x, rawPos.y - originPoint.y)
        : Infinity;

    // 1. 已有顶点吸附（排除自身起点）
    let bestVertex: { pt: FigurePoint; dist: number } | null = null;
    for (const pt of spec.points) {
        if (excludePointId && pt.id === excludePointId) continue;
        const d = Math.hypot(pt.x - rawPos.x, pt.y - rawPos.y);
        if (d <= vertexThreshold && (!bestVertex || d < bestVertex.dist)) {
            bestVertex = { pt, dist: d };
        }
    }
    if (bestVertex) {
        const displayName = (bestVertex.pt.label || bestVertex.pt.id).trim();
        return {
            x: bestVertex.pt.x,
            y: bestVertex.pt.y,
            kind: "vertex",
            label: displayName ? `点 ${displayName}` : "顶点",
        };
    }

    // 2. 垂足吸附：从 originPoint 向某条线段作垂线，光标靠近垂足时精确吸附到垂足
    if (originPoint && originDist >= minOriginDistance) {
        let bestPerpFoot: { x: number; y: number; dist: number; segLabel: string; guide: LineGuide } | null = null;
        for (const seg of spec.segments) {
            if (excludePointId && (seg.from === excludePointId || seg.to === excludePointId)) continue;
            const a = pointMap.get(seg.from);
            const b = pointMap.get(seg.to);
            if (!a || !b) continue;
            const abx = b.x - a.x;
            const aby = b.y - a.y;
            const abLen2 = abx * abx + aby * aby;
            if (abLen2 < 4) continue;
            const t = ((originPoint.x - a.x) * abx + (originPoint.y - a.y) * aby) / abLen2;
            if (t < -0.02 || t > 1.02) continue;
            const clampedT = clamp(t, 0, 1);
            const fx = a.x + clampedT * abx;
            const fy = a.y + clampedT * aby;
            if (Math.hypot(originPoint.x - fx, originPoint.y - fy) < 3) continue;
            const d = Math.hypot(rawPos.x - fx, rawPos.y - fy);
            if (d <= footThreshold && (!bestPerpFoot || d < bestPerpFoot.dist)) {
                bestPerpFoot = {
                    x: round1(fx),
                    y: round1(fy),
                    dist: d,
                    segLabel: `${seg.from}${seg.to}`,
                    guide: {
                        footX: round1(fx),
                        footY: round1(fy),
                        segAx: a.x,
                        segAy: a.y,
                        segBx: b.x,
                        segBy: b.y,
                    },
                };
            }
        }
        if (bestPerpFoot) {
            return {
                x: bestPerpFoot.x,
                y: bestPerpFoot.y,
                kind: "perp-foot",
                label: `⊥ 垂足 (${bestPerpFoot.segLabel})`,
                lineGuide: bestPerpFoot.guide,
            };
        }
    }

    // 3. 方向吸附：水平 / 竖直（相对地平线）以及 平行 / 垂直于已有线段
    //    取角度误差最小者，确保自由画近水平/竖直线不会歪，也能精确画出平行线和垂线
    if (originPoint && originDist >= 6) {
        const vx = rawPos.x - originPoint.x;
        const vy = rawPos.y - originPoint.y;
        const vLen = Math.hypot(vx, vy);
        const uxRay = vx / vLen;
        const uyRay = vy / vLen;

        type DirCandidate = {
            x: number;
            y: number;
            angleErrRad: number;
            kind: "horizontal" | "vertical" | "parallel-ray" | "perp-ray";
            label: string;
            lineGuide?: LineGuide;
        };

        const candidates: DirCandidate[] = [];
        const orthoMaxAngle = (6 * Math.PI) / 180;
        const segAlignMaxAngle = (7 * Math.PI) / 180;

        // 3a. 水平（平行于地平线）
        const horizErr = Math.asin(Math.min(1, Math.abs(uyRay)));
        if (horizErr <= orthoMaxAngle || Math.abs(vy) <= orthoPixelThreshold) {
            let snapX =
                snapToGrid && gridStep > 0
                    ? Math.round(rawPos.x / gridStep) * gridStep
                    : round1(rawPos.x);
            if (spec.axes && snapToAxesGrid) {
                const step = Math.max(8, Math.min(80, spec.axes.step ?? 20));
                const kx = Math.round((rawPos.x - spec.axes.originX) / step);
                const ax = round1(spec.axes.originX + kx * step);
                const axesThreshold = Math.min(axesGridThreshold, step * 0.42);
                const xMin = Math.min(0, Math.round(spec.axes.xMin));
                const xMax = Math.max(1, Math.round(spec.axes.xMax));
                if (kx >= xMin && kx <= xMax && Math.abs(rawPos.x - ax) <= axesThreshold) {
                    snapX = ax;
                }
            }
            const finalX =
                Math.abs(snapX - originPoint.x) < minOriginDistance ? round1(rawPos.x) : snapX;
            candidates.push({
                x: finalX,
                y: originPoint.y,
                angleErrRad: horizErr,
                kind: "horizontal",
                label: "水平 —",
            });
        }

        // 3b. 竖直（垂直于地平线）
        const vertErr = Math.asin(Math.min(1, Math.abs(uxRay)));
        if (vertErr <= orthoMaxAngle || Math.abs(vx) <= orthoPixelThreshold) {
            let snapY =
                snapToGrid && gridStep > 0
                    ? Math.round(rawPos.y / gridStep) * gridStep
                    : round1(rawPos.y);
            if (spec.axes && snapToAxesGrid) {
                const step = Math.max(8, Math.min(80, spec.axes.step ?? 20));
                const ky = Math.round((spec.axes.originY - rawPos.y) / step);
                const ay = round1(spec.axes.originY - ky * step);
                const axesThreshold = Math.min(axesGridThreshold, step * 0.42);
                const yMin = Math.min(0, Math.round(spec.axes.yMin));
                const yMax = Math.max(1, Math.round(spec.axes.yMax));
                if (ky >= yMin && ky <= yMax && Math.abs(rawPos.y - ay) <= axesThreshold) {
                    snapY = ay;
                }
            }
            const finalY =
                Math.abs(snapY - originPoint.y) < minOriginDistance ? round1(rawPos.y) : snapY;
            candidates.push({
                x: originPoint.x,
                y: finalY,
                angleErrRad: vertErr,
                kind: "vertical",
                label: "竖直 |",
            });
        }

        // 3c. 平行 / 垂直于画布上任意已有线段
        for (const seg of spec.segments) {
            const a = pointMap.get(seg.from);
            const b = pointMap.get(seg.to);
            if (!a || !b) continue;
            const abx = b.x - a.x;
            const aby = b.y - a.y;
            const abLen = Math.hypot(abx, aby);
            if (abLen < 6) continue;
            const ux = abx / abLen;
            const uy = aby / abLen;
            const nx = -uy;
            const ny = ux;

            // 平行：射线与线段方向夹角
            const dotParallel = clamp(Math.abs(uxRay * ux + uyRay * uy), 0, 1);
            const parallelErr = Math.acos(dotParallel);
            if (parallelErr <= segAlignMaxAngle) {
                const proj = vx * ux + vy * uy;
                candidates.push({
                    x: round1(originPoint.x + proj * ux),
                    y: round1(originPoint.y + proj * uy),
                    angleErrRad: parallelErr + 0.002, // 若线段本身水平/竖直，优先显示水平/竖直
                    kind: "parallel-ray",
                    label: `∥ 平行于 ${seg.from}${seg.to}`,
                    lineGuide: { segAx: a.x, segAy: a.y, segBx: b.x, segBy: b.y },
                });
            }

            // 垂直：射线与线段法线方向夹角
            const dotPerp = clamp(Math.abs(uxRay * nx + uyRay * ny), 0, 1);
            const perpErr = Math.acos(dotPerp);
            if (perpErr <= segAlignMaxAngle) {
                const proj = vx * nx + vy * ny;
                const tOrigin = ((originPoint.x - a.x) * abx + (originPoint.y - a.y) * aby) / (abLen * abLen);
                candidates.push({
                    x: round1(originPoint.x + proj * nx),
                    y: round1(originPoint.y + proj * ny),
                    angleErrRad: perpErr + 0.002,
                    kind: "perp-ray",
                    label: `⊥ 垂直于 ${seg.from}${seg.to}`,
                    lineGuide: {
                        segAx: a.x,
                        segAy: a.y,
                        segBx: b.x,
                        segBy: b.y,
                        footX: round1(a.x + clamp(tOrigin, 0, 1) * abx),
                        footY: round1(a.y + clamp(tOrigin, 0, 1) * aby),
                    },
                });
            }
        }

        if (candidates.length > 0) {
            candidates.sort((c1, c2) => c1.angleErrRad - c2.angleErrRad);
            const best = candidates[0];
            // 仅当光标未贴近更精确的线段中点/线段交点时直接采用方向吸附；
            // 若刚好落在另一条线上，优先吸附到那条线上（见下方判断）
            const hasTightSegmentTarget = spec.segments.some((seg) => {
                const a = pointMap.get(seg.from);
                const b = pointMap.get(seg.to);
                if (!a || !b) return false;
                const abx = b.x - a.x;
                const aby = b.y - a.y;
                const abLen2 = abx * abx + aby * aby;
                if (abLen2 < 1) return false;
                const t = clamp(((best.x - a.x) * abx + (best.y - a.y) * aby) / abLen2, 0, 1);
                const qx = a.x + t * abx;
                const qy = a.y + t * aby;
                return Math.hypot(best.x - qx, best.y - qy) <= 4 && Math.hypot(originPoint.x - qx, originPoint.y - qy) >= 3;
            });

            if (!hasTightSegmentTarget) {
                return {
                    x: best.x,
                    y: best.y,
                    kind: best.kind,
                    label: best.label,
                    lineGuide: best.lineGuide,
                };
            }
        }
    }

    // 4. 线段中点吸附
    let bestMid: { x: number; y: number; dist: number; segLabel: string } | null = null;
    for (const seg of spec.segments) {
        const a = pointMap.get(seg.from);
        const b = pointMap.get(seg.to);
        if (!a || !b) continue;
        if (Math.hypot(b.x - a.x, b.y - a.y) < 10) continue;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        if (originPoint && Math.hypot(originPoint.x - mx, originPoint.y - my) < 3) continue;
        const d = Math.hypot(rawPos.x - mx, rawPos.y - my);
        if (d <= midThreshold && (!bestMid || d < bestMid.dist)) {
            bestMid = {
                x: round1(mx),
                y: round1(my),
                dist: d,
                segLabel: `${seg.from}${seg.to}`,
            };
        }
    }
    if (bestMid) {
        return {
            x: bestMid.x,
            y: bestMid.y,
            kind: "midpoint",
            label: `中点 (${bestMid.segLabel})`,
        };
    }

    // 5. 线段上任意点吸附（阈值收紧为 5px，避免误吸偏近水平/竖直自由线段）
    let bestSegPt: { x: number; y: number; dist: number; segLabel: string } | null = null;
    for (const seg of spec.segments) {
        const a = pointMap.get(seg.from);
        const b = pointMap.get(seg.to);
        if (!a || !b) continue;
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const abLen2 = abx * abx + aby * aby;
        if (abLen2 < 1) continue;
        const t = clamp(((rawPos.x - a.x) * abx + (rawPos.y - a.y) * aby) / abLen2, 0, 1);
        const qx = a.x + t * abx;
        const qy = a.y + t * aby;
        if (originPoint && Math.hypot(originPoint.x - qx, originPoint.y - qy) < 3) continue;
        const d = Math.hypot(rawPos.x - qx, rawPos.y - qy);
        if (d <= segThreshold && (!bestSegPt || d < bestSegPt.dist)) {
            bestSegPt = {
                x: round1(qx),
                y: round1(qy),
                dist: d,
                segLabel: `${seg.from}${seg.to}`,
            };
        }
    }
    if (bestSegPt) {
        return {
            x: bestSegPt.x,
            y: bestSegPt.y,
            kind: "segment",
            label: `线上 (${bestSegPt.segLabel})`,
        };
    }

    // 6. 圆周上吸附
    let bestCirclePt: { x: number; y: number; dist: number } | null = null;
    for (const c of spec.circles) {
        const center = resolveCircleCenter(c, pointMap);
        if (!center) continue;
        const r = resolveCircleRadius(c, center, pointMap);
        if (!r) continue;
        const distCenter = Math.hypot(rawPos.x - center.x, rawPos.y - center.y);
        if (distCenter < 1e-3) continue;
        const radialDiff = Math.abs(distCenter - r);
        if (radialDiff <= circleThreshold && (!bestCirclePt || radialDiff < bestCirclePt.dist)) {
            const qx = center.x + (r * (rawPos.x - center.x)) / distCenter;
            const qy = center.y + (r * (rawPos.y - center.y)) / distCenter;
            if (originPoint && Math.hypot(originPoint.x - qx, originPoint.y - qy) < 3) continue;
            bestCirclePt = {
                x: round1(qx),
                y: round1(qy),
                dist: radialDiff,
            };
        }
    }
    if (bestCirclePt) {
        return {
            x: bestCirclePt.x,
            y: bestCirclePt.y,
            kind: "circle",
            label: "圆周上",
        };
    }

    // 7. 坐标系整数刻度交点吸附（受 snapToAxesGrid 开关控制）
    if (spec.axes && snapToAxesGrid) {
        const step = Math.max(8, Math.min(80, spec.axes.step ?? 20));
        const xMin = Math.min(0, Math.round(spec.axes.xMin));
        const xMax = Math.max(1, Math.round(spec.axes.xMax));
        const yMin = Math.min(0, Math.round(spec.axes.yMin));
        const yMax = Math.max(1, Math.round(spec.axes.yMax));
        const kx = Math.round((rawPos.x - spec.axes.originX) / step);
        const ky = Math.round((spec.axes.originY - rawPos.y) / step);
        if (kx >= xMin && kx <= xMax && ky >= yMin && ky <= yMax) {
            const ax = round1(spec.axes.originX + kx * step);
            const ay = round1(spec.axes.originY - ky * step);
            const tickThreshold = Math.min(Math.max(axesGridThreshold, step * 0.35), step * 0.45);
            if (Math.hypot(rawPos.x - ax, rawPos.y - ay) <= tickThreshold) {
                if (!(originPoint && ax === originPoint.x && ay === originPoint.y && originDist >= minOriginDistance)) {
                    return {
                        x: ax,
                        y: ay,
                        kind: "axes-grid",
                        label: `坐标 (${kx}, ${ky})`,
                    };
                }
            }
        }
    }

    // 8. 背景网格交叉点吸附（若会把短线吸回起点则保持自由坐标）
    if (snapToGrid && gridStep > 0) {
        const gx = Math.round(rawPos.x / gridStep) * gridStep;
        const gy = Math.round(rawPos.y / gridStep) * gridStep;
        if (originPoint && gx === originPoint.x && gy === originPoint.y && originDist >= minOriginDistance) {
            return {
                x: round1(rawPos.x),
                y: round1(rawPos.y),
                kind: "free",
            };
        }
        return {
            x: gx,
            y: gy,
            kind: "grid",
        };
    }

    return {
        x: round1(rawPos.x),
        y: round1(rawPos.y),
        kind: "free",
    };
}
