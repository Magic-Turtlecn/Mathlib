/**
 * 2D 平面图「图结构」(FigureSpec) 定义、解析、SVG 序列化与反向解析工具。
 * 前后端共用，不引入任何服务端或 DOM 专用 API（使用轻量正则/状态机处理 SVG 反解）。
 */

import { sanitizeFigureSvg } from './figure-svg';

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
}

export interface FigureLabel {
    text: string;
    x: number;
    y: number;
    fontSize?: number;
    anchor?: 'start' | 'middle' | 'end';
}

export interface FigureSpec {
    width?: number;
    height?: number;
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
        points: [],
        segments: [],
        circles: [],
        arcs: [],
        curves: [],
        labels: [],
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
    if (num === undefined || num < 60 || num > 1200) return fallback;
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

/**
 * 容错解析外部 AI 输出的结构化图描述对象
 */
export function parseFigureSpec(raw: unknown): FigureSpec | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;

    const width = clampSize(obj.width ?? obj.w, DEFAULT_FIGURE_WIDTH);
    const height = clampSize(obj.height ?? obj.h, DEFAULT_FIGURE_HEIGHT);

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
            labels.push(label);
        }
    }

    if (
        points.length === 0 &&
        segments.length === 0 &&
        circles.length === 0 &&
        arcs.length === 0 &&
        curves.length === 0 &&
        labels.length === 0
    ) {
        return null;
    }

    return { width, height, points, segments, circles, arcs, curves, labels };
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

/**
 * 将结构化 FigureSpec 序列化为干净、标准、可直接存入数据库的 SVG 字符串。
 * 如果没有任何可见几何元素或净化不通过，返回 null。
 */
