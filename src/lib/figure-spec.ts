/**
 * 2D 平面图「图结构」(FigureSpec) 定义、解析、SVG 序列化与反向解析工具。
 * 前后端共用，不引入任何服务端或 DOM 专用 API（使用轻量正则/状态机处理 SVG 反解）。
 */

import { sanitizeFigureSvg } from './figure-svg';
import { buildSvgMathLabelPrimitives } from './svg-math-label';

export const DEFAULT_FIGURE_WIDTH = 320;
export const DEFAULT_FIGURE_HEIGHT = 240;

export interface FigurePoint {
    /** 点标识，如 "A", "B", "C", "O" */
    id: string;
    x: number;
    y: number;
    /** 展示的点名；默认同 id，设为空字符串 "" 时隐藏点名 */
    label?: string;
    /** 是否绘制黑色实心点圆点 */
    showDot?: boolean;
    /** 点圆点半径（像素，默认 2.8） */
    dotRadius?: number;
    /** 手动调整的点标签相对偏移 */
    labelDx?: number;
    labelDy?: number;
}

export interface FigureSegment {
    from: string;
    to: string;
    style?: 'solid' | 'dashed';
    strokeWidth?: number;
    arrow?: boolean;
}

export interface FigureCircle {
    /** 圆心点 id；无对应点时可用 cx/cy */
    center?: string;
    cx?: number;
    cy?: number;
    /** 半径；也可指定圆周上一点 through */
    r?: number;
    through?: string;
    style?: 'solid' | 'dashed';
    strokeWidth?: number;
    fill?: 'none' | 'light';
}

export interface FigureArc {
    center?: string;
    cx?: number;
    cy?: number;
    r?: number;
    through?: string;
    /** 角度制：0° 向右，90° 向下，180° 向左，270° 向上（顺时针扫过） */
    startAngle: number;
    endAngle: number;
    style?: 'solid' | 'dashed';
    strokeWidth?: number;
    /** 是否绘制为直角方形标记 ┐（边长为 r） */
    rightAngle?: boolean;
}

export interface FigureAxes {
    /** 原点在画布中的 X 坐标 */
    originX: number;
    /** 原点在画布中的 Y 坐标 */
    originY: number;
    /** 单位长度（像素/单位，默认 20） */
    step?: number;
    /** X 轴负半轴/最小刻度（如 -5 或 0） */
    xMin: number;
    /** X 轴正半轴/最大刻度（如 5） */
    xMax: number;
    /** Y 轴负半轴/最小刻度（如 -4 或 0） */
    yMin: number;
    /** Y 轴正半轴/最大刻度（如 4） */
    yMax: number;
    /** 是否显示刻度短线（默认 true） */
    showTicks?: boolean;
    /** 是否显示刻度数字（默认 true） */
    showTickLabels?: boolean;
    /** 是否显示单位网格线（默认 false） */
    showGrid?: boolean;
    /** X 轴名称（默认 'x'） */
    xLabel?: string;
    /** Y 轴名称（默认 'y'） */
    yLabel?: string;
    /** 原点名称（默认 'O'） */
    originLabel?: string;
}

export interface FigureCurvePoint {
    x: number;
    y: number;
}

export interface FigureCurve {
    /** 曲线点序列（至少 2 个点） */
    points: FigureCurvePoint[];
    /** smooth：平滑穿过所有点（Catmull-Rom）；quadratic：3 点二次贝塞尔（中间点为控制点） */
    mode?: 'smooth' | 'quadratic';
    style?: 'solid' | 'dashed';
    strokeWidth?: number;
    arrow?: boolean;
    /** 关联同一函数图像与其方程标注的分组标识 */
    groupId?: string;
    /** 若由解析式或拟合生成，保存函数表达式以便坐标系参数变化时自动重绘 */
    formula?: string;
}

export interface FigureLabel {
    text: string;
    x: number;
    y: number;
    fontSize?: number;
    anchor?: 'start' | 'middle' | 'end';
    /** 关联所属曲线的分组标识（删除对应曲线时同步清理） */
    groupId?: string;
}

export interface FigureSpec {
    width?: number;
    height?: number;
    axes?: FigureAxes | null;
    points: FigurePoint[];
    segments: FigureSegment[];
    circles: FigureCircle[];
    arcs: FigureArc[];
    curves?: FigureCurve[];
    labels: FigureLabel[];
}

export function createEmptyFigureSpec(
    width: number = DEFAULT_FIGURE_WIDTH,
    height: number = DEFAULT_FIGURE_HEIGHT
): FigureSpec {
    return {
        width,
        height,
        axes: null,
        points: [],
        segments: [],
        circles: [],
        arcs: [],
        curves: [],
        labels: [],
    };
}

/**
 * 创建居中或第一象限的默认平面直角坐标系配置
 */
export function createDefaultFigureAxes(
    width: number = DEFAULT_FIGURE_WIDTH,
    height: number = DEFAULT_FIGURE_HEIGHT,
    preset: 'full' | 'first-quadrant' = 'full'
): FigureAxes {
    const step = 20;
    if (preset === 'first-quadrant') {
        const originX = Math.max(36, Math.round((width * 0.16) / step) * step);
        const originY = Math.min(height - 32, Math.round((height * 0.82) / step) * step);
        const xMax = Math.max(3, Math.floor((width - originX - 24) / step));
        const yMax = Math.max(3, Math.floor((originY - 24) / step));
        return {
            originX,
            originY,
            step,
            xMin: 0,
            xMax,
            yMin: 0,
            yMax,
            showTicks: true,
            showTickLabels: true,
            showGrid: false,
            xLabel: 'x',
            yLabel: 'y',
            originLabel: 'O',
        };
    }

    const originX = Math.round(width / 2 / step) * step;
    const originY = Math.round(height / 2 / step) * step;
    const halfX = Math.max(2, Math.floor((Math.min(originX, width - originX) - 20) / step));
    const halfY = Math.max(2, Math.floor((Math.min(originY, height - originY) - 20) / step));
    return {
        originX,
        originY,
        step,
        xMin: -halfX,
        xMax: halfX,
        yMin: -halfY,
        yMax: halfY,
        showTicks: true,
        showTickLabels: true,
        showGrid: false,
        xLabel: 'x',
        yLabel: 'y',
        originLabel: 'O',
    };
}

export function roundCoord(value: number): number {
    return Math.round(value * 10) / 10;
}

/**
 * 计算线段 p1 -> p2 的像素长度与数学方向角（度：0° 向右，逆时针为正，范围 -180~180）
 */
export function computeSegmentLengthAndAngle(
    p1: { x: number; y: number },
    p2: { x: number; y: number }
): { length: number; angleDeg: number } {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const length = roundCoord(Math.hypot(dx, dy));
    // 屏幕坐标 y 向下，数学逆时针角度取 -dy
    const angleDeg = roundCoord((Math.atan2(-dy, dx) * 180) / Math.PI);
    return { length, angleDeg };
}

/**
 * 已知起点、长度与数学方向角（0° 向右，逆时针为正），计算终点坐标
 */
export function computePointAtLengthAndAngle(
    origin: { x: number; y: number },
    length: number,
    angleDeg: number
): { x: number; y: number } {
    const rad = (angleDeg * Math.PI) / 180;
    return {
        x: roundCoord(origin.x + length * Math.cos(rad)),
        y: roundCoord(origin.y - length * Math.sin(rad)),
    };
}

export interface AngleAnnotationResult {
    ok: true;
    isRightAngle: boolean;
    angleDeg: number;
    arc: FigureArc;
    label: FigureLabel | null;
}

export interface AngleAnnotationFailure {
    ok: false;
    reason: 'missing-point' | 'parallel' | 'collinear' | 'degenerate' | 'out-of-bounds';
}

/**
 * 根据两条线段及其点击位置，自动计算交点/公共顶点、夹角或直角（±1.5° 内自动识别为直角），
 * 返回可直接写入 FigureSpec 的角弧/直角方形标记与度数文本标注。
 */
export function computeAngleAnnotationFromSegments(
    segA: FigureSegment,
    segB: FigureSegment,
    pointMap: Map<string, FigurePoint>,
    options?: {
        clickA?: { x: number; y: number };
        clickB?: { x: number; y: number };
        width?: number;
        height?: number;
        existingPoints?: FigurePoint[];
        unbounded?: boolean;
    }
): AngleAnnotationResult | AngleAnnotationFailure {
    const pA1 = pointMap.get(segA.from);
    const pA2 = pointMap.get(segA.to);
    const pB1 = pointMap.get(segB.from);
    const pB2 = pointMap.get(segB.to);
    if (!pA1 || !pA2 || !pB1 || !pB2) {
        return { ok: false, reason: 'missing-point' };
    }

    const width = options?.width ?? DEFAULT_FIGURE_WIDTH;
    const height = options?.height ?? DEFAULT_FIGURE_HEIGHT;

    let cx = 0;
    let cy = 0;
    let centerId: string | undefined;
    let rayA: { dx: number; dy: number } | null = null;
    let rayB: { dx: number; dy: number } | null = null;

    // 1. 优先检查是否共享端点（如 AB 与 BC 共享顶点 B）
    const sharedFromFrom = segA.from === segB.from && segA.to !== segB.to;
    const sharedFromTo = segA.from === segB.to && segA.to !== segB.from;
    const sharedToFrom = segA.to === segB.from && segA.from !== segB.to;
    const sharedToTo = segA.to === segB.to && segA.from !== segB.from;

    if (sharedFromFrom || sharedFromTo || sharedToFrom || sharedToTo) {
        const vertex = sharedFromFrom || sharedFromTo ? pA1 : pA2;
        const otherA = sharedFromFrom || sharedFromTo ? pA2 : pA1;
        const otherB = sharedFromFrom || sharedToFrom ? pB2 : pB1;
        cx = vertex.x;
        cy = vertex.y;
        centerId = vertex.id;
        rayA = { dx: otherA.x - cx, dy: otherA.y - cy };
        rayB = { dx: otherB.x - cx, dy: otherB.y - cy };
    } else {
        // 2. 非共享端点：求两直线交点，并根据点击位置选择射线方向（支持 T 形垂线与 X 形交叉线）
        const adx = pA2.x - pA1.x;
        const ady = pA2.y - pA1.y;
        const bdx = pB2.x - pB1.x;
        const bdy = pB2.y - pB1.y;
        const denom = adx * bdy - ady * bdx;
        if (Math.abs(denom) < 1e-6) {
            return { ok: false, reason: 'parallel' };
        }

        const dx = pB1.x - pA1.x;
        const dy = pB1.y - pA1.y;
        const t = (dx * bdy - dy * bdx) / denom;
        const u = (dx * ady - dy * adx) / denom;
        cx = roundCoord(pA1.x + t * adx);
        cy = roundCoord(pA1.y + t * ady);

        if (options?.unbounded) {
            if (Math.abs(cx) > 10000 || Math.abs(cy) > 10000) {
                return { ok: false, reason: 'out-of-bounds' };
            }
        } else if (cx < -60 || cx > width + 60 || cy < -60 || cy > height + 60) {
            return { ok: false, reason: 'out-of-bounds' };
        }

        const existingPts = options?.existingPoints ?? Array.from(pointMap.values());
        for (const pt of existingPts) {
            if (Math.hypot(pt.x - cx, pt.y - cy) <= 2.5) {
                cx = pt.x;
                cy = pt.y;
                centerId = pt.id;
                break;
            }
        }

        const pickRay = (
            p1: FigurePoint,
            p2: FigurePoint,
            param: number,
            click?: { x: number; y: number }
        ): { dx: number; dy: number } => {
            if (param <= 0.03) return { dx: p2.x - cx, dy: p2.y - cy };
            if (param >= 0.97) return { dx: p1.x - cx, dy: p1.y - cy };
            if (click) {
                const sdx = p2.x - p1.x;
                const sdy = p2.y - p1.y;
                const len2 = sdx * sdx + sdy * sdy;
                if (len2 > 1e-6) {
                    const tClick = ((click.x - p1.x) * sdx + (click.y - p1.y) * sdy) / len2;
                    if (tClick < param) {
                        return { dx: p1.x - cx, dy: p1.y - cy };
                    }
                }
            }
            return { dx: p2.x - cx, dy: p2.y - cy };
        };

        rayA = pickRay(pA1, pA2, t, options?.clickA);
        rayB = pickRay(pB1, pB2, u, options?.clickB);
    }

    const lenA = Math.hypot(rayA.dx, rayA.dy);
    const lenB = Math.hypot(rayB.dx, rayB.dy);
    if (lenA < 1e-3 || lenB < 1e-3) {
        return { ok: false, reason: 'degenerate' };
    }

    const normSvgDeg = (dx: number, dy: number) => ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const degA = normSvgDeg(rayA.dx, rayA.dy);
    const degB = normSvgDeg(rayB.dx, rayB.dy);
    const cwDiff = ((degB - degA) % 360 + 360) % 360;

    if (cwDiff < 1 || cwDiff > 359 || Math.abs(cwDiff - 180) < 1) {
        return { ok: false, reason: 'collinear' };
    }

    const startAngle = roundCoord(cwDiff <= 180 ? degA : degB);
    const endAngle = roundCoord(cwDiff <= 180 ? degB : degA);
    const angleDeg = cwDiff <= 180 ? cwDiff : 360 - cwDiff;
    const isRightAngle = Math.abs(angleDeg - 90) <= 1.5;

    const buildAngleLabel = (text: string, labelDist: number): FigureLabel => {
        const bisectorRad = (((startAngle + angleDeg / 2) % 360) * Math.PI) / 180;
        const lx = roundCoord(Math.max(12, Math.min(width - 12, cx + labelDist * Math.cos(bisectorRad))));
        const ly = roundCoord(Math.max(14, Math.min(height - 6, cy + labelDist * Math.sin(bisectorRad) + 4)));
        return {
            text,
            x: lx,
            y: ly,
            fontSize: 13,
        };
    };

    if (isRightAngle) {
        const size = roundCoord(Math.min(14, Math.max(8, Math.min(lenA, lenB) * 0.35)));
        return {
            ok: true,
            isRightAngle: true,
            angleDeg: 90,
            arc: {
                ...(centerId ? { center: centerId } : { cx, cy }),
                r: size,
                startAngle,
                endAngle,
                style: 'solid',
                rightAngle: true,
            },
            label: buildAngleLabel('90°', size * Math.SQRT2 + 12),
        };
    }

    const r = roundCoord(Math.min(26, Math.max(12, Math.min(lenA, lenB) * 0.28)));
    const roundedInt = Math.round(angleDeg);
    const displayDeg = Math.abs(angleDeg - roundedInt) <= 0.2 ? roundedInt : roundCoord(angleDeg);

    return {
        ok: true,
        isRightAngle: false,
        angleDeg: roundCoord(angleDeg),
        arc: {
            ...(centerId ? { center: centerId } : { cx, cy }),
            r,
            startAngle,
            endAngle,
            style: 'solid',
            rightAngle: false,
        },
        label: buildAngleLabel(`${displayDeg}°`, r + 13),
    };
}

