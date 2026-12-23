import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { FigureEditorDialog } from '@/components/geogebra-editor/figure-editor-dialog';
import type { GgbApi } from '@/lib/geogebra-loader';

const mockRuntime = vi.hoisted(() => ({
    source: 'offline' as 'offline' | 'online',
    codebaseUrl: '/api/geogebra-bundle/assets/HTML5/5.0/web3d/' as string | null,
    version: '5.2.880' as string | null,
    setHTML5Codebase: vi.fn(),
    inject: vi.fn(),
    api: null as GgbApi | null,
    lastParams: null as (Record<string, unknown> & { appletOnLoad?: (api: GgbApi) => void }) | null,
}));

vi.mock('@/lib/geogebra-loader', () => ({
    loadGeoGebraRuntime: vi.fn(async () => ({
        source: mockRuntime.source,
        codebaseUrl: mockRuntime.codebaseUrl,
        version: mockRuntime.version,
    })),
    resetGeoGebraLoaderCache: vi.fn(),
}));

const toastMock = vi.hoisted(() => ({
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
}));
vi.mock('@/lib/feedback', () => ({
    toast: toastMock,
    confirmDialog: vi.fn(async () => true),
}));

let container: HTMLDivElement;
let root: Root;

function createMockApi(overrides?: Partial<GgbApi>): GgbApi {
    return {
        evalCommand: vi.fn(() => true),
        setSize: vi.fn(),
        resetConstruction: vi.fn(),
        newConstruction: vi.fn(),
        remove: vi.fn(),
        getAllObjectNames: vi.fn(() => ['A', 'B', 'f']),
        exportSVG: vi.fn((cb) =>
            cb('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160"><line x1="10" y1="10" x2="100" y2="100" stroke="#000"/></svg>')
        ),
        getBase64: vi.fn((cb) => cb('UEsDBAoAAAAA')),
        setBase64: vi.fn((_b64, cb) => cb?.()),
        getAxesVisible: vi.fn(() => ({ x: true, y: true })),
        setAxesVisible: vi.fn(),
        getGridVisible: vi.fn(() => false),
        setGridVisible: vi.fn(),
        setCustomToolBar: vi.fn(),
        showAlgebraInput: vi.fn(),
        ...overrides,
    };
}

async function flushAsync() {
    for (let i = 0; i < 4; i++) {
        await act(async () => {
            await Promise.resolve();
        });
    }
}

function findSaveButton(): HTMLButtonElement | undefined {
    // Radix Dialog 渲染在 document.body Portal 中
    return Array.from(document.body.querySelectorAll('button')).find((b) =>
        /保存配图|Save Figure/i.test(b.textContent || '')
    );
}