export function serializeFigureSpecToSvg(spec: FigureSpec | null | undefined): string | null {
    if (!spec) return null;

    const width = clampSize(spec.width, DEFAULT_FIGURE_WIDTH);
    const height = clampSize(spec.height, DEFAULT_FIGURE_HEIGHT);
    const pointMap = new Map<string, FigurePoint>();
    for (const p of spec.points) {
        if (p.id.trim()) pointMap.set(p.id.trim(), p);
    }

    const elements: string[] = [];
    let needsArrowMarker = false;

    // 1. 圆
    for (const c of spec.circles) {
        const center = resolveCircleCenter(c, pointMap);
        if (!center) continue;
        const r = resolveCircleRadius(c, center, pointMap);
        if (!r) continue;
        const dash = c.style === 'dashed' ? ' stroke-dasharray="5,4"' : '';
        const fill = c.fill === 'light' ? ' fill="#000000" fill-opacity="0.06"' : ' fill="none"';
        elements.push(
            `<circle cx="${roundCoord(center.x)}" cy="${roundCoord(center.y)}" r="${roundCoord(r)}"${fill} stroke="#000000" stroke-width="2"${dash}/>`
        );
    }

    // 2. 圆弧
    for (const a of spec.arcs) {
        const center = resolveCircleCenter(a, pointMap);
        if (!center) continue;
        const r = resolveCircleRadius(a, center, pointMap);
        if (!r) continue;
        const d = buildArcPathD(center.x, center.y, r, a.startAngle, a.endAngle);
        if (!d) continue;
        const dash = a.style === 'dashed' ? ' stroke-dasharray="5,4"' : '';
        elements.push(
            `<path d="${d}" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round"${dash}/>`
        );
    }

    // 2.5 自由曲线
    for (const cv of spec.curves ?? []) {
        const d = buildCurvePathD(cv);
        if (!d) continue;
        const dash = cv.style === 'dashed' ? ' stroke-dasharray="5,4"' : '';
        const sw = cv.strokeWidth && cv.strokeWidth > 0 ? roundCoord(cv.strokeWidth) : 2;
        const marker = cv.arrow ? ' marker-end="url(#fig-arrow)"' : '';
        if (cv.arrow) needsArrowMarker = true;
        elements.push(
            `<path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="round"${dash}${marker}/>`
        );
    }

    // 3. 线段
    for (const seg of spec.segments) {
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
    for (const pt of spec.points) {
        if (pt.showDot) {
            elements.push(
                `<circle cx="${roundCoord(pt.x)}" cy="${roundCoord(pt.y)}" r="2.8" fill="#000000"/>`
            );
        }
        const displayLabel = pt.label !== undefined ? pt.label : pt.id;
        if (displayLabel.trim()) {
            const offset = computeAutoPointLabelOffset(pt, pointMap, spec.segments);
            const tx = roundCoord(Math.max(10, Math.min(width - 10, pt.x + offset.dx)));
            const ty = roundCoord(Math.max(14, Math.min(height - 6, pt.y + offset.dy)));
            elements.push(
                `<text x="${tx}" y="${ty}" font-family="sans-serif" font-size="14" font-weight="bold" text-anchor="middle" fill="#000000">${escapeXml(displayLabel.trim())}</text>`
            );
        }
    }

    // 5. 自由文本标注
    for (const lbl of spec.labels) {
        const text = lbl.text.trim();
        if (!text) continue;
        const fontSize = lbl.fontSize && lbl.fontSize > 0 ? roundCoord(lbl.fontSize) : 14;
        const anchor = lbl.anchor || 'middle';
        elements.push(
            `<text x="${roundCoord(lbl.x)}" y="${roundCoord(lbl.y)}" font-family="sans-serif" font-size="${fontSize}" text-anchor="${anchor}" fill="#000000">${escapeXml(text)}</text>`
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

    const vbMatch = svg.match(/viewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch) {
        const nums = parseNumberList(vbMatch[1]);
        if (nums.length >= 4 && nums[2] > 0 && nums[3] > 0) {
            minX = nums[0];
            minY = nums[1];
            width = clampSize(nums[2], DEFAULT_FIGURE_WIDTH);
            height = clampSize(nums[3], DEFAULT_FIGURE_HEIGHT);
        }
    } else {
        const svgTagMatch = svg.match(/<svg([^>]*)>/i);
        if (svgTagMatch) {
            const w = toFiniteNumber(getAttr(svgTagMatch[1], 'width'));
            const h = toFiniteNumber(getAttr(svgTagMatch[1], 'height'));
            if (w && h) {
                width = clampSize(w, DEFAULT_FIGURE_WIDTH);
                height = clampSize(h, DEFAULT_FIGURE_HEIGHT);
            }
        }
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

    const findOrAddPoint = (rawX: number, rawY: number, showDot?: boolean): string => {
        const x = normX(rawX);
        const y = normY(rawY);
        for (const existing of points) {
            if (Math.hypot(existing.x - x, existing.y - y) <= POINT_SNAP_DIST) {
                if (showDot) existing.showDot = true;
                return existing.id;
            }
        }
        const id = getNextPointId(points);
        const pt: FigurePoint = { id, x, y, label: '' };
        if (showDot) pt.showDot = true;
        points.push(pt);
        return id;
    };

    const addSegmentByCoords = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        style: 'solid' | 'dashed',
        arrow?: boolean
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
            segments.push(seg);
        }
    };

    // 去掉 <defs>...</defs> 避免 marker 内部 path 被误识别
    const bodySvg = svg.replace(/<defs\b[\s\S]*?<\/defs>/gi, '');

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
        addSegmentByCoords(x1, y1, x2, y2, style, arrow);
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
        for (let i = 0; i + 3 < nums.length; i += 2) {
            addSegmentByCoords(nums[i], nums[i + 1], nums[i + 2], nums[i + 3], style);
        }
        if (tag === 'polygon' && nums.length >= 6) {
            addSegmentByCoords(nums[nums.length - 2], nums[nums.length - 1], nums[0], nums[1], style);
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
        addSegmentByCoords(x, y, x + w, y, style);
        addSegmentByCoords(x + w, y, x + w, y + h, style);
        addSegmentByCoords(x + w, y + h, x, y + h, style);
        addSegmentByCoords(x, y + h, x, y, style);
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
        if (r <= 4.5 && fill && fill !== 'none' && (!stroke || stroke === 'none')) {
            findOrAddPoint(cx, cy, true);
            continue;
        }
        const style = getAttr(attrs, 'stroke-dasharray') ? 'dashed' : 'solid';
        const centerId = findOrAddPoint(cx, cy);
        circles.push({
            center: centerId,
            r: roundCoord(r),
            style,
            ...(fill && fill !== 'none' ? { fill: 'light' as const } : {}),
        });
    }

    // 5. <path>（解析 M / L / Z 折线、M ... A ... 圆弧与 Q / C 曲线）
    for (const m of bodySvg.matchAll(/<path\b([^>]*)\/?\s*>/gi)) {
        const attrs = m[1];
        const d = getAttr(attrs, 'd');
        if (!d) continue;
        const style = getAttr(attrs, 'stroke-dasharray') ? 'dashed' : 'solid';
        const arrow = Boolean(getAttr(attrs, 'marker-end'));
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
                    ...(arrow ? { arrow: true } : {}),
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
                    addSegmentByCoords(curX, curY, startX, startY, style);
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
                addSegmentByCoords(curX, curY, nx, ny, style, arrow);
                curX = nx;
                curY = ny;
            } else if (cmd === 'H' || cmd === 'h') {
                const x = nextNum();
                if (!Number.isFinite(x)) break;
                const nx = cmd === 'h' ? curX + x : x;
                addSegmentByCoords(curX, curY, nx, curY, style, arrow);
                curX = nx;
            } else if (cmd === 'V' || cmd === 'v') {
                const y = nextNum();
                if (!Number.isFinite(y)) break;
                const ny = cmd === 'v' ? curY + y : y;
                addSegmentByCoords(curX, curY, curX, ny, style, arrow);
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
                    ...(arrow ? { arrow: true } : {}),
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

        const isPointName = /^[A-Za-z][0-9'′]?$/.test(text);
        if (isPointName && !usedPointNames.has(text)) {
            let bestPt: FigurePoint | null = null;
            let bestDist = 28;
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
        labels.push({
            text,
            x,
            y,
            ...(fontSize && fontSize > 0 ? { fontSize: roundCoord(fontSize) } : {}),
            ...(anchor ? { anchor } : {}),
        });
    }

    if (
        points.length === 0 &&
        segments.length === 0 &&
        circles.length === 0 &&
        arcs.length === 0 &&
        curves.length === 0 &&
        labels.length === 0
    ) {
        return null;
    }

    return { width, height, points, segments, circles, arcs, curves, labels };
}
