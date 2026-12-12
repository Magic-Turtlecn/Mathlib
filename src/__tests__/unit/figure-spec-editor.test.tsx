import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clientPointToSvgCoords } from '@/components/figure-editor/figure-canvas';
import { computeSmartSnap } from '@/components/figure-editor/figure-snap';
import { FigureEditorDialog } from '@/components/figure-editor/figure-editor-dialog';
import { FigureSpecEditor } from '@/components/figure-editor/figure-spec-editor';
import { removeSelectionFromSpec } from '@/components/figure-editor/figure-spec-mutations';
import type { FigureSpec } from '@/lib/figure-spec';

let container: HTMLDivElement;
let root: Root;

const initialSpec: FigureSpec = {
    width: 320,
    height: 240,
    points: [
        { id: 'A', x: 160, y: 40 },
        { id: 'B', x: 70, y: 190 },
        { id: 'C', x: 250, y: 190 },
    ],
    segments: [
        { from: 'A', to: 'B', style: 'solid' },
        { from: 'B', to: 'C', style: 'solid' },
    ],
    circles: [],
    arcs: [],
    curves: [],
    labels: [{ text: '30°', x: 210, y: 175 }],
};

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

describe('FigureCanvas 精准坐标映射与网格交叉点吸附', () => {
    it('存在宽高比留白时仍精确映射到 viewBox 坐标，且吸附开关可独立控制', () => {
        const fakeSvg = {
            getBoundingClientRect: () => ({
                left: 100,
                top: 50,
                width: 480,
                height: 300,
                right: 580,
                bottom: 350,
                x: 100,
                y: 50,
                toJSON: () => ({}),
            }),
        } as unknown as SVGSVGElement;

        const exactCenter = clientPointToSvgCoords(fakeSvg, 340, 200, 320, 240, { snapToGrid: false });
        expect(exactCenter).toEqual({ x: 160, y: 120 });

        const clientX = 100 + 40 + 167 * 1.25;
        const clientY = 50 + 128 * 1.25;
        const freeCoord = clientPointToSvgCoords(fakeSvg, clientX, clientY, 320, 240, { snapToGrid: false });
        expect(freeCoord).toEqual({ x: 167, y: 128 });

        const snappedCoord = clientPointToSvgCoords(fakeSvg, clientX, clientY, 320, 240, {
            snapToGrid: true,
            gridStep: 20,
        });
        expect(snappedCoord).toEqual({ x: 160, y: 120 });
    });

    it('全视口铺满模式（含负坐标偏移与超出原画布范围）可精确映射到任意可见位置而不被截断', () => {
        const fakeFullscreenSvg = {
            getAttribute: (name: string) => {
                if (name === 'viewBox') return '-200 -80 1000 500';
                if (name === 'preserveAspectRatio') return 'none';
                return null;
            },
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                width: 1000,
                height: 500,
                right: 1000,
                bottom: 500,
                x: 0,
                y: 0,
                toJSON: () => ({}),
            }),
        } as unknown as SVGSVGElement;

        // 左上角区域应映射为负坐标 (-150, -30)
        expect(clientPointToSvgCoords(fakeFullscreenSvg, 50, 50, 1000, 500)).toEqual({
            x: -150,
            y: -30,
        });
        // 右下角区域应映射为超出 320x240 的坐标 (750, 390)
        expect(clientPointToSvgCoords(fakeFullscreenSvg, 950, 470, 1000, 500)).toEqual({
            x: 750,
            y: 390,
        });

        // 智能吸附在负坐标和扩展区同样生效，不再被钳死在 [0, 320]x[0, 240]
        const emptyMap = new Map();
        const negGridSnap = computeSmartSnap(
            { x: -143, y: -38 },
            { width: 320, height: 240, points: [], segments: [], circles: [], arcs: [], labels: [] },
            emptyMap,
            { snapToGrid: true, gridStep: 20 }
        );
        expect(negGridSnap).toEqual({ x: -140, y: -40, kind: 'grid' });

        const wideHorizSnap = computeSmartSnap(
            { x: 650, y: 318 },
            { width: 320, height: 240, points: [], segments: [], circles: [], arcs: [], labels: [] },
            emptyMap,
            {
                snapToGrid: true,
                gridStep: 20,
                originPoint: { x: 450, y: 316 },
            }
        );
        expect(wideHorizSnap.kind).toBe('horizontal');
        expect(wideHorizSnap.x).toBe(660);
        expect(wideHorizSnap.y).toBe(316);
    });
});

