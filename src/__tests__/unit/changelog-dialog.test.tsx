import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHANGELOG_OPEN_EVENT, ChangelogDialog, SEEN_VERSION_STORAGE_KEY } from '@/components/changelog-dialog';
import { LanguageProvider } from '@/contexts/LanguageContext';

vi.mock('@/components/markdown-renderer', () => ({
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));

vi.mock('@/components/ui/dialog', () => ({
    Dialog: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div role="dialog">{children}</div> : null),
    DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    DialogHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
    DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
    DialogFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    vi.useRealTimers();
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const SAMPLE_PAYLOAD = {
    version: '1.1.0',
    seenVersion: null,
    shouldShowPopup: true,
    currentRelease: {
        version: '1.1.0',
        date: '2026-12-01',
        markdown: '### ✨ 新功能\n- 试卷导出 Word',
        sections: [{ title: '✨ 新功能', items: ['试卷导出 Word'] }],
    },
    releases: [
        {
            version: '1.1.0',
            date: '2026-12-01',
            markdown: '### ✨ 新功能\n- 试卷导出 Word',
            sections: [{ title: '✨ 新功能', items: ['试卷导出 Word'] }],
        },
        {
            version: '1.0',
            date: '2026-11-24',
            markdown: '### ✨ 新功能\n- 初始版本',
            sections: [{ title: '✨ 新功能', items: ['初始版本'] }],
        },
    ],
};

describe('ChangelogDialog 更新日志弹窗', () => {
    it('版本首次更新时自动弹出一次，确认关闭后记录已读并不再自弹，但可手动重开', async () => {
        const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
            if (init?.method === 'POST') {
                return { ok: true, json: async () => ({ ok: true, seenVersion: '1.1.0' }) } as Response;
            }
            return { ok: true, json: async () => SAMPLE_PAYLOAD } as Response;
        });
        vi.stubGlobal('fetch', fetchMock);
        Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => false });

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <ChangelogDialog />
                </LanguageProvider>,
            );
        });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(250);
        });

        const dialog = container.querySelector('[role="dialog"]');
        expect(dialog).not.toBeNull();
        expect(dialog?.textContent).toContain('v1.1.0');
        expect(dialog?.textContent).toContain('试卷导出 Word');

        const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('我知道了'))!;
        await act(async () => {
            confirmBtn.click();
        });

        expect(container.querySelector('[role="dialog"]')).toBeNull();
        expect(localStorage.getItem(SEEN_VERSION_STORAGE_KEY)).toBe('1.1.0');
        expect(fetchMock).toHaveBeenCalledWith('/api/changelog', expect.objectContaining({ method: 'POST' }));

        // 手动通过事件重开（例如在设置 → 关于点击“更新日志”）
        await act(async () => {
            window.dispatchEvent(new CustomEvent(CHANGELOG_OPEN_EVENT));
        });
        expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    });

    it('当服务端返回已读 (shouldShowPopup=false) 时不自动弹出', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({
                ok: true,
                json: async () => ({ ...SAMPLE_PAYLOAD, seenVersion: '1.1.0', shouldShowPopup: false }),
            } as Response)),
        );
        Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => false });

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <ChangelogDialog />
                </LanguageProvider>,
            );
        });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(250);
        });

        expect(container.querySelector('[role="dialog"]')).toBeNull();
    });
});