/**
 * 围绕顶点 V，将点 P2 旋转至与基准射线 V->P1 成指定夹角 targetAngleDeg（默认保持 VP2 长度）。
 * 同时返回适合在 SVG 中绘制角弧的 startAngle / endAngle（SVG 顺时针度数）以及角平分线文本标注位置。
 */
export function rotatePointToTargetAngle(
    vertex: { x: number; y: number },
    basePoint: { x: number; y: number },
    targetPoint: { x: number; y: number },
    targetAngleDeg: number,
    options?: { direction?: 'ccw' | 'cw'; overrideLength?: number; arcRadius?: number }
): {
    point: { x: number; y: number };
    arcStartAngle: number;
    arcEndAngle: number;
    labelPosition: { x: number; y: number };
} | null {
    const baseDx = basePoint.x - vertex.x;
    const baseDy = basePoint.y - vertex.y;
    if (Math.hypot(baseDx, baseDy) < 1e-3) return null;

    const currentLen = Math.hypot(targetPoint.x - vertex.x, targetPoint.y - vertex.y);
    const len = options?.overrideLength && options.overrideLength > 0 ? options.overrideLength : currentLen;
    if (len < 1e-3) return null;

    // SVG 坐标系顺时针角（弧度）
    const baseSvgRad = Math.atan2(baseDy, baseDx);
    const targetRad = (targetAngleDeg * Math.PI) / 180;
    const direction = options?.direction ?? 'ccw';
    const newSvgRad = direction === 'ccw' ? baseSvgRad - targetRad : baseSvgRad + targetRad;

    const nextPoint = {
        x: roundCoord(vertex.x + len * Math.cos(newSvgRad)),
        y: roundCoord(vertex.y + len * Math.sin(newSvgRad)),
    };

    const normDeg = (rad: number) => roundCoord(((rad * 180) / Math.PI + 360) % 360);
    const baseDeg = normDeg(baseSvgRad);
    const newDeg = normDeg(newSvgRad);

    // SVG 圆弧始终顺时针扫过，取较短扇形（若 targetAngleDeg <= 180）
    const arcStartAngle = direction === 'ccw' ? newDeg : baseDeg;
    const arcEndAngle = direction === 'ccw' ? baseDeg : newDeg;

    const arcRadius = options?.arcRadius ?? Math.min(28, Math.max(14, len * 0.28));
    const bisectorRad = direction === 'ccw' ? baseSvgRad - targetRad / 2 : baseSvgRad + targetRad / 2;
    const labelDist = arcRadius + 14;
    const labelPosition = {
        x: roundCoord(vertex.x + labelDist * Math.cos(bisectorRad)),
        y: roundCoord(vertex.y + labelDist * Math.sin(bisectorRad) + 4),
    };

    return { point: nextPoint, arcStartAngle, arcEndAngle, labelPosition };
}

function toFiniteNumber(value: unknown): number | undefined {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value.trim());
        if (Number.isFinite(parsed)) return parsed;
    }
    return undefined;
}

function clampSize(value: unknown, fallback: number): number {
    const num = toFiniteNumber(value);
    if (num === undefined || num < 60 || num > 4000) return fallback;
    return roundCoord(num);
}

function escapeXml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function unescapeXml(text: string): string {
    return text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

/**
 * 为新建点生成不重复的点名（A, B, C, ... Z, P1, P2 ...）
 */
export function getNextPointId(points: FigurePoint[]): string {
    const used = new Set(points.map((p) => p.id.trim()));
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const ch of alphabet) {
        if (!used.has(ch)) return ch;
    }
    let idx = 1;
    while (used.has(`P${idx}`)) idx++;
    return `P${idx}`;
}

/**
 * 计算点标签的外侧避让偏移量：尽量放置在邻接线段平均方向的反方向。
 */
export function computeAutoPointLabelOffset(
    point: FigurePoint,
    pointMap: Map<string, FigurePoint>,
    segments: FigureSegment[]
): { dx: number; dy: number } {
    if (typeof point.labelDx === 'number' && typeof point.labelDy === 'number') {
        return { dx: point.labelDx, dy: point.labelDy };
    }

    const dirs: Array<{ vx: number; vy: number }> = [];
    for (const seg of segments) {
        let otherId: string | null = null;
        if (seg.from === point.id) otherId = seg.to;
        else if (seg.to === point.id) otherId = seg.from;
        if (!otherId) continue;

        const other = pointMap.get(otherId);
        if (!other) continue;
        const dx = other.x - point.x;
        const dy = other.y - point.y;
        const len = Math.hypot(dx, dy);
        if (len > 1e-3) {
            dirs.push({ vx: dx / len, vy: dy / len });
        }
    }

    if (dirs.length === 0) {
        return { dx: 0, dy: -11 };
    }

    let sumX = 0;
    let sumY = 0;
    for (const d of dirs) {
        sumX += d.vx;
        sumY += d.vy;
    }

    const sumLen = Math.hypot(sumX, sumY);
    if (sumLen > 0.15) {
        return {
            dx: roundCoord((-sumX / sumLen) * 14),
            dy: roundCoord((-sumY / sumLen) * 14 + 4),
        };
    }

    // 共线点（如线段中点）：取第一条边的法线方向，优先偏向上方
    const first = dirs[0];
    let nx = -first.vy;
    let ny = first.vx;
    if (ny > 0) {
        nx = -nx;
        ny = -ny;
    }
    return {
        dx: roundCoord(nx * 14),
        dy: roundCoord(ny * 14 + 4),
    };
}

function normalizeStyle(rawStyle: unknown, dashedFlag?: unknown): 'solid' | 'dashed' {
    if (dashedFlag === true) return 'dashed';
    if (typeof rawStyle === 'string') {
        const lower = rawStyle.trim().toLowerCase();
        if (lower === 'dashed' || lower === 'dash' || lower === 'dotted' || lower === '虚线') {
            return 'dashed';
        }
    }
    return 'solid';
}

function normalizeAxes(raw: unknown): FigureAxes | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const originX = toFiniteNumber(obj.originX ?? obj.ox ?? obj.x);
    const originY = toFiniteNumber(obj.originY ?? obj.oy ?? obj.y);
    if (originX === undefined || originY === undefined) return null;

    const rawStep = toFiniteNumber(obj.step);
    const step = rawStep !== undefined ? Math.max(8, Math.min(80, roundCoord(rawStep))) : 20;
    const rawXMin = toFiniteNumber(obj.xMin);
    const rawXMax = toFiniteNumber(obj.xMax);
    const rawYMin = toFiniteNumber(obj.yMin);
    const rawYMax = toFiniteNumber(obj.yMax);

    const xMin = rawXMin !== undefined ? Math.min(0, Math.round(rawXMin)) : -5;
    const xMax = rawXMax !== undefined ? Math.max(1, Math.round(rawXMax)) : 5;
    const yMin = rawYMin !== undefined ? Math.min(0, Math.round(rawYMin)) : -4;
    const yMax = rawYMax !== undefined ? Math.max(1, Math.round(rawYMax)) : 4;

    return {
        originX: roundCoord(originX),
        originY: roundCoord(originY),
        step,
        xMin,
        xMax,
        yMin,
        yMax,
        showTicks: obj.showTicks !== false,
        showTickLabels: obj.showTickLabels !== false,
        showGrid: obj.showGrid === true,
        xLabel: typeof obj.xLabel === 'string' ? obj.xLabel : 'x',
        yLabel: typeof obj.yLabel === 'string' ? obj.yLabel : 'y',
        originLabel: typeof obj.originLabel === 'string' ? obj.originLabel : 'O',
    };
}

/**
 * 容错解析外部 AI 输出的结构化图描述对象
 */
