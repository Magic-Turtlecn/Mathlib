import { describe, expect, it } from 'vitest';
import {
    buildFunctionPlotFromFormula,
    buildParabolaCurvesInAxes,
    fitParabolaFromCanvasPoints,
    formatPolynomialExpression,
    mathPointToCanvas,
} from '@/lib/figure-function-plot';
import { createDefaultFigureAxes, serializeFigureSpecToSvg } from '@/lib/figure-spec';

describe('figure-function-plot 抛物线拟合与解析式绘图', () => {
    const axes = createDefaultFigureAxes(320, 240, 'full');
    // 默认 step=20, origin=(160,120), xMin=-7..7, yMin=-5..5

    it('能够根据 >=3 个坐标系点精确拟合 y = x² - 2x 并生成二次贝塞尔曲线与标注', () => {
        const pts = [
            mathPointToCanvas(0, 0, axes),
            mathPointToCanvas(1, -1, axes),
            mathPointToCanvas(2, 0, axes),
            mathPointToCanvas(3, 3, axes),
        ];

        const fit = fitParabolaFromCanvasPoints(pts, axes, 'solid');
        expect(fit.ok).toBe(true);
        if (!fit.ok) return;

        expect(fit.a).toBe(1);
        expect(fit.b).toBe(-2);
        expect(fit.c).toBe(0);
        expect(fit.isLinear).toBe(false);
        expect(fit.formulaText).toBe('y = x² - 2x');
        expect(fit.curves).toHaveLength(1);
        expect(fit.curves[0].mode).toBe('quadratic');
        expect(fit.curves[0].points).toHaveLength(3);
        expect(fit.suggestedLabel?.text).toBe('y = x² - 2x');

        // 验证二次贝塞尔控制点：对于 y = x² - 2x 在 y<=5 范围内，两端点 y 必等于 5
        const p0 = fit.curves[0].points[0];
        const p2 = fit.curves[0].points[2];
        expect(p0.y).toBeCloseTo(axes.originY - 5 * (axes.step ?? 20), 0);
        expect(p2.y).toBeCloseTo(axes.originY - 5 * (axes.step ?? 20), 0);

        // 验证可序列化为标准 SVG（包含 Q 指令）
        const svg = serializeFigureSpecToSvg({
            width: 320,
            height: 240,
            axes,
            points: [],
            segments: [],
            circles: [],
            arcs: [],
            curves: fit.curves,
            labels: fit.suggestedLabel ? [fit.suggestedLabel] : [],
        });
        expect(svg).toContain(' Q ');
        expect(svg).toContain('y = x² - 2x');
    });

    it('三点共线时自动退化为直线，点数不足或横坐标重复时返回明确失败原因', () => {
        const linearPts = [
            mathPointToCanvas(-1, -1, axes),
            mathPointToCanvas(0, 1, axes),
            mathPointToCanvas(2, 5, axes),
        ];
        const linearFit = fitParabolaFromCanvasPoints(linearPts, axes);
        expect(linearFit.ok).toBe(true);
        if (linearFit.ok) {
            expect(linearFit.isLinear).toBe(true);
            expect(linearFit.formulaText).toBe('y = 2x + 1');
            expect(linearFit.curves).toHaveLength(1);
            expect(linearFit.curves[0].points).toHaveLength(2);
        }

        const tooFew = fitParabolaFromCanvasPoints([mathPointToCanvas(0, 0, axes)], axes);
        expect(tooFew).toEqual({ ok: false, reason: 'need-3-points' });

        const dupX = fitParabolaFromCanvasPoints(
            [
                mathPointToCanvas(1, 0, axes),
                mathPointToCanvas(1, 2, axes),
                mathPointToCanvas(2, 3, axes),
            ],
            axes
        );
        expect(dupX).toEqual({ ok: false, reason: 'need-3-distinct-x' });
    });

    it('能够将顶点超出下界的抛物线正确裁剪为左右两支可见弧段', () => {
        // y = x² - 8 在 yMin=-5..5 时，顶点 (0,-8) 在下界之外，应拆为左右两支
        const curves = buildParabolaCurvesInAxes(1, 0, -8, axes, 'dashed');
        expect(curves).toHaveLength(2);
        expect(curves[0].mode).toBe('quadratic');
        expect(curves[0].style).toBe('dashed');
        expect(curves[1].mode).toBe('quadratic');
    });

    it('能够安全解析二次函数、一次函数、反比例函数及 abs 表达式并生成曲线', () => {
        const quad = buildFunctionPlotFromFormula('y = -(x - 1)^2 + 4', axes);
        expect(quad.ok).toBe(true);
        if (quad.ok) {
            expect(quad.kind).toBe('quadratic');
            expect(quad.formulaText).toBe('y = -x² + 2x + 3');
            expect(quad.curves).toHaveLength(1);
            expect(quad.curves[0].mode).toBe('quadratic');
        }

        const hyperbola = buildFunctionPlotFromFormula('y = 6/x', axes, 'solid');
        expect(hyperbola.ok).toBe(true);
        if (hyperbola.ok) {
            expect(hyperbola.kind).toBe('general');
            expect(hyperbola.curves).toHaveLength(2);
            expect(hyperbola.curves[0].mode).toBe('smooth');
            expect(hyperbola.curves[1].mode).toBe('smooth');
        }

        const absPlot = buildFunctionPlotFromFormula('abs(x - 1)', axes);
        expect(absPlot.ok).toBe(true);
        if (absPlot.ok) {
            expect(absPlot.curves.length).toBeGreaterThanOrEqual(1);
        }

        const invalid = buildFunctionPlotFromFormula('alert(1)', axes);
        expect(invalid.ok).toBe(false);
    });

    it('格式化常见多项式系数符合初中数学书写习惯', () => {
        expect(formatPolynomialExpression(1, -2, 0)).toBe('y = x² - 2x');
        expect(formatPolynomialExpression(-1, 0, 4)).toBe('y = -x² + 4');
        expect(formatPolynomialExpression(0, -1, 0)).toBe('y = -x');
        expect(formatPolynomialExpression(0, 0, -3)).toBe('y = -3');
    });
});
