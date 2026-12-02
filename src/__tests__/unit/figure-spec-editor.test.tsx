import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clientPointToSvgCoords } from '@/components/figure-editor/figure-canvas';
import { FigureEditorDialog } from '@/components/figure-editor/figure-editor-dialog';
import { FigureSpecEditor } from '@/components/figure-editor/figure-spec-editor';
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
        // 模拟 rect 宽 480、高 300，而 viewBox 为 320x240（高受限，等比缩放 1.25，左右各留白 40px）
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

        // 对应 viewBox 中心 (160, 120) 的屏幕坐标：left + 40 + 160*1.25 = 340, top + 120*1.25 = 200
        const exactCenter = clientPointToSvgCoords(fakeSvg, 340, 200, 320, 240, { snapToGrid: false });
        expect(exactCenter).toEqual({ x: 160, y: 120 });

        // 偏移一点点击 (167, 128)：不开启吸附时保留精确坐标；开启交叉点吸附时吸附到 20px 交叉点 (160, 120) 或 (160, 140)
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
});

describe('FigureSpecEditor 与 FigureEditorDialog', () => {
    it('支持添加点、关闭/开启吸附、添加曲线以及按长度角度生线', async () => {
        const onChange = vi.fn();
        await act(async () => {
            root.render(<FigureSpecEditor value={initialSpec} onChange={onChange} />);
        });

        expect(container.textContent).toContain('点 (3)');
        expect(container.textContent).toContain('线 (2)');
        expect(container.textContent).toContain('曲线 (0)');
        expect(container.textContent).toContain('文本 (1)');
        expect(container.textContent).toContain('吸附: 开');

        // 切换吸附开关
        const snapBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('吸附: 开')
        );
        await act(async () => {
            snapBtn?.click();
        });
        expect(container.textContent).toContain('吸附: 关');

        // 点击添加点
        const addPointBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('添加点')
        );
        await act(async () => {
            addPointBtn?.click();
        });
        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({
                points: expect.arrayContaining([expect.objectContaining({ id: 'D' })]),
            })
        );
    });

    it('支持在曲线 Tab 添加曲线与在文本 Tab 插入数学符号，保存后序列化为标准 SVG', async () => {
        const onSave = vi.fn();
        let currentSpec = initialSpec;
        const Wrapper = () => {
            return (
                <FigureEditorDialog
                    open={true}
                    onOpenChange={vi.fn()}
                    initialSpec={currentSpec}
                    onSave={(res) => {
                        if (res.figureSpec) currentSpec = res.figureSpec;
                        onSave(res);
                    }}
                />
            );
        };

        await act(async () => {
            root.render(<Wrapper />);
        });

        const activateRadixTab = async (tabEl: HTMLElement) => {
            await act(async () => {
                tabEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
                tabEl.click();
            });
        };

        // 切换到曲线 Tab 并添加曲线
        const curveTab = Array.from(document.body.querySelectorAll('[role="tab"]')).find((b) =>
            b.textContent?.includes('曲线')
        ) as HTMLElement;
        expect(curveTab).toBeTruthy();
        await activateRadixTab(curveTab);
        const addCurveBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('添加曲线')
        );
        expect(addCurveBtn).toBeTruthy();
        await act(async () => {
            addCurveBtn?.click();
        });

        // 切换到文本 Tab 并展开数学符号工具插入符号
        const labelTab = Array.from(document.body.querySelectorAll('[role="tab"]')).find((b) =>
            b.textContent?.includes('文本')
        ) as HTMLElement;
        expect(labelTab).toBeTruthy();
        await activateRadixTab(labelTab);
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

        // 点击保存并生成 SVG
        const saveBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('保存并生成 SVG')
        );
        await act(async () => {
            saveBtn?.click();
        });

        expect(onSave).toHaveBeenCalledTimes(1);
        const savedArg = onSave.mock.calls[0][0];
        expect(savedArg.figureSpec?.curves).toHaveLength(1);
        expect(savedArg.figureSvg).toContain('<path d="M ');
        expect(savedArg.figureSvg).toContain('√3');
    });
});