export function parseFigureSpec(raw: unknown): FigureSpec | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;

    const width = clampSize(obj.width ?? obj.w, DEFAULT_FIGURE_WIDTH);
    const height = clampSize(obj.height ?? obj.h, DEFAULT_FIGURE_HEIGHT);
    const axes = normalizeAxes(obj.axes ?? obj.coordinateSystem);

    const points: FigurePoint[] = [];
    const seenPointIds = new Set<string>();
    if (Array.isArray(obj.points)) {
        for (const item of obj.points) {
            if (!item || typeof item !== 'object') continue;
            const p = item as Record<string, unknown>;
            const rawId = p.id ?? p.name ?? p.label;
            const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
            const x = toFiniteNumber(p.x);
            const y = toFiniteNumber(p.y);
            if (!id || x === undefined || y === undefined || seenPointIds.has(id)) continue;
            seenPointIds.add(id);

            const point: FigurePoint = {
                id,
                x: roundCoord(x),
                y: roundCoord(y),
            };
            if (typeof p.label === 'string' && p.label !== id) {
                point.label = p.label;
            }
            if (typeof p.showDot === 'boolean') {
                point.showDot = p.showDot;
            } else if (typeof p.dot === 'boolean') {
                point.showDot = p.dot;
            }
            const dotRadius = toFiniteNumber(p.dotRadius ?? p.radius ?? p.r);
            if (dotRadius !== undefined && dotRadius >= 0.5 && dotRadius <= 10) {
                point.dotRadius = roundCoord(dotRadius);
            }
            const labelDx = toFiniteNumber(p.labelDx);
            const labelDy = toFiniteNumber(p.labelDy);
            if (labelDx !== undefined && labelDy !== undefined) {
                point.labelDx = roundCoord(labelDx);
                point.labelDy = roundCoord(labelDy);
            }
            points.push(point);
        }
    }

    const segments: FigureSegment[] = [];
    const rawSegments = obj.segments ?? obj.lines ?? obj.edges;
    if (Array.isArray(rawSegments)) {
        for (const item of rawSegments) {
            if (Array.isArray(item) && item.length >= 2) {
                const from = String(item[0] ?? '').trim();
                const to = String(item[1] ?? '').trim();
                if (from && to && from !== to) {
                    segments.push({ from, to, style: normalizeStyle(item[2]) });
                }
                continue;
            }
            if (!item || typeof item !== 'object') continue;
            const s = item as Record<string, unknown>;
            const from = String(s.from ?? s.p1 ?? s.a ?? s.start ?? '').trim();
            const to = String(s.to ?? s.p2 ?? s.b ?? s.end ?? '').trim();
            if (!from || !to || from === to) continue;
            const style = normalizeStyle(s.style ?? s.type ?? s.lineStyle, s.dashed);
            const strokeWidth = toFiniteNumber(s.strokeWidth);
            const seg: FigureSegment = { from, to, style };
            if (strokeWidth !== undefined && strokeWidth > 0 && strokeWidth <= 10) {
                seg.strokeWidth = roundCoord(strokeWidth);
            }
            if (s.arrow === true) seg.arrow = true;
            segments.push(seg);
        }
    }

    const circles: FigureCircle[] = [];
    if (Array.isArray(obj.circles)) {
        for (const item of obj.circles) {
            if (!item || typeof item !== 'object') continue;
            const c = item as Record<string, unknown>;
            const center = typeof c.center === 'string' && c.center.trim() ? c.center.trim() : undefined;
            const cx = toFiniteNumber(c.cx ?? c.x);
            const cy = toFiniteNumber(c.cy ?? c.y);
            const r = toFiniteNumber(c.r ?? c.radius);
            const through = typeof c.through === 'string' && c.through.trim() ? c.through.trim() : undefined;
            if (!center && (cx === undefined || cy === undefined)) continue;
            if ((r === undefined || r <= 0) && !through) continue;

            const circle: FigureCircle = {
                style: normalizeStyle(c.style ?? c.type, c.dashed),
            };
            const strokeWidth = toFiniteNumber(c.strokeWidth);
            if (strokeWidth !== undefined && strokeWidth > 0 && strokeWidth <= 10) {
                circle.strokeWidth = roundCoord(strokeWidth);
            }
            if (center) circle.center = center;
            if (cx !== undefined && cy !== undefined) {
                circle.cx = roundCoord(cx);
                circle.cy = roundCoord(cy);
            }
            if (r !== undefined && r > 0) circle.r = roundCoord(r);
            if (through) circle.through = through;
            if (c.fill === 'light') circle.fill = 'light';
            circles.push(circle);
        }
    }

    const arcs: FigureArc[] = [];
    if (Array.isArray(obj.arcs)) {
        for (const item of obj.arcs) {
            if (!item || typeof item !== 'object') continue;
            const a = item as Record<string, unknown>;
            const center = typeof a.center === 'string' && a.center.trim() ? a.center.trim() : undefined;
            const cx = toFiniteNumber(a.cx ?? a.x);
            const cy = toFiniteNumber(a.cy ?? a.y);
            const r = toFiniteNumber(a.r ?? a.radius);
            const through = typeof a.through === 'string' && a.through.trim() ? a.through.trim() : undefined;
            const startAngle = toFiniteNumber(a.startAngle ?? a.start);
            const endAngle = toFiniteNumber(a.endAngle ?? a.end);
            if (!center && (cx === undefined || cy === undefined)) continue;
            if ((r === undefined || r <= 0) && !through) continue;
            if (startAngle === undefined || endAngle === undefined) continue;

            const arc: FigureArc = {
                startAngle: roundCoord(startAngle),
                endAngle: roundCoord(endAngle),
                style: normalizeStyle(a.style ?? a.type, a.dashed),
            };
            const strokeWidth = toFiniteNumber(a.strokeWidth);
            if (strokeWidth !== undefined && strokeWidth > 0 && strokeWidth <= 10) {
                arc.strokeWidth = roundCoord(strokeWidth);
            }
            if (a.rightAngle === true) arc.rightAngle = true;
            if (center) arc.center = center;
            if (cx !== undefined && cy !== undefined) {
                arc.cx = roundCoord(cx);
                arc.cy = roundCoord(cy);
            }
            if (r !== undefined && r > 0) arc.r = roundCoord(r);
            if (through) arc.through = through;
            arcs.push(arc);
        }
    }

    const curves: FigureCurve[] = [];
    if (Array.isArray(obj.curves)) {
        for (const item of obj.curves) {
            if (!item || typeof item !== 'object') continue;
            const cv = item as Record<string, unknown>;
            const rawPts = cv.points;
            if (!Array.isArray(rawPts)) continue;
            const pts: FigureCurvePoint[] = [];
            for (const ptItem of rawPts) {
                if (Array.isArray(ptItem) && ptItem.length >= 2) {
                    const px = toFiniteNumber(ptItem[0]);
                    const py = toFiniteNumber(ptItem[1]);
                    if (px !== undefined && py !== undefined) {
                        pts.push({ x: roundCoord(px), y: roundCoord(py) });
                    }
                    continue;
                }
                if (!ptItem || typeof ptItem !== 'object') continue;
                const ptObj = ptItem as Record<string, unknown>;
                const px = toFiniteNumber(ptObj.x);
                const py = toFiniteNumber(ptObj.y);
                if (px !== undefined && py !== undefined) {
                    pts.push({ x: roundCoord(px), y: roundCoord(py) });
                }
            }
            if (pts.length < 2) continue;
            const mode = cv.mode === 'quadratic' ? 'quadratic' : 'smooth';
            const style = normalizeStyle(cv.style ?? cv.type, cv.dashed);
            const strokeWidth = toFiniteNumber(cv.strokeWidth);
            const curve: FigureCurve = { points: pts, mode, style };
            if (strokeWidth !== undefined && strokeWidth > 0 && strokeWidth <= 10) {
                curve.strokeWidth = roundCoord(strokeWidth);
            }
            if (cv.arrow === true) curve.arrow = true;
            if (typeof cv.groupId === 'string' && cv.groupId.trim()) {
                curve.groupId = cv.groupId.trim();
            }
            if (typeof cv.formula === 'string' && cv.formula.trim()) {
                curve.formula = cv.formula.trim();
            }
            curves.push(curve);
        }
    }

    const labels: FigureLabel[] = [];
    const rawLabels = obj.labels ?? obj.texts;
    if (Array.isArray(rawLabels)) {
        for (const item of rawLabels) {
            if (!item || typeof item !== 'object') continue;
            const l = item as Record<string, unknown>;
            const rawText = l.text ?? l.content ?? l.label;
            const text = typeof rawText === 'string' || typeof rawText === 'number' ? String(rawText).trim() : '';
            const x = toFiniteNumber(l.x);
            const y = toFiniteNumber(l.y);
            if (!text || x === undefined || y === undefined) continue;
            const fontSize = toFiniteNumber(l.fontSize ?? l.size);
            const anchor = l.anchor === 'start' || l.anchor === 'end' || l.anchor === 'middle' ? l.anchor : undefined;
            const label: FigureLabel = {
                text,
                x: roundCoord(x),
                y: roundCoord(y),
            };
            if (fontSize !== undefined && fontSize >= 8 && fontSize <= 48) {
                label.fontSize = roundCoord(fontSize);
            }
            if (anchor) label.anchor = anchor;
            if (typeof l.groupId === 'string' && l.groupId.trim()) {
                label.groupId = l.groupId.trim();
            }
            labels.push(label);
        }
    }

    if (
        !axes &&
        points.length === 0 &&
        segments.length === 0 &&
        circles.length === 0 &&
        arcs.length === 0 &&
        curves.length === 0 &&
        labels.length === 0
    ) {
        return null;
    }

    return { width, height, ...(axes ? { axes } : {}), points, segments, circles, arcs, curves, labels };
}

export function resolveCircleCenter(
    item: { center?: string; cx?: number; cy?: number },
    pointMap: Map<string, FigurePoint>
): { x: number; y: number } | null {
    if (item.center) {
        const pt = pointMap.get(item.center);
        if (pt) return { x: pt.x, y: pt.y };
    }
    if (typeof item.cx === 'number' && Number.isFinite(item.cx) && typeof item.cy === 'number' && Number.isFinite(item.cy)) {
        return { x: item.cx, y: item.cy };
    }
    return null;
}

export function resolveCircleRadius(
    item: { r?: number; through?: string },
    center: { x: number; y: number },
    pointMap: Map<string, FigurePoint>
): number | null {
    if (typeof item.r === 'number' && Number.isFinite(item.r) && item.r > 0) {
        return item.r;
    }
    if (item.through) {
        const pt = pointMap.get(item.through);
        if (pt) {
            const dist = Math.hypot(pt.x - center.x, pt.y - center.y);
            if (dist > 0) return roundCoord(dist);
        }
    }
    return null;
}