describe('FigureSpecEditor 与 FigureEditorDialog', () => {
    it('已移除右侧复杂列表面板，网格与网格吸附默认关闭，支持全屏放大及最高 500% 缩放', async () => {
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(initialSpec);
            return <FigureSpecEditor value={spec} onChange={setSpec} />;
        };
        await act(async () => {
            root.render(<Controlled />);
        });

        // 确认不再渲染旧的右侧多 Tab 复杂面板按钮
        expect(container.textContent).not.toContain('按长度/角度画线');
        expect(container.textContent).not.toContain('设定夹角');
        expect(container.querySelectorAll('[role="tab"]')).toHaveLength(0);
        // 网格与网格吸附默认关闭
        expect(container.querySelectorAll('line[stroke="#cbd5e1"]')).toHaveLength(0);
        expect(container.textContent).toContain('网格吸附: 关');

        // 切换网格吸附开关（开启后联动显示网格）
        const snapBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('网格吸附: 关')
        );
        await act(async () => {
            snapBtn?.click();
        });
        expect(container.textContent).toContain('网格吸附: 开');
        expect(container.querySelectorAll('line[stroke="#cbd5e1"]').length).toBeGreaterThan(0);

        await act(async () => {
            snapBtn?.click();
        });
        expect(container.textContent).toContain('网格吸附: 关');

        // 点击放大倍率按钮可循环放大至 500%
        const zoomPctBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('100%')
        );
        expect(zoomPctBtn).toBeTruthy();
        for (const expectedPct of ['150%', '200%', '300%', '400%', '500%']) {
            await act(async () => {
                zoomPctBtn?.click();
            });
            expect(container.textContent).toContain(expectedPct);
        }

        // 点击全屏放大按钮打开全屏编辑视口
        const fsBtn = container.querySelector('button[aria-label="全屏放大"]') as HTMLButtonElement;
        expect(fsBtn).toBeTruthy();
        await act(async () => {
            fsBtn.click();
        });
        const exitFsBtn = document.body.querySelector('button[aria-label="退出全屏"]') as HTMLButtonElement;
        expect(exitFsBtn).toBeTruthy();
        await act(async () => {
            exitFsBtn.click();
        });
        expect(document.body.querySelector('button[aria-label="退出全屏"]')).toBeNull();
    });

    it('支持双击画布内顶点、线段和文本修改参数，并在弹窗内插入数学符号后保存为 SVG', async () => {
        const onSave = vi.fn();
        const Wrapper = () => (
            <FigureEditorDialog
                open={true}
                onOpenChange={vi.fn()}
                initialSpec={initialSpec}
                onSave={onSave}
            />
        );

        await act(async () => {
            root.render(<Wrapper />);
        });

        // 1. 双击顶点 A 的交互热区 -> 修改点名为 T
        const pointHit = document.body.querySelector('[data-figure-hit="point-0"]') as SVGElement;
        expect(pointHit).toBeTruthy();
        await act(async () => {
            pointHit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        });
        const pointNameInput = document.body.querySelector('input[aria-label="编辑点名称"]') as HTMLInputElement;
        expect(pointNameInput).toBeTruthy();
        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
            setter?.call(pointNameInput, 'T');
            pointNameInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        const doneBtn1 = Array.from(document.body.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === '完成'
        );
        await act(async () => {
            doneBtn1?.click();
        });

        // 2. 双击第 1 条线段 -> 切换为虚线
        const segHit = document.body.querySelector('[data-figure-hit="segment-0"]') as SVGElement;
        expect(segHit).toBeTruthy();
        await act(async () => {
            segHit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        });
        const solidBtn = Array.from(document.body.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === '实线'
        );
        expect(solidBtn).toBeTruthy();
        await act(async () => {
            solidBtn?.click();
        });
        const doneBtn2 = Array.from(document.body.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === '完成'
        );
        await act(async () => {
            doneBtn2?.click();
        });

        // 3. 双击文本标注 -> 展开数学符号工具插入 √3
        const labelHit = document.body.querySelector('[data-figure-hit="label-0"]') as SVGElement;
        expect(labelHit).toBeTruthy();
        await act(async () => {
            labelHit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        });
        const symbolToggleBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('插入数学符号')
        );
        expect(symbolToggleBtn).toBeTruthy();
        await act(async () => {
            symbolToggleBtn?.click();
        });
        const convertBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('转换并插入')
        );
        expect(convertBtn).toBeTruthy();
        await act(async () => {
            convertBtn?.click();
        });
        const doneBtn3 = Array.from(document.body.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === '完成'
        );
        await act(async () => {
            doneBtn3?.click();
        });

        // 4. 保存并验证点名同步、线段虚线与符号文本
        const saveBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('保存并生成 SVG')
        );
        await act(async () => {
            saveBtn?.click();
        });

        expect(onSave).toHaveBeenCalledTimes(1);
        const savedArg = onSave.mock.calls[0][0];
        expect(savedArg.figureSpec?.points[0].id).toBe('T');
        expect(savedArg.figureSpec?.segments[0].from).toBe('T');
        expect(savedArg.figureSpec?.segments[0].style).toBe('dashed');
        expect(savedArg.figureSvg).toContain('stroke-dasharray="5,4"');
        expect(savedArg.figureSvg).toContain('√3');
    });

    it('点击「标角/直角」工具并依次点击两条线时，自动标注直角或夹角度数', async () => {
        const rightTriSpec: FigureSpec = {
            width: 320,
            height: 240,
            points: [
                { id: 'A', x: 80, y: 60 },
                { id: 'B', x: 80, y: 180 },
                { id: 'C', x: 200, y: 180 },
            ],
            segments: [
                { from: 'A', to: 'B', style: 'solid' }, // 垂直
                { from: 'B', to: 'C', style: 'solid' }, // 水平，∠B = 90°
                { from: 'A', to: 'C', style: 'solid' }, // 斜边，∠C = 45°
            ],
            circles: [],
            arcs: [],
            curves: [],
            labels: [],
        };

        let latest = rightTriSpec;
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(rightTriSpec);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        const angleToolBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('标角/直角')
        );
        expect(angleToolBtn).toBeTruthy();
        await act(async () => {
            angleToolBtn?.click();
        });

        // 1. 点击 AB 与 BC（90°）-> 自动标注直角标记与 "90°" 文本
        const segAB = container.querySelector('[data-figure-hit="segment-0"]') as SVGElement;
        const segBC = container.querySelector('[data-figure-hit="segment-1"]') as SVGElement;
        await act(async () => {
            segAB.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        });
        await act(async () => {
            segBC.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        });

        expect(latest.arcs).toHaveLength(1);
        expect(latest.arcs[0].rightAngle).toBe(true);
        expect(latest.arcs[0].center).toBe('B');
        expect(latest.labels.some((l) => l.text === '90°')).toBe(true);

        // 2. 点击 BC 与 AC（45°）-> 自动标注圆弧与 "45°" 文本
        const segBC2 = container.querySelector('[data-figure-hit="segment-1"]') as SVGElement;
        const segAC = container.querySelector('[data-figure-hit="segment-2"]') as SVGElement;
        await act(async () => {
            segBC2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        });
        await act(async () => {
            segAC.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        });

        expect(latest.arcs).toHaveLength(2);
        expect(latest.arcs[1].rightAngle).toBe(false);
        expect(latest.arcs[1].center).toBe('C');
        expect(latest.labels.some((l) => l.text === '45°')).toBe(true);
    });

    it('支持几何垂足/水平/平行/垂直/短线保护吸附与工具栏插入坐标系', async () => {
        const pointMap = new Map(initialSpec.points.map((p) => [p.id, p]));
        const perpFoot = computeSmartSnap({ x: 156, y: 187 }, initialSpec, pointMap, {
            snapToGrid: true,
            gridStep: 20,
            excludePointId: 'A',
            originPoint: { x: 160, y: 40 },
        });
        expect(perpFoot.kind).toBe('perp-foot');
        expect(perpFoot.x).toBe(160);
        expect(perpFoot.y).toBe(190);

        const horizSnap = computeSmartSnap(
            { x: 223, y: 125 },
            initialSpec,
            pointMap,
            {
                snapToGrid: true,
                gridStep: 20,
                excludePointId: 'P0',
                originPoint: { x: 123, y: 121 },
            }
        );
        expect(horizSnap.kind).toBe('horizontal');
        expect(horizSnap.y).toBe(121);

        const abDx = 70 - 160;
        const abDy = 190 - 40;
        const parallelTarget = computeSmartSnap(
            { x: 200 + abDx * 0.5 + 1.5, y: 60 + abDy * 0.5 },
            initialSpec,
            pointMap,
            {
                snapToGrid: true,
                gridStep: 20,
                originPoint: { x: 200, y: 60 },
            }
        );
        expect(parallelTarget.kind).toBe('parallel-ray');

        const perpTarget = computeSmartSnap(
            { x: 200 + abDy * 0.4, y: 60 - abDx * 0.4 + 1.5 },
            initialSpec,
            pointMap,
            {
                snapToGrid: true,
                gridStep: 20,
                originPoint: { x: 200, y: 60 },
            }
        );
        expect(perpTarget.kind).toBe('perp-ray');

        const shortEnd = computeSmartSnap({ x: 165, y: 45 }, initialSpec, pointMap, {
            snapToGrid: true,
            gridStep: 20,
            excludePointId: 'A',
            originPoint: { x: 160, y: 40 },
        });
        expect(Math.hypot(shortEnd.x - 160, shortEnd.y - 40)).toBeGreaterThan(3.5);

        let latest = initialSpec;
        await act(async () => {
            root.render(
                <FigureSpecEditor
                    value={latest}
                    onChange={(next) => {
                        latest = next;
                    }}
                />
            );
        });

        expect(container.querySelectorAll('circle[stroke-dasharray="2,2"]')).toHaveLength(0);

        const axesToolBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('坐标系')
        );
        expect(axesToolBtn).toBeTruthy();
        await act(async () => {
            axesToolBtn?.click();
        });
        expect(latest.axes).toBeTruthy();
    });

    it('支持选择/移动模式下拖拽空白处移动画布、拖拽点字母位置，以及自由修改坐标系步长', async () => {
        let latest: FigureSpec = {
            ...initialSpec,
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
                showGrid: false,
            },
        };

        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(latest);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        const svgEl = container.querySelector('svg[viewBox="0 0 320 240"]') as SVGSVGElement;
        expect(svgEl).toBeTruthy();
        vi.spyOn(svgEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 320,
            height: 240,
            right: 320,
            bottom: 240,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        // 1. 在选择/移动模式下拖拽空白画布可移动画布，并可点击复位
        await act(async () => {
            svgEl.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 20, clientY: 20 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(
                new PointerEvent('pointermove', { bubbles: true, clientX: 50, clientY: 35 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        });
        expect(svgEl.style.transform).toBe('translate(30px, 15px)');

        const resetPanBtn = container.querySelector('button[aria-label="复位画布位置"]') as HTMLButtonElement;
        expect(resetPanBtn).toBeTruthy();
        await act(async () => {
            resetPanBtn.click();
        });
        expect(svgEl.style.transform).toBe('');

        // 2. 点击并拖拽点 A 对应的字母可移动该字母的位置
        const pointLabelA = container.querySelector('[data-figure-hit="point-label-0"]') as SVGTextElement;
        expect(pointLabelA).toBeTruthy();
        const beforeX = Number(pointLabelA.getAttribute('x'));
        const beforeY = Number(pointLabelA.getAttribute('y'));

        await act(async () => {
            pointLabelA.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: beforeX, clientY: beforeY })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(
                new PointerEvent('pointermove', { bubbles: true, clientX: beforeX + 24, clientY: beforeY + 18 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        });

        expect(latest.points[0].labelDx).toBeDefined();
        expect(latest.points[0].labelDy).toBeDefined();
        const afterLabelA = container.querySelector('[data-figure-hit="point-label-0"]') as SVGTextElement;
        expect(Number(afterLabelA.getAttribute('x'))).toBeCloseTo(beforeX + 24, 1);
        expect(Number(afterLabelA.getAttribute('y'))).toBeCloseTo(beforeY + 18, 1);

        // 3. 双击坐标系修改步长（输入 "3" -> "30"，不会被强制变成 80）
        const axesX = container.querySelector('[data-figure-hit="axes-x"]') as SVGElement;
        expect(axesX).toBeTruthy();
        await act(async () => {
            axesX.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        });

        const stepInput = document.body.querySelector('input[aria-label="坐标系步长"]') as HTMLInputElement;
        expect(stepInput).toBeTruthy();
        const setNativeValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;

        await act(async () => {
            setNativeValue?.call(stepInput, '3');
            stepInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(stepInput.value).toBe('3');

        await act(async () => {
            setNativeValue?.call(stepInput, '30');
            stepInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(stepInput.value).toBe('30');
        expect(latest.axes?.step).toBe(30);

        await act(async () => {
            setNativeValue?.call(stepInput, '15');
            stepInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(stepInput.value).toBe('15');
        expect(latest.axes?.step).toBe(15);
    });

    it('支持缩小至 25% 扩大视野及一键「适应图形」紧贴重算画布尺寸', async () => {
        const sparseSpec: FigureSpec = {
            width: 800,
            height: 600,
            points: [
                { id: 'A', x: 300, y: 200 },
                { id: 'B', x: 420, y: 300 },
            ],
            segments: [{ from: 'A', to: 'B', style: 'solid' }],
            circles: [],
            arcs: [],
            curves: [],
            labels: [],
        };

        let latest = sparseSpec;
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(sparseSpec);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        const zoomOutBtn = container.querySelector('button[aria-label="缩小画布"]') as HTMLButtonElement;
        expect(zoomOutBtn).toBeTruthy();
        expect(zoomOutBtn.disabled).toBe(false);

        for (const expected of ['75%', '50%', '25%']) {
            await act(async () => {
                zoomOutBtn.click();
            });
            expect(container.textContent).toContain(expected);
        }
        expect(zoomOutBtn.disabled).toBe(true);

        const fitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('适应图形')
        );
        expect(fitBtn).toBeTruthy();
        await act(async () => {
            fitBtn?.click();
        });
        expect(container.textContent).toContain('100%');
        expect(latest.width).toBeGreaterThanOrEqual(240);
        expect(latest.width).toBeLessThan(350);
        expect(latest.height).toBeLessThan(320);
    });

    it('支持在坐标系下切换「抛物线拟合」点选生成二次曲线与解析式标注，也支持「输入解析式」直接绘图', async () => {
        const emptySpec: FigureSpec = {
            width: 320,
            height: 240,
            axes: null,
            points: [],
            segments: [],
            circles: [],
            arcs: [],
            curves: [],
            labels: [],
        };

        let latest = emptySpec;
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(emptySpec);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        // 1. 选择「画曲线」并切换到「模式: 抛物线拟合」
        const curveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('画曲线')
        );
        expect(curveBtn).toBeTruthy();
        await act(async () => {
            curveBtn?.click();
        });

        const modeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('模式: 平滑曲线')
        );
        expect(modeBtn).toBeTruthy();
        await act(async () => {
            modeBtn?.click();
        });

        expect(container.textContent).toContain('模式: 抛物线拟合');
        // 自动添加默认坐标系并开启网格吸附
        expect(latest.axes).toBeTruthy();
        expect(container.textContent).toContain('网格吸附: 开');

        // 模拟在 SVG 上点击 (0,0)、(1,-1)、(2,0) 三个整数刻度点（origin=(160,120), step=20）
        const svgEl = container.querySelector('svg[viewBox="0 0 320 240"]') as SVGSVGElement;
        expect(svgEl).toBeTruthy();
        const originX = latest.axes!.originX;
        const originY = latest.axes!.originY;
        const step = latest.axes!.step ?? 20;

        vi.spyOn(svgEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 320,
            height: 240,
            right: 320,
            bottom: 240,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        const clickMathPoint = async (mx: number, my: number) => {
            const cx = originX + mx * step;
            const cy = originY - my * step;
            await act(async () => {
                svgEl.dispatchEvent(
                    new PointerEvent('pointerdown', {
                        bubbles: true,
                        button: 0,
                        clientX: cx,
                        clientY: cy,
                    })
                );
            });
        };

        await clickMathPoint(0, 0);
        await clickMathPoint(1, -1);
        await clickMathPoint(2, 0);

        expect(container.textContent).toContain('y = x² - 2x');
        const finishBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('完成拟合')
        );
        expect(finishBtn).toBeTruthy();
        await act(async () => {
            finishBtn?.click();
        });

        expect(latest.curves).toHaveLength(1);
        expect(latest.curves?.[0].mode).toBe('quadratic');
        expect(latest.labels.some((l) => l.text === 'y = x² - 2x')).toBe(true);

        // 2. 点击「输入解析式」弹窗生成反比例函数 y = 6/x
        const plotBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('输入解析式')
        );
        expect(plotBtn).toBeTruthy();
        await act(async () => {
            plotBtn?.click();
        });

        const formulaInput = document.body.querySelector('input[aria-label="函数解析式"]') as HTMLInputElement;
        expect(formulaInput).toBeTruthy();
        const setNativeValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        await act(async () => {
            setNativeValue?.call(formulaInput, 'y = 6/x');
            formulaInput.dispatchEvent(new Event('change', { bubbles: true }));
        });

        const submitPlotBtn = Array.from(document.body.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === '生成函数图像'
        );
        expect(submitPlotBtn).toBeTruthy();
        await act(async () => {
            submitPlotBtn?.click();
        });

        // y = 6/x 有两支，加上前面拟合的 1 条抛物线，共 3 条曲线
        expect(latest.curves).toHaveLength(3);
        expect(latest.labels.some((l) => l.text === 'y = 6/x')).toBe(true);

        // 3. 切换回「选择/移动」工具后删除拟合出的抛物线，对应的方程标注 y = x² - 2x 应同步被删除（保留 y = 6/x）
        const selectToolBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('选择/移动')
        );
        await act(async () => {
            selectToolBtn?.click();
        });
        const parabolaHit = container.querySelector('[data-figure-hit="curve-0"]') as SVGElement;
        expect(parabolaHit).toBeTruthy();
        await act(async () => {
            parabolaHit.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        });
        const deleteCurveBtn = container.querySelector('button[aria-label="删除选中元素"]') as HTMLButtonElement;
        expect(deleteCurveBtn).toBeTruthy();
        await act(async () => {
            deleteCurveBtn.click();
        });
        expect(latest.curves).toHaveLength(2);
        expect(latest.labels.some((l) => l.text === 'y = x² - 2x')).toBe(false);
        expect(latest.labels.some((l) => l.text === 'y = 6/x')).toBe(true);
    });

    it('存在坐标系时即使未开网格吸附也自动吸附整数刻度点；数值输入无增减箭头且支持输入 -8；支持拖拽轴端改变坐标范围', async () => {
        const axesSpec: FigureSpec = {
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
                showGrid: false,
                xLabel: 'x',
                yLabel: 'y',
                originLabel: 'O',
            },
            points: [],
            segments: [],
            circles: [],
            arcs: [],
            curves: [],
            labels: [],
        };

        // 1. snapToGrid=false 时仍自动吸附坐标系整数刻度交点，以及沿轴方向的水平线段端点
        const emptyMap = new Map();
        const tickSnap = computeSmartSnap(
            { x: 160 + 2 * 20 + 3, y: 120 - 3 * 20 - 2 },
            axesSpec,
            emptyMap,
            { snapToGrid: false, gridStep: 20 }
        );
        expect(tickSnap.kind).toBe('axes-grid');
        expect(tickSnap.x).toBe(200);
        expect(tickSnap.y).toBe(60);
        expect(tickSnap.label).toBe('坐标 (2, 3)');

        const horizTickSnap = computeSmartSnap(
            { x: 160 + 3 * 20 + 2, y: 121 },
            axesSpec,
            emptyMap,
            {
                snapToGrid: false,
                gridStep: 20,
                originPoint: { x: 160, y: 120 },
            }
        );
        expect(horizTickSnap.kind).toBe('horizontal');
        expect(horizTickSnap.x).toBe(220);
        expect(horizTickSnap.y).toBe(120);

        // 2. 渲染编辑器：无任何 type="number" 增减箭头框，且支持拖拽坐标系轴端修改范围
        let latest = axesSpec;
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(axesSpec);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        expect(container.querySelectorAll('input[type="number"]')).toHaveLength(0);

        const svgEl = container.querySelector('svg[viewBox="0 0 320 240"]') as SVGSVGElement;
        expect(svgEl).toBeTruthy();
        vi.spyOn(svgEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 320,
            height: 240,
            right: 320,
            bottom: 240,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        // 向左拖拽 xMin 手柄 40px（step=20 -> -2），xMin 从 -5 变为 -7（手柄本身视觉透明无圆圈）
        const originHandle = container.querySelector('[data-figure-hit="axes-origin"]') as SVGElement;
        expect(originHandle.getAttribute('fill')).toBe('transparent');
        expect(originHandle.getAttribute('stroke')).toBe('none');
        const xMinHandle = container.querySelector('[data-figure-hit="axes-xmin"]') as SVGElement;
        expect(xMinHandle).toBeTruthy();
        expect(xMinHandle.getAttribute('fill')).toBe('transparent');
        expect(xMinHandle.getAttribute('stroke')).toBe('none');
        await act(async () => {
            xMinHandle.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 48, clientY: 120 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(
                new PointerEvent('pointermove', { bubbles: true, clientX: 8, clientY: 120 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        });
        expect(latest.axes?.xMin).toBe(-7);

        // 向右拖拽 xMax 手柄 40px -> xMax 从 5 变为 7
        const xMaxHandle = container.querySelector('[data-figure-hit="axes-xmax"]') as SVGElement;
        expect(xMaxHandle).toBeTruthy();
        await act(async () => {
            xMaxHandle.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 274, clientY: 120 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(
                new PointerEvent('pointermove', { bubbles: true, clientX: 314, clientY: 120 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        });
        expect(latest.axes?.xMax).toBe(7);

        // 向上拖拽 yMax 手柄 40px -> yMax 从 4 变为 6
        const yMaxHandle = container.querySelector('[data-figure-hit="axes-ymax"]') as SVGElement;
        expect(yMaxHandle).toBeTruthy();
        await act(async () => {
            yMaxHandle.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 160, clientY: 26 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(
                new PointerEvent('pointermove', { bubbles: true, clientX: 160, clientY: -14 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        });
        expect(latest.axes?.yMax).toBe(6);

        // 3. 双击坐标轴打开参数弹窗：无任何 type="number" 输入框，且能清空并输入 "-8"
        const axesX = container.querySelector('[data-figure-hit="axes-x"]') as SVGElement;
        await act(async () => {
            axesX.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        });

        expect(document.body.querySelectorAll('input[type="number"]')).toHaveLength(0);
        const xMinInput = document.body.querySelector('input[aria-label="X 轴最小值"]') as HTMLInputElement;
        expect(xMinInput).toBeTruthy();
        const setNativeValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;

        await act(async () => {
            setNativeValue?.call(xMinInput, '');
            xMinInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(xMinInput.value).toBe('');

        await act(async () => {
            setNativeValue?.call(xMinInput, '-');
            xMinInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(xMinInput.value).toBe('-');

        await act(async () => {
            setNativeValue?.call(xMinInput, '-8');
            xMinInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(xMinInput.value).toBe('-8');
        expect(latest.axes?.xMin).toBe(-8);
    });

    it('支持坐标系整点吸附开关、删除点时同步清理关联字母、多选批量操作、线宽选择与整体缩放', async () => {
        const axesSpec: FigureSpec = {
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
            },
            points: [
                { id: 'A', x: 180, y: 100, showDot: true },
                { id: 'B', x: 220, y: 100, showDot: true },
                { id: 'P1', x: 100, y: 160, label: '', showDot: true },
            ],
            segments: [{ from: 'A', to: 'B', style: 'solid' }],
            circles: [],
            arcs: [],
            curves: [],
            labels: [
                { text: 'C', x: 94, y: 146 }, // 靠近匿名点 P1 的字母标注
                { text: 'y = 2x', x: 240, y: 60 },
            ],
        };

        // 1. snapToAxesGrid=false 时不再吸附坐标系整数刻度交点
        const pointMap = new Map(axesSpec.points.map((p) => [p.id, p]));
        const disabledSnap = computeSmartSnap(
            { x: 160 + 2 * 20 + 3, y: 120 - 3 * 20 - 2 },
            axesSpec,
            pointMap,
            { snapToGrid: false, snapToAxesGrid: false, gridStep: 20 }
        );
        expect(disabledSnap.kind).toBe('free');

        // 2. 删除点 P1 时，其附近对应的单字母标注 'C' 也一并被删除（保留公式文本 'y = 2x'）
        const afterDeleteP1 = removeSelectionFromSpec(axesSpec, { kind: 'point', index: 2 });
        expect(afterDeleteP1.points.some((p) => p.id === 'P1')).toBe(false);
        expect(afterDeleteP1.labels.some((l) => l.text === 'C')).toBe(false);
        expect(afterDeleteP1.labels.some((l) => l.text === 'y = 2x')).toBe(true);

        // 3. 交互测试：整点吸附开关、Shift+点击多选批量修改线宽/删除、线宽选择器、整体缩放
        let latest = axesSpec;
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(axesSpec);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        // 3a. 存在坐标系时展示「整点吸附: 开」，点击可切换为关
        const axesSnapBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('整点吸附: 开')
        );
        expect(axesSnapBtn).toBeTruthy();
        await act(async () => {
            axesSnapBtn?.click();
        });
        expect(container.textContent).toContain('整点吸附: 关');

        // 3b. 连线工具下提供「线条粗细」下拉选项
        const segToolBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('连线')
        );
        await act(async () => {
            segToolBtn?.click();
        });
        const strokeSelect = container.querySelector('select[aria-label="线条粗细"]') as HTMLSelectElement;
        expect(strokeSelect).toBeTruthy();
        await act(async () => {
            strokeSelect.value = '3';
            strokeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(strokeSelect.value).toBe('3');

        // 3c. 切回选择工具，Shift+点击同时选中点 A 与线段 AB，状态栏显示多选且支持批量删除
        const selectToolBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('选择/移动')
        );
        await act(async () => {
            selectToolBtn?.click();
        });

        const ptA = container.querySelector('[data-figure-hit="point-0"]') as SVGElement;
        const segAB = container.querySelector('[data-figure-hit="segment-0"]') as SVGElement;
        await act(async () => {
            ptA.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        });
        await act(async () => {
            segAB.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, shiftKey: true }));
        });
        expect(container.textContent).toContain('2 个元素');

        const batchStrokeSelect = container.querySelector('select[aria-label="批量修改线宽"]') as HTMLSelectElement;
        expect(batchStrokeSelect).toBeTruthy();
        await act(async () => {
            batchStrokeSelect.value = '4';
            batchStrokeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(latest.segments[0].strokeWidth).toBe(4);

        const batchDotSelect = container.querySelector('select[aria-label="批量修改点大小"]') as HTMLSelectElement;
        expect(batchDotSelect).toBeTruthy();
        await act(async () => {
            batchDotSelect.value = '1.5';
            batchDotSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(latest.points[0].dotRadius).toBe(1.5);

        const batchDeleteBtn = container.querySelector('button[aria-label="批量删除选中元素"]') as HTMLButtonElement;
        expect(batchDeleteBtn).toBeTruthy();
        await act(async () => {
            batchDeleteBtn.click();
        });
        expect(latest.points.some((p) => p.id === 'A')).toBe(false);
        expect(latest.segments).toHaveLength(0);

        // 3d. 点击「整体放大图形」按钮，画布与剩余元素等比放大
        const beforeW = latest.width ?? 320;
        const scaleUpBtn = container.querySelector('button[aria-label="整体放大图形"]') as HTMLButtonElement;
        expect(scaleUpBtn).toBeTruthy();
        await act(async () => {
            scaleUpBtn.click();
        });
        expect(latest.width).toBeGreaterThan(beforeW);
    });

    it('选中线段后展示两端拖拽手柄，支持沿原方向拖拽改变线段长度', async () => {
        const segSpec: FigureSpec = {
            width: 320,
            height: 240,
            points: [
                { id: 'A', x: 60, y: 180 },
                { id: 'B', x: 140, y: 120 }, // dx=80, dy=-60 -> 长度 100px
            ],
            segments: [{ from: 'A', to: 'B', style: 'solid' }],
            circles: [],
            arcs: [],
            curves: [],
            labels: [],
        };

        let latest = segSpec;
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(segSpec);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        const svgEl = container.querySelector('svg[viewBox="0 0 320 240"]') as SVGSVGElement;
        vi.spyOn(svgEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 320,
            height: 240,
            right: 320,
            bottom: 240,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        // 1. 点击选中线段 AB -> 展示两端拖拽手柄
        const segHit = container.querySelector('[data-figure-hit="segment-0"]') as SVGElement;
        await act(async () => {
            segHit.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        });
        const endToHandle = container.querySelector('[data-figure-hit="segment-end-to"]') as SVGElement;
        expect(endToHandle).toBeTruthy();

        // 2. 沿原方向延长 50%（+40, -30 -> 目标 (180, 90)，稍微偏 2px 测试方向锁定）
        await act(async () => {
            endToHandle.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 140, clientY: 120 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(
                new PointerEvent('pointermove', { bubbles: true, clientX: 180, clientY: 92 })
            );
        });
        await act(async () => {
            svgEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        });

        const newLen = Math.hypot(latest.points[1].x - 60, latest.points[1].y - 180);
        expect(newLen).toBeGreaterThan(140);
        // 保持 3:4:5 的斜率比例 (-0.75)
        const slope = (latest.points[1].y - 180) / (latest.points[1].x - 60);
        expect(slope).toBeCloseTo(-0.75, 1);
    });

    it('修改坐标系原点、步长与刻度范围时，已绘制的点、圆与函数图像同步跟随变化', async () => {
        const specWithAxes: FigureSpec = {
            width: 320,
            height: 240,
            axes: {
                originX: 160,
                originY: 120,
                step: 20,
                xMin: -3,
                xMax: 3,
                yMin: -3,
                yMax: 3,
                showTicks: true,
                showTickLabels: true,
                showGrid: false,
            },
            // 点 A 在数学坐标 (2, 1) -> (200, 100)，圆半径 40（数学半径 2）
            points: [{ id: 'A', x: 200, y: 100, showDot: true }],
            segments: [],
            circles: [{ center: 'A', cx: 200, cy: 100, r: 40, style: 'solid' }],
            arcs: [],
            curves: [],
            labels: [],
        };

        let latest = specWithAxes;
        const Controlled = () => {
            const [spec, setSpec] = useState<FigureSpec>(specWithAxes);
            return (
                <FigureSpecEditor
                    value={spec}
                    onChange={(next) => {
                        latest = next;
                        setSpec(next);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Controlled />);
        });

        // 1. 通过「输入解析式」绘制 y = x，当前范围 [-3, 3]
        const curveToolBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('画曲线')
        );
        await act(async () => {
            curveToolBtn?.click();
        });
        const plotBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('输入解析式')
        );
        await act(async () => {
            plotBtn?.click();
        });
        const formulaInput = document.body.querySelector('input[aria-label="函数解析式"]') as HTMLInputElement;
        const setNativeValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        await act(async () => {
            setNativeValue?.call(formulaInput, 'y = x');
            formulaInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        const submitPlotBtn = Array.from(document.body.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === '生成函数图像'
        );
        await act(async () => {
            submitPlotBtn?.click();
        });
        expect(latest.curves?.[0].points[1].x).toBe(220); // xMax=3 -> 160 + 3*20 = 220

        // 2. 双击坐标轴修改步长为 30、原点 X 为 140、xMax 为 5
        const selectBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('选择/移动')
        );
        await act(async () => {
            selectBtn?.click();
        });
        const axesX = container.querySelector('[data-figure-hit="axes-x"]') as SVGElement;
        await act(async () => {
            axesX.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        });

        const originXInput = document.body.querySelector('input[aria-label="坐标系原点 X"]') as HTMLInputElement;
        const stepInput = document.body.querySelector('input[aria-label="坐标系步长"]') as HTMLInputElement;
        const xMaxInput = document.body.querySelector('input[aria-label="X 轴最大值"]') as HTMLInputElement;

        await act(async () => {
            setNativeValue?.call(originXInput, '140');
            originXInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await act(async () => {
            setNativeValue?.call(stepInput, '30');
            stepInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await act(async () => {
            setNativeValue?.call(xMaxInput, '5');
            xMaxInput.dispatchEvent(new Event('change', { bubbles: true }));
        });

        // 点 A 仍保持在数学坐标 (2, 1)：x = 140 + 2*30 = 200, y = 120 - 1*30 = 90；圆半径 = 2*30 = 60
        expect(latest.points[0].x).toBe(200);
        expect(latest.points[0].y).toBe(90);
        expect(latest.circles[0].r).toBe(60);
        // 函数 y = x 自动随新范围与步长重绘至 yMax=3 -> x=3 -> 140 + 3*30 = 230
        expect(latest.curves?.[0].points[1].x).toBe(230);
        expect(latest.curves?.[0].points[1].y).toBe(30);
    });
});