describe('GeoGebra FigureEditorDialog', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime.source = 'offline';
        mockRuntime.codebaseUrl = '/api/geogebra-bundle/assets/HTML5/5.0/web3d/';
        mockRuntime.version = '5.2.880';
        mockRuntime.api = createMockApi();
        mockRuntime.lastParams = null;

        class FakeGGBApplet {
            constructor(params: Record<string, unknown> & { appletOnLoad?: (api: GgbApi) => void }) {
                mockRuntime.lastParams = params;
            }
            setHTML5Codebase(url: string, offline?: boolean) {
                mockRuntime.setHTML5Codebase(url, offline);
            }
            inject(id: string) {
                mockRuntime.inject(id);
                if (mockRuntime.api) {
                    mockRuntime.lastParams?.appletOnLoad?.(mockRuntime.api);
                }
            }
        }
        window.GGBApplet = FakeGGBApplet;

        container = document.createElement('div');
        document.body.appendChild(container);
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        root = createRoot(container);
    });

    afterEach(async () => {
        await act(async () => {
            root.unmount();
        });
        container.remove();
    });

    it('离线包可用时调用 setHTML5Codebase 并在保存时导出 SVG 与 .ggb', async () => {
        const onSave = vi.fn();
        const onOpenChange = vi.fn();

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <FigureEditorDialog
                        open
                        onOpenChange={onOpenChange}
                        initialGgb="UEsDBAoAAAAA"
                        onSave={onSave}
                    />
                </LanguageProvider>
            );
        });
        await flushAsync();

        expect(mockRuntime.setHTML5Codebase).toHaveBeenCalledWith(
            '/api/geogebra-bundle/assets/HTML5/5.0/web3d/',
            true
        );
        expect(mockRuntime.lastParams).toMatchObject({
            appName: 'classic',
            showMenuBar: true,
            allowStyleBar: true,
            showAlgebraInput: true,
            perspective: 'AG',
            preventFocus: false,
            enableUndoRedo: true,
        });
        expect(mockRuntime.lastParams?.customToolBar).toBeUndefined();
        expect(mockRuntime.api?.setBase64).toHaveBeenCalledWith('UEsDBAoAAAAA', expect.any(Function));

        const saveBtn = findSaveButton();
        expect(saveBtn).toBeTruthy();
        expect(saveBtn?.disabled).toBe(false);

        await act(async () => {
            saveBtn?.click();
        });
        await flushAsync();

        expect(onSave).toHaveBeenCalledWith({
            figureSvg: expect.stringContaining('<line'),
            figureGgb: 'UEsDBAoAAAAA',
        });
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('画布为空时保存返回 null，且历史 SVG 无 ggb 时显示提示', async () => {
        mockRuntime.source = 'online';
        mockRuntime.codebaseUrl = null;
        mockRuntime.api = createMockApi({
            getAllObjectNames: vi.fn(() => []),
        });

        const onSave = vi.fn();
        await act(async () => {
            root.render(
                <LanguageProvider>
                    <FigureEditorDialog
                        open
                        onOpenChange={vi.fn()}
                        initialSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="20"/></svg>'
                        onSave={onSave}
                    />
                </LanguageProvider>
            );
        });
        await flushAsync();

        expect(mockRuntime.inject).toHaveBeenCalled();
        expect(mockRuntime.setHTML5Codebase).not.toHaveBeenCalled();
        expect(mockRuntime.api?.setAxesVisible).toHaveBeenCalledWith(false, false);
        expect(mockRuntime.api?.setGridVisible).toHaveBeenCalledWith(false);
        expect(document.body.textContent || '').toMatch(/历史矢量配图|legacy SVG figure/i);
        expect(document.body.textContent || '').not.toMatch(/已附带.*GG 命令/);

        const saveBtn = findSaveButton();
        expect(saveBtn?.disabled).toBe(false);
        await act(async () => {
            saveBtn?.click();
        });
        await flushAsync();

        expect(onSave).toHaveBeenCalledWith({ figureSvg: null, figureGgb: null });
    });

    it('3D 视图无法导出 SVG 时给出错误提示且不关闭弹窗', async () => {
        mockRuntime.api = createMockApi({
            exportSVG: vi.fn((cb) => cb(null)),
        });
        const onSave = vi.fn();
        const onOpenChange = vi.fn();

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <FigureEditorDialog open onOpenChange={onOpenChange} onSave={onSave} />
                </LanguageProvider>
            );
        });
        await flushAsync();

        const saveBtn = findSaveButton();
        expect(saveBtn?.disabled).toBe(false);
        await act(async () => {
            saveBtn?.click();
        });
        await flushAsync();

        expect(toastMock.error).toHaveBeenCalled();
        expect(onSave).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('有题目自带 GG 命令时一键载入绘制，无命令时按钮保留为禁用态并提示', async () => {
        mockRuntime.api = createMockApi({
            getAllObjectNames: vi.fn(() => []),
        });

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <FigureEditorDialog
                        open
                        onOpenChange={vi.fn()}
                        initialCommands={JSON.stringify(['C=(1,2)', 'D=(3,4)'])}
                        onSave={vi.fn()}
                    />
                </LanguageProvider>
            );
        });
        await flushAsync();

        const loadBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
            /载入 GG 命令/.test(b.textContent || '')
        );
        expect(loadBtn).toBeTruthy();
        expect(loadBtn?.disabled).toBe(false);
        expect(loadBtn?.textContent).toContain('(2)');
        await act(async () => {
            loadBtn?.click();
        });
        await flushAsync();
        expect(mockRuntime.api?.evalCommand).toHaveBeenCalledWith('C=(1,2)');
        expect(mockRuntime.api?.evalCommand).toHaveBeenCalledWith('D=(3,4)');

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <FigureEditorDialog
                        open
                        onOpenChange={vi.fn()}
                        onSave={vi.fn()}
                    />
                </LanguageProvider>
            );
        });
        await flushAsync();

        const disabledBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
            /载入 GG 命令/.test(b.textContent || '')
        );
        expect(disabledBtn).toBeTruthy();
        expect(disabledBtn?.disabled).toBe(true);
        expect(disabledBtn?.parentElement?.getAttribute('title')).toMatch(/未附带 GeoGebra 命令/);
    });

    it('历史矢量配图且附带 GG 命令时，在提示下方引导直接载入生图再修改', async () => {
        await act(async () => {
            root.render(
                <LanguageProvider>
                    <FigureEditorDialog
                        open
                        onOpenChange={vi.fn()}
                        initialSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="20"/></svg>'
                        initialCommands={JSON.stringify(['A=(0,0)', 'B=(3,0)', 'Segment(A,B)'])}
                        onSave={vi.fn()}
                    />
                </LanguageProvider>
            );
        });
        await flushAsync();

        expect(document.body.textContent || '').toMatch(/历史矢量配图/);
        expect(document.body.textContent || '').toMatch(/已附带 3 条 GG 命令，可直接点击上方「载入 GG 命令」生成图形后再继续修改/);
    });
});