export function buildArcPathD(
    cx: number,
    cy: number,
    r: number,
    startAngleDeg: number,
    endAngleDeg: number
): string | null {
    const delta = ((endAngleDeg - startAngleDeg) % 360 + 360) % 360;
    if (delta === 0) return null;
    const startRad = (startAngleDeg * Math.PI) / 180;
    const endRad = (endAngleDeg * Math.PI) / 180;
    const x1 = roundCoord(cx + r * Math.cos(startRad));
    const y1 = roundCoord(cy + r * Math.sin(startRad));
    const x2 = roundCoord(cx + r * Math.cos(endRad));
    const y2 = roundCoord(cy + r * Math.sin(endRad));
    const largeArc = delta > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${roundCoord(r)} ${roundCoord(r)} 0 ${largeArc} 1 ${x2} ${y2}`;
}

/**
 * 绘制直角方形标记 ┐（边长为 r，从 startAngle 到 endAngle 两边形成拐角）
 */
export function buildRightAnglePathD(
    cx: number,
    cy: number,
    r: number,
    startAngleDeg: number,
    endAngleDeg: number
): string | null {
    const delta = ((endAngleDeg - startAngleDeg) % 360 + 360) % 360;
    if (delta === 0) return null;
    const startRad = (startAngleDeg * Math.PI) / 180;
    const endRad = (endAngleDeg * Math.PI) / 180;
    const ux1 = Math.cos(startRad);
    const uy1 = Math.sin(startRad);
    const ux2 = Math.cos(endRad);
    const uy2 = Math.sin(endRad);
    const x1 = roundCoord(cx + r * ux1);
    const y1 = roundCoord(cy + r * uy1);
    const cornerX = roundCoord(cx + r * (ux1 + ux2));
    const cornerY = roundCoord(cy + r * (uy1 + uy2));
    const x2 = roundCoord(cx + r * ux2);
    const y2 = roundCoord(cy + r * uy2);
    return `M ${x1} ${y1} L ${cornerX} ${cornerY} L ${x2} ${y2}`;
}

export interface ComputedAxesPrimitives {
    xAxis: { x1: number; y1: number; x2: number; y2: number };
    yAxis: { x1: number; y1: number; x2: number; y2: number };
    gridLines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
    ticks: Array<{ x1: number; y1: number; x2: number; y2: number }>;
    tickLabels: Array<{ text: string; x: number; y: number; anchor: 'middle' | 'end' }>;
    axisLabels: Array<{ text: string; x: number; y: number; italic?: boolean }>;
}

/**
 * 计算直角坐标系的线段、刻度与标注位置（供画布预览与 SVG 序列化共享，保证所见即所得）
 */
export function computeAxesPrimitives(
    axes: FigureAxes,
    width: number = DEFAULT_FIGURE_WIDTH,
    height: number = DEFAULT_FIGURE_HEIGHT,
    options?: { unbounded?: boolean }
): ComputedAxesPrimitives {
    const step = Math.max(8, Math.min(80, axes.step ?? 20));
    const ox = axes.originX;
    const oy = axes.originY;
    const xMin = Math.min(0, Math.round(axes.xMin));
    const xMax = Math.max(1, Math.round(axes.xMax));
    const yMin = Math.min(0, Math.round(axes.yMin));
    const yMax = Math.max(1, Math.round(axes.yMax));
    const unbounded = options?.unbounded === true;

    const rawXLeft = ox + xMin * step - (xMin < 0 ? 12 : 8);
    const rawXRight = ox + xMax * step + 14;
    const rawYBottom = oy - yMin * step + (yMin < 0 ? 12 : 8);
    const rawYTop = oy - yMax * step - 14;

    const xLeft = roundCoord(unbounded ? rawXLeft : Math.max(8, rawXLeft));
    const xRight = roundCoord(unbounded ? rawXRight : Math.min(width - 8, rawXRight));
    const yBottom = roundCoord(unbounded ? rawYBottom : Math.min(height - 8, rawYBottom));
    const yTop = roundCoord(unbounded ? rawYTop : Math.max(8, rawYTop));

    const gridLines: ComputedAxesPrimitives['gridLines'] = [];
    if (axes.showGrid) {
        const rawGx1 = ox + xMin * step;
        const rawGx2 = ox + xMax * step;
        const rawGyTop = oy - yMax * step;
        const rawGyBot = oy - yMin * step;
        const gx1 = roundCoord(unbounded ? rawGx1 : Math.max(8, rawGx1));
        const gx2 = roundCoord(unbounded ? rawGx2 : Math.min(width - 14, rawGx2));
        const gyTop = roundCoord(unbounded ? rawGyTop : Math.max(14, rawGyTop));
        const gyBot = roundCoord(unbounded ? rawGyBot : Math.min(height - 8, rawGyBot));
        for (let kx = xMin; kx <= xMax; kx++) {
            if (kx === 0) continue;
            const px = roundCoord(ox + kx * step);
            if (unbounded || (px >= 8 && px <= width - 8)) {
                gridLines.push({ x1: px, y1: gyTop, x2: px, y2: gyBot });
            }
        }
        for (let ky = yMin; ky <= yMax; ky++) {
            if (ky === 0) continue;
            const py = roundCoord(oy - ky * step);
            if (unbounded || (py >= 8 && py <= height - 8)) {
                gridLines.push({ x1: gx1, y1: py, x2: gx2, y2: py });
            }
        }
    }

    const ticks: ComputedAxesPrimitives['ticks'] = [];
    const tickLabels: ComputedAxesPrimitives['tickLabels'] = [];
    const showTicks = axes.showTicks !== false;
    const showTickLabels = axes.showTickLabels !== false;

    for (let kx = xMin; kx <= xMax; kx++) {
        if (kx === 0) continue;
        const px = roundCoord(ox + kx * step);
        if (px <= xLeft + 4 || px >= xRight - 10) continue;
        if (showTicks) {
            // x 轴刻度线从坐标轴向上延伸（不穿过 x 轴）
            ticks.push({ x1: px, y1: roundCoord(oy - 4), x2: px, y2: roundCoord(oy) });
        }
        if (showTickLabels) {
            tickLabels.push({
                text: String(kx),
                x: px,
                y: roundCoord(unbounded ? oy + 14 : Math.min(height - 4, oy + 14)),
                anchor: 'middle',
            });
        }
    }

    for (let ky = yMin; ky <= yMax; ky++) {
        if (ky === 0) continue;
        const py = roundCoord(oy - ky * step);
        if (py <= yTop + 10 || py >= yBottom - 4) continue;
        if (showTicks) {
            // y 轴刻度线从坐标轴向右延伸（不穿过 y 轴）
            ticks.push({ x1: roundCoord(ox), y1: py, x2: roundCoord(ox + 4), y2: py });
        }
        if (showTickLabels) {
            tickLabels.push({
                text: String(ky),
                x: roundCoord(unbounded ? ox - 6 : Math.max(14, ox - 6)),
                y: roundCoord(py + 3.5),
                anchor: 'end',
            });
        }
    }

    const axisLabels: ComputedAxesPrimitives['axisLabels'] = [];
    const xLabelText = (axes.xLabel ?? 'x').trim();
    const yLabelText = (axes.yLabel ?? 'y').trim();
    const originLabelText = (axes.originLabel ?? 'O').trim();
    if (xLabelText) {
        axisLabels.push({
            text: xLabelText,
            x: roundCoord(unbounded ? xRight + 2 : Math.min(width - 8, xRight + 2)),
            y: roundCoord(oy - 7),
            italic: true,
        });
    }
    if (yLabelText) {
        axisLabels.push({
            text: yLabelText,
            x: roundCoord(ox + 9),
            y: roundCoord(unbounded ? yTop + 5 : Math.max(12, yTop + 5)),
            italic: true,
        });
    }
    if (originLabelText) {
        axisLabels.push({
            text: originLabelText,
            x: roundCoord(unbounded ? ox - 10 : Math.max(10, ox - 10)),
            y: roundCoord(unbounded ? oy + 14 : Math.min(height - 4, oy + 14)),
            italic: true,
        });
    }

    return {
        xAxis: { x1: xLeft, y1: roundCoord(oy), x2: xRight, y2: roundCoord(oy) },
        yAxis: { x1: roundCoord(ox), y1: yBottom, x2: roundCoord(ox), y2: yTop },
        gridLines,
        ticks,
        tickLabels,
        axisLabels,
    };
}

export function buildCurvePathD(curve: FigureCurve): string | null {
    const pts = curve.points;
    if (!pts || pts.length < 2) return null;

    if (curve.mode === 'quadratic' && pts.length === 3) {
        return `M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)} Q ${roundCoord(pts[1].x)} ${roundCoord(pts[1].y)} ${roundCoord(pts[2].x)} ${roundCoord(pts[2].y)}`;
    }

    if (pts.length === 2) {
        return `M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)} L ${roundCoord(pts[1].x)} ${roundCoord(pts[1].y)}`;
    }

    // Catmull-Rom 样条转三次贝塞尔，平滑穿过所有点
    const parts: string[] = [`M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)}`];
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];
        const cp1x = roundCoord(p1.x + (p2.x - p0.x) / 6);
        const cp1y = roundCoord(p1.y + (p2.y - p0.y) / 6);
        const cp2x = roundCoord(p2.x - (p3.x - p1.x) / 6);
        const cp2y = roundCoord(p2.y - (p3.y - p1.y) / 6);
        parts.push(`C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${roundCoord(p2.x)} ${roundCoord(p2.y)}`);
    }
    return parts.join(' ');
}

export interface NormalizeFigureBoundsOptions {
    /** 包围盒四周留白（默认 24） */
    padding?: number;
    /** 为 true 时紧贴图形内容重算宽高并平移；为 false 时仅在有元素超出 [0, width]×[0, height] 时扩展/平移 */
    tight?: boolean;
    /** 是否将过大或过小的图形等比缩放到与题干协调的标准配图尺度（默认 true） */
    rescale?: boolean;
}

const STANDARD_MAX_CONTENT_WIDTH = 380;
const STANDARD_MAX_CONTENT_HEIGHT = 260;
const STANDARD_MIN_TARGET_EXTENT = 240;

/**
 * 规范化 FigureSpec 的画布尺寸与坐标边界，确保所有可见区域绘制的元素都能完整落入导出 SVG 的 viewBox 内，
 * 并在图形过大或过小时等比对齐到与题干文字协调的标准配图尺度，同时不会无故修改已在画布边界内的既有图形。
 */
export function normalizeFigureSpecBounds(
    spec: FigureSpec,
    options?: NormalizeFigureBoundsOptions
): FigureSpec {
    const padding = options?.padding ?? 24;
    const tight = options?.tight === true;
    const rescale = options?.rescale !== false;
    const width = clampSize(spec.width, DEFAULT_FIGURE_WIDTH);
    const height = clampSize(spec.height, DEFAULT_FIGURE_HEIGHT);

    const pointMap = new Map<string, FigurePoint>();
    for (const p of spec.points) {
        if (p.id.trim()) pointMap.set(p.id.trim(), p);
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let hasOutOfBounds = false;

    const expand = (x0: number, y0: number, x1: number, y1: number) => {
        if (x0 < minX) minX = x0;
        if (y0 < minY) minY = y0;
        if (x1 > maxX) maxX = x1;
        if (y1 > maxY) maxY = y1;
    };

    for (const pt of spec.points) {
        const displayLabel = pt.label !== undefined ? pt.label : pt.id;
        const trimmedLabel = displayLabel.trim();
        let lx0 = pt.x - 4;
        let lx1 = pt.x + 4;
        let ly0 = pt.y - 4;
        let ly1 = pt.y + 4;

        if (pt.x < 0 || pt.x > width || pt.y < 0 || pt.y > height) {
            hasOutOfBounds = true;
        }

        if (trimmedLabel) {
            const offset = computeAutoPointLabelOffset(pt, pointMap, spec.segments);
            const lx = pt.x + offset.dx;
            const ly = pt.y + offset.dy;
            const halfW = Math.max(8, trimmedLabel.length * 5);
            lx0 = Math.min(lx0, lx - halfW);
            lx1 = Math.max(lx1, lx + halfW);
            ly0 = Math.min(ly0, ly - 12);
            ly1 = Math.max(ly1, ly + 4);

            if (pt.labelDx !== undefined && pt.labelDy !== undefined) {
                if (lx < 0 || lx > width || ly < 0 || ly > height) {
                    hasOutOfBounds = true;
                }
            }
        }
        expand(lx0, ly0, lx1, ly1);
    }

    for (const c of spec.circles) {
        const center = resolveCircleCenter(c, pointMap);
        if (!center) continue;
        const r = resolveCircleRadius(c, center, pointMap);
        if (!r) continue;
        expand(center.x - r - 2, center.y - r - 2, center.x + r + 2, center.y + r + 2);
        if (center.x - r < 0 || center.x + r > width || center.y - r < 0 || center.y + r > height) {
            hasOutOfBounds = true;
        }
    }

    for (const a of spec.arcs) {
        const center = resolveCircleCenter(a, pointMap);
        if (!center) continue;
        const r = resolveCircleRadius(a, center, pointMap);
        if (!r) continue;
        expand(center.x - r - 2, center.y - r - 2, center.x + r + 2, center.y + r + 2);
        if (center.x - r < 0 || center.x + r > width || center.y - r < 0 || center.y + r > height) {
            hasOutOfBounds = true;
        }
    }

    for (const cv of spec.curves ?? []) {
        for (const p of cv.points) {
            expand(p.x - 4, p.y - 4, p.x + 4, p.y + 4);
            if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) {
                hasOutOfBounds = true;
            }
        }
    }

    for (const lbl of spec.labels) {
        const text = lbl.text.trim();
        if (!text) continue;
        const mathPrim = buildSvgMathLabelPrimitives(lbl);
        if (mathPrim) {
            expand(
                mathPrim.bounds.x,
                mathPrim.bounds.y,
                mathPrim.bounds.x + mathPrim.bounds.width,
                mathPrim.bounds.y + mathPrim.bounds.height
            );
            if (
                mathPrim.bounds.x < 0 ||
                mathPrim.bounds.x + mathPrim.bounds.width > width ||
                mathPrim.bounds.y < 0 ||
                mathPrim.bounds.y + mathPrim.bounds.height > height
            ) {
                hasOutOfBounds = true;
            }
            continue;
        }
        const fontSize = lbl.fontSize && lbl.fontSize > 0 ? lbl.fontSize : 14;
        const estWidth = Math.max(14, text.length * fontSize * 0.65);
        const anchor = lbl.anchor || 'middle';
        const x0 = anchor === 'start' ? lbl.x : anchor === 'end' ? lbl.x - estWidth : lbl.x - estWidth / 2;
        const x1 = anchor === 'start' ? lbl.x + estWidth : anchor === 'end' ? lbl.x : lbl.x + estWidth / 2;
        expand(x0, lbl.y - fontSize, x1, lbl.y + 4);
        if (lbl.x < 0 || lbl.x > width || lbl.y < 0 || lbl.y > height) {
            hasOutOfBounds = true;
        }
    }

    if (spec.axes) {
        const prim = computeAxesPrimitives(spec.axes, width, height, { unbounded: true });
        expand(
            Math.min(prim.xAxis.x1, prim.yAxis.x1 - 18),
            Math.min(prim.yAxis.y2 - 10, prim.xAxis.y1 - 12),
            Math.max(prim.xAxis.x2 + 12, prim.yAxis.x2 + 18),
            Math.max(prim.yAxis.y1 + 12, prim.xAxis.y1 + 18)
        );
        if (
            spec.axes.originX < 0 ||
            spec.axes.originX > width ||
            spec.axes.originY < 0 ||
            spec.axes.originY > height ||
            prim.xAxis.x1 < 0 ||
            prim.xAxis.x2 > width ||
            prim.yAxis.y2 < 0 ||
            prim.yAxis.y1 > height
        ) {
            hasOutOfBounds = true;
        }
    }

    if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
        return spec;
    }

    if (!tight && !hasOutOfBounds) {
        return spec;
    }

    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const maxExtent = Math.max(contentW, contentH);

    let scale = 1;
    if (rescale) {
        if (contentW > STANDARD_MAX_CONTENT_WIDTH || contentH > STANDARD_MAX_CONTENT_HEIGHT) {
            scale = Math.min(STANDARD_MAX_CONTENT_WIDTH / contentW, STANDARD_MAX_CONTENT_HEIGHT / contentH);
        } else if (tight && maxExtent < STANDARD_MIN_TARGET_EXTENT) {
            scale = Math.min(
                2.2,
                STANDARD_MAX_CONTENT_WIDTH / contentW,
                STANDARD_MAX_CONTENT_HEIGHT / contentH,
                STANDARD_MIN_TARGET_EXTENT / maxExtent
            );
        }
    }

    if (scale !== 1) {
        const tx = (val: number) => roundCoord(padding + (val - minX) * scale);
        const ty = (val: number) => roundCoord(padding + (val - minY) * scale);
        const nextWidth = clampSize(Math.ceil(contentW * scale + padding * 2), width);
        const nextHeight = clampSize(Math.ceil(contentH * scale + padding * 2), height);

        return {
            ...spec,
            width: nextWidth,
            height: nextHeight,
            axes: spec.axes
                ? {
                      ...spec.axes,
                      originX: tx(spec.axes.originX),
                      originY: ty(spec.axes.originY),
                      step: Math.max(12, Math.min(48, roundCoord((spec.axes.step ?? 20) * scale))),
                  }
                : spec.axes,
            points: spec.points.map((pt) => ({
                ...pt,
                x: tx(pt.x),
                y: ty(pt.y),
            })),
            circles: spec.circles.map((c) => ({
                ...c,
                ...(typeof c.cx === 'number' ? { cx: tx(c.cx) } : {}),
                ...(typeof c.cy === 'number' ? { cy: ty(c.cy) } : {}),
                ...(typeof c.r === 'number' ? { r: roundCoord(Math.max(4, c.r * scale)) } : {}),
            })),
            arcs: spec.arcs.map((a) => {
                let nextR = a.r;
                if (typeof a.r === 'number') {
                    if (a.rightAngle) {
                        nextR = roundCoord(Math.max(8, Math.min(16, a.r)));
                    } else if (a.r <= 32) {
                        nextR = roundCoord(Math.max(14, Math.min(30, a.r * Math.max(0.7, Math.min(1.3, scale)))));
                    } else {
                        nextR = roundCoord(Math.max(14, a.r * scale));
                    }
                }
                return {
                    ...a,
                    ...(typeof a.cx === 'number' ? { cx: tx(a.cx) } : {}),
                    ...(typeof a.cy === 'number' ? { cy: ty(a.cy) } : {}),
                    ...(nextR !== undefined ? { r: nextR } : {}),
                };
            }),
            curves: spec.curves?.map((cv) => ({
                ...cv,
                points: cv.points.map((p) => ({
                    x: tx(p.x),
                    y: ty(p.y),
                })),
            })),
            labels: spec.labels.map((lbl) => ({
                ...lbl,
                x: tx(lbl.x),
                y: ty(lbl.y),
            })),
        };
    }

    let shiftX: number;
    let nextWidth: number;
    if (tight || minX < 0 || minX > width) {
        shiftX = roundCoord(padding - minX);
        nextWidth = clampSize(Math.ceil(maxX + shiftX + padding), width);
    } else {
        shiftX = minX < padding ? roundCoord(padding - minX) : 0;
        nextWidth = clampSize(Math.max(width, Math.ceil(maxX + shiftX + padding)), width);
    }

    let shiftY: number;
    let nextHeight: number;
    if (tight || minY < 0 || minY > height) {
        shiftY = roundCoord(padding - minY);
        nextHeight = clampSize(Math.ceil(maxY + shiftY + padding), height);
    } else {
        shiftY = minY < padding ? roundCoord(padding - minY) : 0;
        nextHeight = clampSize(Math.max(height, Math.ceil(maxY + shiftY + padding)), height);
    }

    if (shiftX === 0 && shiftY === 0 && nextWidth === width && nextHeight === height) {
        return spec;
    }

    const shiftCoord = (val: number, delta: number) => (delta === 0 ? val : roundCoord(val + delta));

    return {
        ...spec,
        width: nextWidth,
        height: nextHeight,
        axes: spec.axes
            ? {
                  ...spec.axes,
                  originX: shiftCoord(spec.axes.originX, shiftX),
                  originY: shiftCoord(spec.axes.originY, shiftY),
              }
            : spec.axes,
        points: spec.points.map((pt) => ({
            ...pt,
            x: shiftCoord(pt.x, shiftX),
            y: shiftCoord(pt.y, shiftY),
        })),
        circles: spec.circles.map((c) => ({
            ...c,
            ...(typeof c.cx === 'number' ? { cx: shiftCoord(c.cx, shiftX) } : {}),
            ...(typeof c.cy === 'number' ? { cy: shiftCoord(c.cy, shiftY) } : {}),
        })),
        arcs: spec.arcs.map((a) => ({
            ...a,
            ...(typeof a.cx === 'number' ? { cx: shiftCoord(a.cx, shiftX) } : {}),
            ...(typeof a.cy === 'number' ? { cy: shiftCoord(a.cy, shiftY) } : {}),
        })),
        curves: spec.curves?.map((cv) => ({
            ...cv,
            points: cv.points.map((p) => ({
                x: shiftCoord(p.x, shiftX),
                y: shiftCoord(p.y, shiftY),
            })),
        })),
        labels: spec.labels.map((lbl) => ({
            ...lbl,
            x: shiftCoord(lbl.x, shiftX),
            y: shiftCoord(lbl.y, shiftY),
        })),
    };
}

/**
 * 对整个 FigureSpec 按比例整体缩放（用于调整图像相对于题干的大小）。
 */
export function scaleFigureSpec(spec: FigureSpec, rawFactor: number): FigureSpec {
    if (!Number.isFinite(rawFactor) || rawFactor <= 0) return spec;
    const factor = Math.max(0.25, Math.min(4, rawFactor));
    if (Math.abs(factor - 1) < 1e-4) return spec;

    const baseWidth = clampSize(spec.width, DEFAULT_FIGURE_WIDTH);
    const baseHeight = clampSize(spec.height, DEFAULT_FIGURE_HEIGHT);
    const nextWidth = Math.max(100, Math.min(4000, Math.round(baseWidth * factor)));
    const nextHeight = Math.max(100, Math.min(4000, Math.round(baseHeight * factor)));
    const scaleVal = (val: number) => roundCoord(val * factor);

    return {
        ...spec,
        width: nextWidth,
        height: nextHeight,
        axes: spec.axes
            ? {
                  ...spec.axes,
                  originX: scaleVal(spec.axes.originX),
                  originY: scaleVal(spec.axes.originY),
                  step: Math.max(8, Math.min(120, roundCoord((spec.axes.step ?? 20) * factor))),
              }
            : spec.axes,
        points: spec.points.map((pt) => ({
            ...pt,
            x: scaleVal(pt.x),
            y: scaleVal(pt.y),
            ...(typeof pt.labelDx === 'number' ? { labelDx: scaleVal(pt.labelDx) } : {}),
            ...(typeof pt.labelDy === 'number' ? { labelDy: scaleVal(pt.labelDy) } : {}),
        })),
        circles: spec.circles.map((c) => ({
            ...c,
            ...(typeof c.cx === 'number' ? { cx: scaleVal(c.cx) } : {}),
            ...(typeof c.cy === 'number' ? { cy: scaleVal(c.cy) } : {}),
            ...(typeof c.r === 'number' ? { r: Math.max(2, scaleVal(c.r)) } : {}),
        })),
        arcs: spec.arcs.map((a) => ({
            ...a,
            ...(typeof a.cx === 'number' ? { cx: scaleVal(a.cx) } : {}),
            ...(typeof a.cy === 'number' ? { cy: scaleVal(a.cy) } : {}),
            ...(typeof a.r === 'number'
                ? { r: a.rightAngle ? Math.max(6, Math.min(24, scaleVal(a.r))) : Math.max(4, scaleVal(a.r)) }
                : {}),
        })),
        curves: spec.curves?.map((cv) => ({
            ...cv,
            points: cv.points.map((p) => ({
                x: scaleVal(p.x),
                y: scaleVal(p.y),
            })),
        })),
        labels: spec.labels.map((lbl) => ({
            ...lbl,
            x: scaleVal(lbl.x),
            y: scaleVal(lbl.y),
            ...(typeof lbl.fontSize === 'number'
                ? { fontSize: Math.max(10, Math.min(36, Math.round(lbl.fontSize * factor))) }
                : {}),
        })),
    };
}

/**
 * 将结构化 FigureSpec 序列化为干净、标准、可直接存入数据库的 SVG 字符串。
 * 如果没有任何可见几何元素或净化不通过，返回 null。
 */
export function serializeFigureSpecToSvg(spec: FigureSpec | null | undefined): string | null {
    if (!spec) return null;

    const normalized = normalizeFigureSpecBounds(spec);
    const width = clampSize(normalized.width, DEFAULT_FIGURE_WIDTH);
    const height = clampSize(normalized.height, DEFAULT_FIGURE_HEIGHT);
    const pointMap = new Map<string, FigurePoint>();
    for (const p of normalized.points) {
        if (p.id.trim()) pointMap.set(p.id.trim(), p);
    }

    const elements: string[] = [];
    let needsArrowMarker = false;

    // 0. 平面直角坐标系（放在底层）
    if (normalized.axes) {
        const prim = computeAxesPrimitives(normalized.axes, width, height);
        const axesInner: string[] = [];
        for (const g of prim.gridLines) {
            axesInner.push(
                `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}" stroke="#e2e8f0" stroke-width="1"/>`
            );
        }
        needsArrowMarker = true;
        axesInner.push(
            `<line x1="${prim.xAxis.x1}" y1="${prim.xAxis.y1}" x2="${prim.xAxis.x2}" y2="${prim.xAxis.y2}" stroke="#000000" stroke-width="1.6" marker-end="url(#fig-arrow)"/>`
        );
        axesInner.push(
            `<line x1="${prim.yAxis.x1}" y1="${prim.yAxis.y1}" x2="${prim.yAxis.x2}" y2="${prim.yAxis.y2}" stroke="#000000" stroke-width="1.6" marker-end="url(#fig-arrow)"/>`
        );
        for (const tk of prim.ticks) {
            axesInner.push(
                `<line x1="${tk.x1}" y1="${tk.y1}" x2="${tk.x2}" y2="${tk.y2}" stroke="#000000" stroke-width="1.2"/>`
            );
        }
        for (const tl of prim.tickLabels) {
            axesInner.push(
                `<text x="${tl.x}" y="${tl.y}" font-family="sans-serif" font-size="10" text-anchor="${tl.anchor}" fill="#334155">${escapeXml(tl.text)}</text>`
            );
        }
        for (const al of prim.axisLabels) {
            axesInner.push(
                `<text x="${al.x}" y="${al.y}" font-family="serif" font-size="13" font-style="${al.italic ? 'italic' : 'normal'}" text-anchor="middle" fill="#000000">${escapeXml(al.text)}</text>`
            );
        }
        const encodedAxes = encodeURIComponent(JSON.stringify(normalized.axes));
        elements.push(`<g id="fig-axes" data-axes="${encodedAxes}">${axesInner.join('')}</g>`);
    }

    // 1. 圆
    for (const c of normalized.circles) {
        const center = resolveCircleCenter(c, pointMap);
        if (!center) continue;
        const r = resolveCircleRadius(c, center, pointMap);
        if (!r) continue;
        const dash = c.style === 'dashed' ? ' stroke-dasharray="5,4"' : '';
        const sw = c.strokeWidth && c.strokeWidth > 0 ? roundCoord(c.strokeWidth) : 2;
        const fill = c.fill === 'light' ? ' fill="#000000" fill-opacity="0.06"' : ' fill="none"';
        elements.push(
            `<circle cx="${roundCoord(center.x)}" cy="${roundCoord(center.y)}" r="${roundCoord(r)}"${fill} stroke="#000000" stroke-width="${sw}"${dash}/>`
        );
    }

    // 2. 圆弧与直角标记
    for (const a of normalized.arcs) {
        const center = resolveCircleCenter(a, pointMap);
        if (!center) continue;
        const r = resolveCircleRadius(a, center, pointMap);
        if (!r) continue;
        if (a.rightAngle) {
            const d = buildRightAnglePathD(center.x, center.y, r, a.startAngle, a.endAngle);
            if (!d) continue;
            const sw = a.strokeWidth && a.strokeWidth > 0 ? roundCoord(a.strokeWidth) : 1.6;
            elements.push(
                `<path d="${d}" data-right-angle="1" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="square" stroke-linejoin="miter"/>`
            );
            continue;
        }
        const d = buildArcPathD(center.x, center.y, r, a.startAngle, a.endAngle);
        if (!d) continue;
        const dash = a.style === 'dashed' ? ' stroke-dasharray="5,4"' : '';
        const sw = a.strokeWidth && a.strokeWidth > 0 ? roundCoord(a.strokeWidth) : 2;
        elements.push(
            `<path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="round"${dash}/>`
        );
    }

    // 2.5 自由曲线
    for (const cv of normalized.curves ?? []) {
        const d = buildCurvePathD(cv);
        if (!d) continue;
        const dash = cv.style === 'dashed' ? ' stroke-dasharray="5,4"' : '';
        const sw = cv.strokeWidth && cv.strokeWidth > 0 ? roundCoord(cv.strokeWidth) : 2;
        const marker = cv.arrow ? ' marker-end="url(#fig-arrow)"' : '';
        const groupAttr = cv.groupId ? ` data-curve-group="${escapeXml(cv.groupId)}"` : '';
        const formulaAttr = cv.formula ? ` data-curve-formula="${escapeXml(cv.formula)}"` : '';
        if (cv.arrow) needsArrowMarker = true;
        elements.push(
            `<path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="round"${dash}${marker}${groupAttr}${formulaAttr}/>`
        );
    }

    // 3. 线段
    for (const seg of normalized.segments) {
        const p1 = pointMap.get(seg.from);
        const p2 = pointMap.get(seg.to);
        if (!p1 || !p2) continue;
        const dash = seg.style === 'dashed' ? ' stroke-dasharray="5,4"' : '';
        const sw = seg.strokeWidth && seg.strokeWidth > 0 ? roundCoord(seg.strokeWidth) : 2;
        const marker = seg.arrow ? ' marker-end="url(#fig-arrow)"' : '';
        if (seg.arrow) needsArrowMarker = true;
        elements.push(
            `<line x1="${roundCoord(p1.x)}" y1="${roundCoord(p1.y)}" x2="${roundCoord(p2.x)}" y2="${roundCoord(p2.y)}" stroke="#000000" stroke-width="${sw}" stroke-linecap="round"${dash}${marker}/>`
        );
    }

    // 4. 点圆点与点标签
    for (const pt of normalized.points) {
        if (pt.showDot) {
            const dr = pt.dotRadius && pt.dotRadius > 0 ? roundCoord(pt.dotRadius) : 2.8;
            elements.push(
                `<circle cx="${roundCoord(pt.x)}" cy="${roundCoord(pt.y)}" r="${dr}" fill="#000000"/>`
            );
        }
        const displayLabel = pt.label !== undefined ? pt.label : pt.id;
        if (displayLabel.trim()) {
            const offset = computeAutoPointLabelOffset(pt, pointMap, normalized.segments);
            const tx = roundCoord(Math.max(10, Math.min(width - 10, pt.x + offset.dx)));
            const ty = roundCoord(Math.max(14, Math.min(height - 6, pt.y + offset.dy)));
            elements.push(
                `<text x="${tx}" y="${ty}" font-family="sans-serif" font-size="14" font-weight="bold" text-anchor="middle" fill="#000000">${escapeXml(displayLabel.trim())}</text>`
            );
        }
    }

    // 5. 自由文本标注（含根号表达式自动生成标准顶部横线与根号路径）
    for (const lbl of normalized.labels) {
        const text = lbl.text.trim();
        if (!text) continue;
        const fontSize = lbl.fontSize && lbl.fontSize > 0 ? roundCoord(lbl.fontSize) : 14;
        const anchor = lbl.anchor || 'middle';
        const groupAttr = lbl.groupId ? ` data-curve-group="${escapeXml(lbl.groupId)}"` : '';
        const mathPrim = buildSvgMathLabelPrimitives({
            text,
            x: roundCoord(lbl.x),
            y: roundCoord(lbl.y),
            fontSize,
            anchor,
        });
        if (mathPrim) {
            const inner = [
                ...mathPrim.paths.map(
                    (p) =>
                        `<path d="${p.d}" fill="none" stroke="#000000" stroke-width="${p.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
                ),
                ...mathPrim.texts.map(
                    (t) =>
                        `<text x="${t.x}" y="${t.y}" font-family="sans-serif" font-size="${t.fontSize}" text-anchor="start" fill="#000000">${escapeXml(t.text)}</text>`
                ),
            ].join('');
            elements.push(
                `<g data-label-text="${escapeXml(text)}" data-label-x="${roundCoord(lbl.x)}" data-label-y="${roundCoord(lbl.y)}" data-label-size="${fontSize}" data-label-anchor="${anchor}"${groupAttr}>${inner}</g>`
            );
            continue;
        }
        elements.push(
            `<text x="${roundCoord(lbl.x)}" y="${roundCoord(lbl.y)}" font-family="sans-serif" font-size="${fontSize}" text-anchor="${anchor}" fill="#000000"${groupAttr}>${escapeXml(text)}</text>`
        );
    }

    if (elements.length === 0) return null;

    const defs = needsArrowMarker
        ? '<defs><marker id="fig-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#000000"/></marker></defs>'
        : '';

    const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${defs}${elements.join('')}</svg>`;
    return sanitizeFigureSvg(rawSvg);
}

// ==================== 轻量 SVG -> FigureSpec 反向解析 ====================

function getAttr(attrs: string, name: string): string | undefined {
    const regex = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
    const match = attrs.match(regex);
    return match ? (match[1] ?? match[2] ?? match[3]) : undefined;
}

function parseNumberList(raw: string): number[] {
    const matches = raw.match(/[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi);
    return matches ? matches.map(Number).filter(Number.isFinite) : [];
}

/**
 * 由 SVG 弧端点参数化 (x1, y1) -> (x2, y2) 反算圆心和角度（仅支持等半径圆弧 rx ≈ ry）
 */
function svgArcEndpointsToCenter(
    x1: number,
    y1: number,
    rx: number,
    ry: number,
    largeArcFlag: number,
    sweepFlag: number,
    x2: number,
    y2: number
): { cx: number; cy: number; r: number; startAngle: number; endAngle: number } | null {
    if (rx <= 0 || ry <= 0) return null;
    if (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6) return null;
    const r = (rx + ry) / 2;
    const dx2 = (x1 - x2) / 2;
    const dy2 = (y1 - y2) / 2;
    const dSq = dx2 * dx2 + dy2 * dy2;
    let rSq = r * r;
    const scaleCheck = dSq / rSq;
    const effectiveR = scaleCheck > 1 ? Math.sqrt(dSq) : r;
    rSq = effectiveR * effectiveR;

    const sign = largeArcFlag === sweepFlag ? -1 : 1;
    const num = Math.max(0, rSq - dSq);
    const factor = sign * Math.sqrt(num / Math.max(dSq, 1e-9));
    const cx = (x1 + x2) / 2 + factor * dy2;
    const cy = (y1 + y2) / 2 - factor * dx2;

    const deg = (rad: number) => ((rad * 180) / Math.PI + 360) % 360;
    const a1 = deg(Math.atan2(y1 - cy, x1 - cx));
    const a2 = deg(Math.atan2(y2 - cy, x2 - cx));

    return {
        cx: roundCoord(cx),
        cy: roundCoord(cy),
        r: roundCoord(effectiveR),
        startAngle: roundCoord(sweepFlag === 1 ? a1 : a2),
        endAngle: roundCoord(sweepFlag === 1 ? a2 : a1),
    };
}

/**
 * 将标准 2D SVG 反向解析为可编辑的 FigureSpec（用于数据库已有配图二次编辑）。
 * 若 SVG 为空或无法提取出基本点/线/圆/弧/文本，返回 null。
 */
export function parseSvgToFigureSpec(svg: string | null | undefined): FigureSpec | null {
    if (!svg || typeof svg !== 'string') return null;

    let minX = 0;
    let minY = 0;
    let width = DEFAULT_FIGURE_WIDTH;
    let height = DEFAULT_FIGURE_HEIGHT;
    let displayScale = 1;

    const svgTagMatch = svg.match(/<svg([^>]*)>/i);
    const attrW = svgTagMatch ? toFiniteNumber(getAttr(svgTagMatch[1], 'width')) : undefined;
    const attrH = svgTagMatch ? toFiniteNumber(getAttr(svgTagMatch[1], 'height')) : undefined;

    const vbMatch = svg.match(/viewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch) {
        const nums = parseNumberList(vbMatch[1]);
        if (nums.length >= 4 && nums[2] > 0 && nums[3] > 0) {
            minX = nums[0];
            minY = nums[1];
            width = clampSize(nums[2], DEFAULT_FIGURE_WIDTH);
            height = clampSize(nums[3], DEFAULT_FIGURE_HEIGHT);
            if (attrW && attrH && attrW > 0 && attrH > 0) {
                const ratioW = attrW / width;
                const ratioH = attrH / height;
                if (Math.abs(ratioW - 1) > 0.05 && Math.abs(ratioW - ratioH) < 0.15) {
                    displayScale = ratioW;
                }
            }
        }
    } else if (attrW && attrH) {
        width = clampSize(attrW, DEFAULT_FIGURE_WIDTH);
        height = clampSize(attrH, DEFAULT_FIGURE_HEIGHT);
    }

    const normX = (x: number) => roundCoord(x - minX);
    const normY = (y: number) => roundCoord(y - minY);

    const points: FigurePoint[] = [];
    const segments: FigureSegment[] = [];
    const circles: FigureCircle[] = [];
    const arcs: FigureArc[] = [];
    const curves: FigureCurve[] = [];
    const labels: FigureLabel[] = [];

    const POINT_SNAP_DIST = 3.5;

    const findOrAddPoint = (
        rawX: number,
        rawY: number,
        showDot?: boolean,
        dotRadius?: number
    ): string => {
        const x = normX(rawX);
        const y = normY(rawY);
        for (const existing of points) {
            if (Math.hypot(existing.x - x, existing.y - y) <= POINT_SNAP_DIST) {
                if (showDot) existing.showDot = true;
                if (dotRadius !== undefined && Math.abs(dotRadius - 2.8) > 0.05) {
                    existing.dotRadius = roundCoord(dotRadius);
                }
                return existing.id;
            }
        }
        const id = getNextPointId(points);
        const pt: FigurePoint = { id, x, y, label: '' };
        if (showDot) pt.showDot = true;
        if (dotRadius !== undefined && Math.abs(dotRadius - 2.8) > 0.05) {
            pt.dotRadius = roundCoord(dotRadius);
        }
        points.push(pt);
        return id;
    };

    const parseStrokeWidth = (attrs: string, defaultVal: number = 2): number | undefined => {
        const sw = toFiniteNumber(getAttr(attrs, 'stroke-width'));
        if (sw !== undefined && sw > 0 && sw <= 10 && Math.abs(sw - defaultVal) > 0.05) {
            return roundCoord(sw);
        }
        return undefined;
    };

    const addSegmentByCoords = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        style: 'solid' | 'dashed',
        arrow?: boolean,
        strokeWidth?: number
    ) => {
        if (Math.hypot(x2 - x1, y2 - y1) < 1) return;
        const from = findOrAddPoint(x1, y1);
        const to = findOrAddPoint(x2, y2);
        if (from === to) return;
        const exists = segments.some(
            (s) =>
                ((s.from === from && s.to === to) || (!arrow && s.from === to && s.to === from)) &&
                s.style === style
        );
        if (!exists) {
            const seg: FigureSegment = { from, to, style };
            if (arrow) seg.arrow = true;
            if (strokeWidth !== undefined) seg.strokeWidth = strokeWidth;
            segments.push(seg);
        }
    };

    // 去掉 <defs>...</defs> 避免 marker 内部 path 被误识别；并提取/剥离 <g id="fig-axes">...</g>
    let parsedAxes: FigureAxes | null = null;
    const axesGroupMatch = svg.match(/<g\b([^>]*\bid\s*=\s*["']fig-axes["'][^>]*)>[\s\S]*?<\/g>/i);
    if (axesGroupMatch) {
        const rawAxesAttr = getAttr(axesGroupMatch[1], 'data-axes');
        if (rawAxesAttr) {
            try {
                parsedAxes = normalizeAxes(JSON.parse(decodeURIComponent(rawAxesAttr)));
            } catch {
                parsedAxes = null;
            }
        }
    }

    // 提取并剥离根号复合标注组 <g data-label-text="...">...</g>，防止内部 <path>/<text> 被拆散
    const mathLabelGroupRegex = /<g\b([^>]*\bdata-label-text\s*=[^>]*)>[\s\S]*?<\/g>/gi;
    for (const m of svg.matchAll(mathLabelGroupRegex)) {
        const attrs = m[1];
        const rawLabelText = getAttr(attrs, 'data-label-text');
        const rawX = toFiniteNumber(getAttr(attrs, 'data-label-x'));
        const rawY = toFiniteNumber(getAttr(attrs, 'data-label-y'));
        if (!rawLabelText || rawX === undefined || rawY === undefined) continue;
        const fontSize = toFiniteNumber(getAttr(attrs, 'data-label-size'));
        const anchorAttr = getAttr(attrs, 'data-label-anchor');
        const anchor = anchorAttr === 'start' || anchorAttr === 'end' || anchorAttr === 'middle' ? anchorAttr : undefined;
        const labelGroup = getAttr(attrs, 'data-curve-group');
        labels.push({
            text: unescapeXml(rawLabelText),
            x: normX(rawX),
            y: normY(rawY),
            ...(fontSize && fontSize > 0 ? { fontSize: roundCoord(fontSize) } : {}),
            ...(anchor ? { anchor } : {}),
            ...(labelGroup ? { groupId: unescapeXml(labelGroup) } : {}),
        });
    }

    const bodySvg = svg
        .replace(/<defs\b[\s\S]*?<\/defs>/gi, '')
        .replace(/<g\b[^>]*\bid\s*=\s*["']fig-axes["'][^>]*>[\s\S]*?<\/g>/gi, '')
        .replace(mathLabelGroupRegex, '');

    // 1. <line>
    for (const m of bodySvg.matchAll(/<line\b([^>]*)\/?\s*>/gi)) {
        const attrs = m[1];
        const x1 = toFiniteNumber(getAttr(attrs, 'x1'));
        const y1 = toFiniteNumber(getAttr(attrs, 'y1'));
        const x2 = toFiniteNumber(getAttr(attrs, 'x2'));
        const y2 = toFiniteNumber(getAttr(attrs, 'y2'));
        if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) continue;
        const style = getAttr(attrs, 'stroke-dasharray') ? 'dashed' : 'solid';
        const arrow = Boolean(getAttr(attrs, 'marker-end'));
        const strokeWidth = parseStrokeWidth(attrs, 2);
        addSegmentByCoords(x1, y1, x2, y2, style, arrow, strokeWidth);
    }

    // 2. <polygon> / <polyline>
    for (const m of bodySvg.matchAll(/<(polygon|polyline)\b([^>]*)\/?\s*>/gi)) {
        const tag = m[1].toLowerCase();
        const attrs = m[2];
        const ptsAttr = getAttr(attrs, 'points');
        if (!ptsAttr) continue;
        const nums = parseNumberList(ptsAttr);
        if (nums.length < 4) continue;
        const style = getAttr(attrs, 'stroke-dasharray') ? 'dashed' : 'solid';
        const strokeWidth = parseStrokeWidth(attrs, 2);
        for (let i = 0; i + 3 < nums.length; i += 2) {
            addSegmentByCoords(nums[i], nums[i + 1], nums[i + 2], nums[i + 3], style, false, strokeWidth);
        }
        if (tag === 'polygon' && nums.length >= 6) {
            addSegmentByCoords(nums[nums.length - 2], nums[nums.length - 1], nums[0], nums[1], style, false, strokeWidth);
        }
    }

    // 3. <rect>
    for (const m of bodySvg.matchAll(/<rect\b([^>]*)\/?\s*>/gi)) {
        const attrs = m[1];
        const x = toFiniteNumber(getAttr(attrs, 'x')) ?? 0;
        const y = toFiniteNumber(getAttr(attrs, 'y')) ?? 0;
        const w = toFiniteNumber(getAttr(attrs, 'width'));
        const h = toFiniteNumber(getAttr(attrs, 'height'));
        if (!w || !h || w <= 0 || h <= 0) continue;
        const style = getAttr(attrs, 'stroke-dasharray') ? 'dashed' : 'solid';
        const strokeWidth = parseStrokeWidth(attrs, 2);
        addSegmentByCoords(x, y, x + w, y, style, false, strokeWidth);
        addSegmentByCoords(x + w, y, x + w, y + h, style, false, strokeWidth);
        addSegmentByCoords(x + w, y + h, x, y + h, style, false, strokeWidth);
        addSegmentByCoords(x, y + h, x, y, style, false, strokeWidth);
    }

    // 4. <circle>
    for (const m of bodySvg.matchAll(/<circle\b([^>]*)\/?\s*>/gi)) {
        const attrs = m[1];
        const cx = toFiniteNumber(getAttr(attrs, 'cx'));
        const cy = toFiniteNumber(getAttr(attrs, 'cy'));
        const r = toFiniteNumber(getAttr(attrs, 'r'));
        if (cx === undefined || cy === undefined || r === undefined || r <= 0) continue;
        const fill = getAttr(attrs, 'fill');
        const stroke = getAttr(attrs, 'stroke');
        // 小实心圆点识别为顶点圆点
        if (r <= 6 && fill && fill !== 'none' && (!stroke || stroke === 'none')) {
            findOrAddPoint(cx, cy, true, r);
            continue;
        }
        const style = getAttr(attrs, 'stroke-dasharray') ? 'dashed' : 'solid';
        const strokeWidth = parseStrokeWidth(attrs, 2);
        const centerId = findOrAddPoint(cx, cy);
        circles.push({
            center: centerId,
            r: roundCoord(r),
            style,
            ...(strokeWidth !== undefined ? { strokeWidth } : {}),
            ...(fill && fill !== 'none' ? { fill: 'light' as const } : {}),
        });
    }

    // 5. <path>（解析 M / L / Z 折线、M ... A ... 圆弧、直角标记与 Q / C 曲线）
    for (const m of bodySvg.matchAll(/<path\b([^>]*)\/?\s*>/gi)) {
        const attrs = m[1];
        const d = getAttr(attrs, 'd');
        if (!d) continue;
        if (getAttr(attrs, 'data-right-angle') === '1') {
            const strokeWidth = parseStrokeWidth(attrs, 1.6);
            const nums = parseNumberList(d);
            if (nums.length >= 6) {
                const [x1, y1, cxCorner, cyCorner, x2, y2] = nums;
                const vx = normX(x1 + x2 - cxCorner);
                const vy = normY(y1 + y2 - cyCorner);
                const r = roundCoord(Math.hypot(normX(x1) - vx, normY(y1) - vy));
                if (r > 0) {
                    const deg = (rad: number) => roundCoord(((rad * 180) / Math.PI + 360) % 360);
                    const a1 = deg(Math.atan2(normY(y1) - vy, normX(x1) - vx));
                    const a2 = deg(Math.atan2(normY(y2) - vy, normX(x2) - vx));
                    const delta = ((a2 - a1) % 360 + 360) % 360;
                    const centerId = findOrAddPoint(x1 + x2 - cxCorner, y1 + y2 - cyCorner);
                    arcs.push({
                        center: centerId,
                        r,
                        startAngle: delta <= 180 ? a1 : a2,
                        endAngle: delta <= 180 ? a2 : a1,
                        style: 'solid',
                        ...(strokeWidth !== undefined ? { strokeWidth } : {}),
                        rightAngle: true,
                    });
                    continue;
                }
            }
        }
        const style = getAttr(attrs, 'stroke-dasharray') ? 'dashed' : 'solid';
        const arrow = Boolean(getAttr(attrs, 'marker-end'));
        const strokeWidth = parseStrokeWidth(attrs, 2);
        const curveGroup = getAttr(attrs, 'data-curve-group');
        const curveFormula = getAttr(attrs, 'data-curve-formula');
        const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/g);
        if (!tokens) continue;

        let idx = 0;
        let curX = 0;
        let curY = 0;
        let startX = 0;
        let startY = 0;
        let cmd = '';
        let cubicPoints: FigureCurvePoint[] = [];

        const flushCubicCurve = () => {
            if (cubicPoints.length >= 2) {
                curves.push({
                    points: cubicPoints,
                    mode: 'smooth',
                    style,
                    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
                    ...(arrow ? { arrow: true } : {}),
                    ...(curveGroup ? { groupId: unescapeXml(curveGroup) } : {}),
                    ...(curveFormula ? { formula: unescapeXml(curveFormula) } : {}),
                });
            }
            cubicPoints = [];
        };

        const nextNum = () => (idx < tokens.length && !/^[a-zA-Z]$/.test(tokens[idx]) ? Number(tokens[idx++]) : NaN);

        while (idx < tokens.length) {
            if (/^[a-zA-Z]$/.test(tokens[idx])) {
                cmd = tokens[idx++];
                if (cmd !== 'C' && cmd !== 'c') {
                    flushCubicCurve();
                }
                if (cmd === 'Z' || cmd === 'z') {
                    addSegmentByCoords(curX, curY, startX, startY, style, false, strokeWidth);
                    curX = startX;
                    curY = startY;
                    continue;
                }
            }
            if (cmd === 'M' || cmd === 'm') {
                flushCubicCurve();
                const x = nextNum();
                const y = nextNum();
                if (!Number.isFinite(x) || !Number.isFinite(y)) break;
                curX = cmd === 'm' ? curX + x : x;
                curY = cmd === 'm' ? curY + y : y;
                startX = curX;
                startY = curY;
                cmd = cmd === 'm' ? 'l' : 'L';
            } else if (cmd === 'L' || cmd === 'l') {
                const x = nextNum();
                const y = nextNum();
                if (!Number.isFinite(x) || !Number.isFinite(y)) break;
                const nx = cmd === 'l' ? curX + x : x;
                const ny = cmd === 'l' ? curY + y : y;
                addSegmentByCoords(curX, curY, nx, ny, style, arrow, strokeWidth);
                curX = nx;
                curY = ny;
            } else if (cmd === 'H' || cmd === 'h') {
                const x = nextNum();
                if (!Number.isFinite(x)) break;
                const nx = cmd === 'h' ? curX + x : x;
                addSegmentByCoords(curX, curY, nx, curY, style, arrow, strokeWidth);
                curX = nx;
            } else if (cmd === 'V' || cmd === 'v') {
                const y = nextNum();
                if (!Number.isFinite(y)) break;
                const ny = cmd === 'v' ? curY + y : y;
                addSegmentByCoords(curX, curY, curX, ny, style, arrow, strokeWidth);
                curY = ny;
            } else if (cmd === 'Q' || cmd === 'q') {
                const cx = nextNum();
                const cy = nextNum();
                const x = nextNum();
                const y = nextNum();
                if (![cx, cy, x, y].every(Number.isFinite)) break;
                const acx = cmd === 'q' ? curX + cx : cx;
                const acy = cmd === 'q' ? curY + cy : cy;
                const nx = cmd === 'q' ? curX + x : x;
                const ny = cmd === 'q' ? curY + y : y;
                curves.push({
                    points: [
                        { x: normX(curX), y: normY(curY) },
                        { x: normX(acx), y: normY(acy) },
                        { x: normX(nx), y: normY(ny) },
                    ],
                    mode: 'quadratic',
                    style,
                    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
                    ...(arrow ? { arrow: true } : {}),
                    ...(curveGroup ? { groupId: unescapeXml(curveGroup) } : {}),
                    ...(curveFormula ? { formula: unescapeXml(curveFormula) } : {}),
                });
                curX = nx;
                curY = ny;
            } else if (cmd === 'C' || cmd === 'c') {
                const x1 = nextNum();
                const y1 = nextNum();
                const x2 = nextNum();
                const y2 = nextNum();
                const x = nextNum();
                const y = nextNum();
                if (![x1, y1, x2, y2, x, y].every(Number.isFinite)) break;
                const ax1 = cmd === 'c' ? curX + x1 : x1;
                const ay1 = cmd === 'c' ? curY + y1 : y1;
                const ax2 = cmd === 'c' ? curX + x2 : x2;
                const ay2 = cmd === 'c' ? curY + y2 : y2;
                const nx = cmd === 'c' ? curX + x : x;
                const ny = cmd === 'c' ? curY + y : y;
                if (cubicPoints.length === 0) {
                    cubicPoints.push({ x: normX(curX), y: normY(curY) });
                }
                // 若只有单个 C 段，补充 t=0.5 中点以保留曲率
                const nextTokenIsC = idx < tokens.length && (tokens[idx] === 'C' || tokens[idx] === 'c' || !/^[a-zA-Z]$/.test(tokens[idx]));
                if (cubicPoints.length === 1 && !nextTokenIsC) {
                    const mx = 0.125 * curX + 0.375 * ax1 + 0.375 * ax2 + 0.125 * nx;
                    const my = 0.125 * curY + 0.375 * ay1 + 0.375 * ay2 + 0.125 * ny;
                    cubicPoints.push({ x: normX(mx), y: normY(my) });
                }
                cubicPoints.push({ x: normX(nx), y: normY(ny) });
                curX = nx;
                curY = ny;
            } else if (cmd === 'A' || cmd === 'a') {
                const rx = nextNum();
                const ry = nextNum();
                const rot = nextNum();
                const largeArc = nextNum();
                const sweep = nextNum();
                const x = nextNum();
                const y = nextNum();
                if (![rx, ry, rot, largeArc, sweep, x, y].every(Number.isFinite)) break;
                const nx = cmd === 'a' ? curX + x : x;
                const ny = cmd === 'a' ? curY + y : y;
                const arcInfo = svgArcEndpointsToCenter(curX, curY, rx, ry, largeArc, sweep, nx, ny);
                if (arcInfo) {
                    const centerId = findOrAddPoint(arcInfo.cx, arcInfo.cy);
                    arcs.push({
                        center: centerId,
                        r: arcInfo.r,
                        startAngle: arcInfo.startAngle,
                        endAngle: arcInfo.endAngle,
                        style,
                        ...(strokeWidth !== undefined ? { strokeWidth } : {}),
                    });
                }
                curX = nx;
                curY = ny;
            } else {
                // 跳过未知指令的数值参数，避免死循环
                idx++;
            }
        }
        flushCubicCurve();
    }

    // 6. <text>：短单字母/带撇点名尽量归并到最近顶点，其余作为自由 labels
    const usedPointNames = new Set<string>();
    const renamePointId = (oldId: string, newId: string) => {
        for (const p of points) {
            if (p.id === oldId) p.id = newId;
        }
        for (const s of segments) {
            if (s.from === oldId) s.from = newId;
            if (s.to === oldId) s.to = newId;
        }
        for (const c of circles) {
            if (c.center === oldId) c.center = newId;
            if (c.through === oldId) c.through = newId;
        }
        for (const a of arcs) {
            if (a.center === oldId) a.center = newId;
            if (a.through === oldId) a.through = newId;
        }
    };

    for (const m of bodySvg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
        const attrs = m[1];
        const rawContent = m[2].replace(/<[^>]+>/g, '');
        const text = unescapeXml(rawContent).trim();
        if (!text) continue;
        const rawX = toFiniteNumber(getAttr(attrs, 'x'));
        const rawY = toFiniteNumber(getAttr(attrs, 'y'));
        if (rawX === undefined || rawY === undefined) continue;
        const x = normX(rawX);
        const y = normY(rawY);
        const fontSize = toFiniteNumber(getAttr(attrs, 'font-size'));

        const isPointName = /^[A-Za-z](?:[0-9₀-₉]{1,2}|['′]{1,2})?$/.test(text);
        if (isPointName && !usedPointNames.has(text)) {
            let bestPt: FigurePoint | null = null;
            let bestDist = 44;
            for (const p of points) {
                if (p.label !== '') continue; // 已有绑定点名
                const dist = Math.hypot(p.x - x, p.y - y);
                if (dist <= bestDist) {
                    bestDist = dist;
                    bestPt = p;
                }
            }
            if (bestPt) {
                usedPointNames.add(text);
                const oldId = bestPt.id;
                bestPt.label = undefined;
                bestPt.labelDx = roundCoord(x - bestPt.x);
                bestPt.labelDy = roundCoord(y - bestPt.y);
                if (oldId !== text && !points.some((p) => p.id === text)) {
                    renamePointId(oldId, text);
                } else if (oldId !== text) {
                    bestPt.label = text;
                }
                continue;
            }
        }

        const anchorAttr = getAttr(attrs, 'text-anchor');
        const anchor = anchorAttr === 'start' || anchorAttr === 'end' || anchorAttr === 'middle' ? anchorAttr : undefined;
        const labelGroup = getAttr(attrs, 'data-curve-group');
        labels.push({
            text,
            x,
            y,
            ...(fontSize && fontSize > 0 ? { fontSize: roundCoord(fontSize) } : {}),
            ...(anchor ? { anchor } : {}),
            ...(labelGroup ? { groupId: unescapeXml(labelGroup) } : {}),
        });
    }

    if (
        !parsedAxes &&
        points.length === 0 &&
        segments.length === 0 &&
        circles.length === 0 &&
        arcs.length === 0 &&
        curves.length === 0 &&
        labels.length === 0
    ) {
        return null;
    }

    const parsed: FigureSpec = {
        width,
        height,
        ...(parsedAxes ? { axes: parsedAxes } : {}),
        points,
        segments,
        circles,
        arcs,
        curves,
        labels,
    };
    return Math.abs(displayScale - 1) > 0.05 ? scaleFigureSpec(parsed, displayScale) : parsed;
}
