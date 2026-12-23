import { describe, expect, it } from 'vitest';
import {
    computeAngleAnnotationFromSegments,
    computeAutoPointLabelOffset,
    computeAxesPrimitives,
    computePointAtLengthAndAngle,
    computeSegmentLengthAndAngle,
    createEmptyFigureSpec,
    getNextPointId,
    normalizeFigureSpecBounds,
    parseFigureSpec,
    parseSvgToFigureSpec,
    rotatePointToTargetAngle,
    scaleFigureSpec,
    serializeFigureSpecToSvg,
} from '@/lib/figure-spec';
import type { FigureSpec } from '@/lib/figure-spec';
import { buildSvgMathLabelPrimitives } from '@/lib/svg-math-label';
import { sanitizeFigureSvg } from '@/lib/figure-svg';
import { UNIVERSAL_AGENT_SYSTEM_PROMPT } from '@/lib/agent-prompt-template';

describe('figure-spec', () => {
    it('能够解析标准图结构并兼容常见字段别名', () => {
        const spec = parseFigureSpec({
            width: 320,
            height: 240,
            points: [
                { name: 'A', x: 160, y: 40 },
                { id: 'B', x: 60, y: 190, showDot: true },
                { id: 'C', x: 260, y: 190 },
                { id: 'O', x: 160, y: 140 },
            ],
            lines: [
                { from: 'A', to: 'B', style: 'solid' },
                { p1: 'B', p2: 'C', dashed: true },
                ['A', 'C'],
            ],
            circles: [{ center: 'O', through: 'B', style: 'dashed' }],
            arcs: [{ center: 'O', r: 30, startAngle: 0, endAngle: 90, style: 'solid' }],
            texts: [{ content: '30°', x: 120, y: 175 }],
        });

        expect(spec).not.toBeNull();
        expect(spec?.points).toHaveLength(4);
        expect(spec?.points[0].id).toBe('A');
        expect(spec?.points[1].showDot).toBe(true);
        expect(spec?.segments).toEqual([
            { from: 'A', to: 'B', style: 'solid' },
            { from: 'B', to: 'C', style: 'dashed' },
            { from: 'A', to: 'C', style: 'solid' },
        ]);
        expect(spec?.circles).toEqual([{ center: 'O', through: 'B', style: 'dashed' }]);
        expect(spec?.arcs).toEqual([{ center: 'O', r: 30, startAngle: 0, endAngle: 90, style: 'solid' }]);
        expect(spec?.labels).toEqual([{ text: '30°', x: 120, y: 175 }]);
    });

    it('空对象或没有任何图元时返回 null', () => {
        expect(parseFigureSpec(null)).toBeNull();
        expect(parseFigureSpec({})).toBeNull();
        expect(parseFigureSpec(createEmptyFigureSpec())).toBeNull();
    });

    it('能够将结构化图描述序列化为干净标准的 SVG，并正确转义特殊字符', () => {
        const spec = parseFigureSpec({
            width: 320,
            height: 240,
            points: [
                { id: 'A', x: 160, y: 40 },
                { id: 'B', x: 60, y: 190, showDot: true },
                { id: 'C', x: 260, y: 190 },
                { id: 'O', x: 160, y: 140, showDot: true },
            ],
            segments: [
                { from: 'A', to: 'B', style: 'solid' },
                { from: 'B', to: 'C', style: 'solid', arrow: true },
                { from: 'A', to: 'C', style: 'dashed' },
            ],
            circles: [{ center: 'O', r: 50, style: 'solid' }],
            arcs: [{ center: 'O', r: 25, startAngle: 0, endAngle: 90, style: 'dashed' }],
            labels: [{ text: 'x < 3 & y > 0', x: 160, y: 220 }],
        });

        const svg = serializeFigureSpecToSvg(spec);
        expect(svg).not.toBeNull();
        expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
        expect(svg).toContain('viewBox="0 0 320 240"');
        expect(svg).toContain('<line');
        expect(svg).toContain('stroke-dasharray="5,4"');
        expect(svg).toContain('marker-end="url(#fig-arrow)"');
        expect(svg).toContain('<circle cx="160" cy="140" r="50"');
        expect(svg).toContain('<path d="M 185 140 A 25 25 0 0 1 160 165"');
        expect(svg).toContain('x &lt; 3 &amp; y &gt; 0');
        expect(sanitizeFigureSvg(svg)).toBe(svg);
    });

    it('顶点标签自动避让算法将标签放在图形外侧', () => {
        const points = [
            { id: 'A', x: 160, y: 40 },
            { id: 'B', x: 60, y: 200 },
            { id: 'C', x: 260, y: 200 },
        ];
        const segments = [
            { from: 'A', to: 'B' },
            { from: 'B', to: 'C' },
            { from: 'A', to: 'C' },
        ];
        const map = new Map(points.map((p) => [p.id, p]));
        const offsetA = computeAutoPointLabelOffset(points[0], map, segments);
        const offsetB = computeAutoPointLabelOffset(points[1], map, segments);
        // 顶部顶点 A 应朝上方偏移，左下顶点 B 应朝左下偏移
        expect(offsetA.dy).toBeLessThan(0);
        expect(offsetB.dx).toBeLessThan(0);
        expect(offsetB.dy).toBeGreaterThan(0);
    });

    it('能够将标准 SVG 反向解析为可编辑的 FigureSpec（支持圆、圆弧、实虚线、点名与文本）', () => {
        const original = parseFigureSpec({
            width: 300,
            height: 220,
            points: [
                { id: 'A', x: 150, y: 40 },
                { id: 'B', x: 70, y: 170 },
                { id: 'C', x: 230, y: 170 },
            ],
            segments: [
                { from: 'A', to: 'B', style: 'solid' },
                { from: 'B', to: 'C', style: 'dashed' },
                { from: 'A', to: 'C', style: 'solid' },
            ],
            circles: [{ center: 'A', r: 30, style: 'solid' }],
            arcs: [{ center: 'B', r: 24, startAngle: 0, endAngle: 90, style: 'solid' }],
            labels: [{ text: '60°', x: 150, y: 150 }],
        });

        const svg = serializeFigureSpecToSvg(original);
        expect(svg).not.toBeNull();

        const roundTripped = parseSvgToFigureSpec(svg);
        expect(roundTripped).not.toBeNull();
        expect(roundTripped?.width).toBe(300);
        expect(roundTripped?.height).toBe(220);
        expect(roundTripped?.segments).toHaveLength(3);
        expect(roundTripped?.segments.some((s) => s.style === 'dashed')).toBe(true);
        expect(roundTripped?.circles).toHaveLength(1);
        expect(roundTripped?.circles[0].r).toBe(30);
        expect(roundTripped?.arcs).toHaveLength(1);
        expect(roundTripped?.arcs[0].r).toBe(24);
        expect(roundTripped?.points.some((p) => p.id === 'A')).toBe(true);
        expect(roundTripped?.labels.some((l) => l.text === '60°')).toBe(true);
    });

    it('getNextPointId 跳过已有字母生成不重复点名', () => {
        expect(getNextPointId([])).toBe('A');
        expect(getNextPointId([{ id: 'A', x: 0, y: 0 }, { id: 'C', x: 1, y: 1 }])).toBe('B');
    });

    it('通用 Agent 提示词引导外部 AI 为 2D 平面图输出结构化 figureSpec', () => {
        expect(UNIVERSAL_AGENT_SYSTEM_PROMPT).toContain('"figureSpec"');
        expect(UNIVERSAL_AGENT_SYSTEM_PROMPT).toContain('points');
        expect(UNIVERSAL_AGENT_SYSTEM_PROMPT).toContain('segments');
        expect(UNIVERSAL_AGENT_SYSTEM_PROMPT).toContain('circles');
        expect(UNIVERSAL_AGENT_SYSTEM_PROMPT).toContain('arcs');
        expect(UNIVERSAL_AGENT_SYSTEM_PROMPT).toContain('curves');
        expect(UNIVERSAL_AGENT_SYSTEM_PROMPT).toContain('labels');
    });

    it('支持平滑曲线与二次贝塞尔曲线的解析、序列化及 SVG 往返反解', () => {
        const spec = parseFigureSpec({
            width: 320,
            height: 240,
            curves: [
                {
                    points: [
                        { x: 60, y: 180 },
                        { x: 160, y: 40 },
                        { x: 260, y: 180 },
                    ],
                    mode: 'smooth',
                    style: 'solid',
                },
                {
                    points: [
                        [40, 160],
                        [160, 20],
                        [280, 160],
                    ],
                    mode: 'quadratic',
                    style: 'dashed',
                    arrow: true,
                },
            ],
        });

        expect(spec?.curves).toHaveLength(2);
        const svg = serializeFigureSpecToSvg(spec);
        expect(svg).toContain('C ');
        expect(svg).toContain('Q 160 20 280 160');
        expect(svg).toContain('stroke-dasharray="5,4"');

        const roundTripped = parseSvgToFigureSpec(svg);
        expect(roundTripped?.curves).toHaveLength(2);
        expect(roundTripped?.curves?.[0].points).toHaveLength(3);
        expect(roundTripped?.curves?.[1].mode).toBe('quadratic');
        expect(roundTripped?.curves?.[1].style).toBe('dashed');
    });

    it('能够根据长度和角度计算线段端点，并围绕顶点旋转设定精确夹角', () => {
        const origin = { x: 100, y: 200 };
        const end = computePointAtLengthAndAngle(origin, 100, 60);
        expect(end.x).toBeCloseTo(150, 0);
        expect(end.y).toBeCloseTo(200 - 86.6, 0);

        const metrics = computeSegmentLengthAndAngle(origin, end);
        expect(metrics.length).toBeCloseTo(100, 0);
        expect(metrics.angleDeg).toBeCloseTo(60, 0);

        // 顶点 B(100, 200)，基准 C(200, 200)，将 A(100, 100) 旋转至 ∠CBA = 30°（逆时针）
        const rotated = rotatePointToTargetAngle(
            { x: 100, y: 200 },
            { x: 200, y: 200 },
            { x: 100, y: 100 },
            30,
            { direction: 'ccw' }
        );
        expect(rotated).not.toBeNull();
        expect(rotated!.point.x).toBeCloseTo(186.6, 0);
        expect(rotated!.point.y).toBeCloseTo(150, 0);
        const delta = ((rotated!.arcEndAngle - rotated!.arcStartAngle) % 360 + 360) % 360;
        expect(delta).toBeCloseTo(30, 0);
    });

    it('支持平面直角坐标系与直角标记的序列化及 SVG 往返反解', () => {
        const spec = parseFigureSpec({
            width: 320,
            height: 240,
            axes: {
                originX: 160,
                originY: 120,
                step: 20,
                xMin: -5,
                xMax: 5,
                yMin: -4,
                yMax: 4,
                showTicks: true,
                showTickLabels: true,
                showGrid: true,
            },
            points: [
                { id: 'A', x: 160, y: 80 },
                { id: 'B', x: 160, y: 120 },
                { id: 'C', x: 200, y: 120 },
            ],
            segments: [
                { from: 'A', to: 'B', style: 'solid' },
                { from: 'B', to: 'C', style: 'solid' },
            ],
            arcs: [
                { center: 'B', r: 10, startAngle: 270, endAngle: 360, rightAngle: true },
            ],
        });

        expect(spec?.axes).toBeTruthy();
        const svg = serializeFigureSpecToSvg(spec);
        expect(svg).toContain('id="fig-axes"');
        expect(svg).toContain('data-right-angle="1"');

        const roundTripped = parseSvgToFigureSpec(svg);
        expect(roundTripped?.axes).toMatchObject({
            originX: 160,
            originY: 120,
            xMin: -5,
            xMax: 5,
            yMin: -4,
            yMax: 4,
        });
        expect(roundTripped?.arcs.some((a) => a.rightAngle === true)).toBe(true);
        // 坐标系刻度不会污染顶点列表
        expect(roundTripped?.points.length).toBeLessThanOrEqual(4);
    });

    it('点击两条线段自动识别直角、夹角、交叉线象限及平行错误', () => {
        const points = [
            { id: 'A', x: 100, y: 40 },
            { id: 'B', x: 100, y: 140 },
            { id: 'C', x: 200, y: 140 },
            { id: 'D', x: 100 + 100 * Math.cos(Math.PI / 3), y: 140 - 100 * Math.sin(Math.PI / 3) },
        ];
        const pointMap = new Map(points.map((p) => [p.id, p]));

        // 1. 垂直线段 AB 与 BC 自动标注直角 ┐ 与 "90°" 文本
        const rightRes = computeAngleAnnotationFromSegments(
            { from: 'A', to: 'B', style: 'solid' },
            { from: 'B', to: 'C', style: 'solid' },
            pointMap,
            { existingPoints: points }
        );
        expect(rightRes.ok).toBe(true);
        if (rightRes.ok) {
            expect(rightRes.isRightAngle).toBe(true);
            expect(rightRes.arc.rightAngle).toBe(true);
            expect(rightRes.arc.center).toBe('B');
            expect(rightRes.label?.text).toBe('90°');
        }

        // 2. 60° 夹角 BD 与 BC 自动标注圆弧与 "60°" 文本
        const acuteRes = computeAngleAnnotationFromSegments(
            { from: 'B', to: 'D', style: 'solid' },
            { from: 'B', to: 'C', style: 'solid' },
            pointMap,
            { existingPoints: points }
        );
        expect(acuteRes.ok).toBe(true);
        if (acuteRes.ok) {
            expect(acuteRes.isRightAngle).toBe(false);
            expect(acuteRes.angleDeg).toBeCloseTo(60, 0);
            expect(acuteRes.arc.rightAngle).toBe(false);
            expect(acuteRes.label?.text).toBe('60°');
        }

        // 3. 交叉线（无共享顶点）按点击象限自动标注
        const crossPts = [
            { id: 'P', x: 80, y: 120 },
            { id: 'Q', x: 200, y: 120 },
            { id: 'M', x: 140, y: 60 },
            { id: 'N', x: 140, y: 180 },
        ];
        const crossMap = new Map(crossPts.map((p) => [p.id, p]));
        const crossRes = computeAngleAnnotationFromSegments(
            { from: 'P', to: 'Q', style: 'solid' },
            { from: 'M', to: 'N', style: 'solid' },
            crossMap,
            {
                clickA: { x: 180, y: 120 },
                clickB: { x: 140, y: 80 },
                existingPoints: crossPts,
            }
        );
        expect(crossRes.ok).toBe(true);
        if (crossRes.ok) {
            expect(crossRes.isRightAngle).toBe(true);
            expect(crossRes.arc.cx).toBe(140);
            expect(crossRes.arc.cy).toBe(120);
            expect(crossRes.arc.startAngle).toBe(270);
            expect(crossRes.arc.endAngle).toBe(0);
        }

        // 4. 平行线段返回 parallel
        const parallelPts = [
            { id: 'A', x: 40, y: 60 },
            { id: 'B', x: 180, y: 60 },
            { id: 'C', x: 40, y: 120 },
            { id: 'D', x: 180, y: 120 },
        ];
        const parallelRes = computeAngleAnnotationFromSegments(
            { from: 'A', to: 'B', style: 'solid' },
            { from: 'C', to: 'D', style: 'solid' },
            new Map(parallelPts.map((p) => [p.id, p]))
        );
        expect(parallelRes).toEqual({ ok: false, reason: 'parallel' });
    });

    it('支持可见扩展区域的负坐标与超界图形自动规范化到标准配图尺度及紧贴内容裁切', () => {
        // 1. 在大画布负坐标区与超出 320x240 右下扩展区绘制的大三角形 + 圆
        const expandedSpec: FigureSpec = {
            width: 320,
            height: 240,
            points: [
                { id: 'A', x: -120, y: -40 },
                { id: 'B', x: -120, y: 310 },
                { id: 'C', x: 520, y: 310 },
            ],
            segments: [
                { from: 'A', to: 'B', style: 'solid' },
                { from: 'B', to: 'C', style: 'solid' },
                { from: 'A', to: 'C', style: 'solid' },
            ],
            circles: [{ center: 'B', r: 40, style: 'solid' }],
            arcs: [],
            curves: [],
            labels: [],
        };

        // 默认 rescale=true：等比缩放到与题干协调的标准配图尺度（不再因画布过大导致文字线宽缩成蚂蚁）
        const normalized = normalizeFigureSpecBounds(expandedSpec);
        expect(normalized.width).toBeGreaterThanOrEqual(300);
        expect(normalized.width).toBeLessThanOrEqual(440);
        expect(normalized.height).toBeLessThanOrEqual(320);
        expect(normalized.points.every((p) => p.x >= 20 && p.y >= 20)).toBe(true);
        expect(normalized.circles[0].r).toBeLessThan(40);
        expect(normalized.circles[0].r).toBeGreaterThan(15);

        // rescale=false：仅扩展/平移画布边界而不缩放坐标
        const rawExpanded = normalizeFigureSpecBounds(expandedSpec, { rescale: false });
        expect(rawExpanded.width).toBeGreaterThan(640);
        expect(rawExpanded.circles[0].r).toBe(40);

        const svg = serializeFigureSpecToSvg(expandedSpec);
        expect(svg).not.toBeNull();
        expect(svg).toContain(`viewBox="0 0 ${normalized.width} ${normalized.height}"`);
        const roundTripped = parseSvgToFigureSpec(svg);
        expect(roundTripped?.points.length).toBeGreaterThanOrEqual(3);
        expect(roundTripped?.circles).toHaveLength(1);

        // 2. tight: true 模式能移除多余空白并将过小图形适度放大到标准配图尺度
        const sparseSpec: FigureSpec = {
            width: 800,
            height: 600,
            points: [
                { id: 'P', x: 350, y: 260 },
                { id: 'Q', x: 450, y: 340 },
            ],
            segments: [{ from: 'P', to: 'Q', style: 'solid' }],
            circles: [],
            arcs: [],
            curves: [],
            labels: [],
        };
        const tight = normalizeFigureSpecBounds(sparseSpec, { tight: true, padding: 24 });
        expect(tight.width).toBeGreaterThanOrEqual(240);
        expect(tight.width).toBeLessThan(340);
        expect(tight.points[0].x).toBeLessThan(80);
    });

    it('坐标轴刻度线只向 x 轴上方与 y 轴右方延伸，不穿过坐标轴', () => {
        const prim = computeAxesPrimitives(
            {
                originX: 160,
                originY: 120,
                step: 20,
                xMin: -4,
                xMax: 4,
                yMin: -3,
                yMax: 3,
                showTicks: true,
                showTickLabels: true,
            },
            320,
            240
        );
        const xTicks = prim.ticks.filter((t) => t.x1 === t.x2);
        const yTicks = prim.ticks.filter((t) => t.y1 === t.y2);
        expect(xTicks.length).toBeGreaterThan(0);
        expect(yTicks.length).toBeGreaterThan(0);
        for (const t of xTicks) {
            expect(t.y1).toBeLessThan(120);
            expect(t.y2).toBe(120);
        }
        for (const t of yTicks) {
            expect(t.x1).toBe(160);
            expect(t.x2).toBeGreaterThan(160);
        }
    });

    it('支持圆/弧线宽序列化往返，以及 scaleFigureSpec 整体按比例缩放图形', () => {
        const spec = parseFigureSpec({
            width: 240,
            height: 180,
            axes: {
                originX: 120,
                originY: 90,
                step: 20,
                xMin: -3,
                xMax: 3,
                yMin: -2,
                yMax: 2,
            },
            points: [
                { id: 'O', x: 120, y: 90 },
                { id: 'A', x: 180, y: 90 },
            ],
            segments: [{ from: 'O', to: 'A', style: 'solid', strokeWidth: 3.5 }],
            circles: [{ center: 'O', r: 40, style: 'solid', strokeWidth: 3 }],
            arcs: [{ center: 'O', r: 20, startAngle: 0, endAngle: 90, strokeWidth: 2.5 }],
            labels: [{ text: 'R', x: 150, y: 80, fontSize: 14 }],
        })!;

        const svg = serializeFigureSpecToSvg(spec)!;
        expect(svg).toContain('stroke-width="3"');
        expect(svg).toContain('stroke-width="2.5"');
        const roundTripped = parseSvgToFigureSpec(svg)!;
        expect(roundTripped.segments[0].strokeWidth).toBe(3.5);
        expect(roundTripped.circles[0].strokeWidth).toBe(3);
        expect(roundTripped.arcs[0].strokeWidth).toBe(2.5);

        const scaled = scaleFigureSpec(spec, 1.5);
        expect(scaled.width).toBe(360);
        expect(scaled.height).toBe(270);
        expect(scaled.points[1]).toEqual({ id: 'A', x: 270, y: 135 });
        expect(scaled.circles[0].r).toBe(60);
        expect(scaled.axes?.step).toBe(30);
        expect(scaled.labels[0].fontSize).toBe(21);
    });

    it('支持曲线与方程标注的 groupId 随 SVG 序列化与反解保留', () => {
        const spec = parseFigureSpec({
            width: 320,
            height: 240,
            curves: [
                {
                    points: [
                        { x: 60, y: 180 },
                        { x: 160, y: 60 },
                        { x: 260, y: 180 },
                    ],
                    mode: 'quadratic',
                    style: 'solid',
                    groupId: 'eq-p1',
                    formula: 'y = x^2',
                },
            ],
            labels: [{ text: 'y = x²', x: 250, y: 170, groupId: 'eq-p1' }],
        })!;

        const svg = serializeFigureSpecToSvg(spec)!;
        expect(svg).toContain('data-curve-group="eq-p1"');
        expect(svg).toContain('data-curve-formula="y = x^2"');
        const roundTripped = parseSvgToFigureSpec(svg)!;
        expect(roundTripped.curves?.[0].groupId).toBe('eq-p1');
        expect(roundTripped.curves?.[0].formula).toBe('y = x^2');
        expect(roundTripped.labels[0].groupId).toBe('eq-p1');
    });

    it('支持点的圆点大小 dotRadius 序列化与 SVG 往返反解', () => {
        const spec = parseFigureSpec({
            width: 320,
            height: 240,
            points: [
                { id: 'A', x: 100, y: 120, showDot: true, dotRadius: 1.5 },
                { id: 'B', x: 200, y: 120, showDot: true, dotRadius: 4.5 },
            ],
        })!;
        expect(spec.points[0].dotRadius).toBe(1.5);
        expect(spec.points[1].dotRadius).toBe(4.5);

        const svg = serializeFigureSpecToSvg(spec)!;
        expect(svg).toContain('r="1.5"');
        expect(svg).toContain('r="4.5"');

        const roundTripped = parseSvgToFigureSpec(svg)!;
        expect(roundTripped.points[0].dotRadius).toBe(1.5);
        expect(roundTripped.points[1].dotRadius).toBe(4.5);
    });

    it('根号文本标注在序列化 SVG 中生成顶部横线包裹根号内元素，并支持往返反解', () => {
        const prim = buildSvgMathLabelPrimitives({
            text: '2√(x + 1)',
            x: 160,
            y: 120,
            fontSize: 14,
            anchor: 'middle',
        });
        expect(prim).not.toBeNull();
        expect(prim?.paths).toHaveLength(1);
        expect(prim?.texts.map((t) => t.text)).toEqual(['2', 'x + 1']);

        const latexPrim = buildSvgMathLabelPrimitives({
            text: '$\\sqrt{x^2 + 1}$',
            x: 160,
            y: 120,
        });
        expect(latexPrim).not.toBeNull();
        expect(latexPrim?.paths).toHaveLength(1);
        expect(latexPrim?.texts.map((t) => t.text)).toEqual(['x^2 + 1']);

        const spec = parseFigureSpec({
            width: 320,
            height: 240,
            labels: [
                { text: '√(x + 1)', x: 160, y: 120 },
                { text: '³√8', x: 80, y: 60 },
            ],
        })!;

        const svg = serializeFigureSpecToSvg(spec)!;
        expect(svg).toContain('data-label-text="√(x + 1)"');
        expect(svg).toContain('<path d="M ');
        expect(svg).toContain('>x + 1</text>');
        expect(svg).not.toContain('>(x + 1)</text>');
        expect(svg).toContain('data-label-text="³√8"');

        const roundTripped = parseSvgToFigureSpec(svg)!;
        expect(roundTripped.segments).toHaveLength(0);
        expect(roundTripped.labels.map((l) => l.text)).toEqual(['√(x + 1)', '³√8']);
    });
});
