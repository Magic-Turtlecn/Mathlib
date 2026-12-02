import { describe, expect, it } from 'vitest';
import {
    computeAutoPointLabelOffset,
    computePointAtLengthAndAngle,
    computeSegmentLengthAndAngle,
    createEmptyFigureSpec,
    getNextPointId,
    parseFigureSpec,
    parseSvgToFigureSpec,
    rotatePointToTargetAngle,
    serializeFigureSpecToSvg,
} from '@/lib/figure-spec';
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
});
