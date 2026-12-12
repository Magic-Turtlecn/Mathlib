import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopUpdaterSetting } from '@/components/settings/desktop-updater-setting';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import type { AppConfig } from '@/types/api';

vi.mock('@/lib/api-client', () => ({
    apiClient: {
        post: vi.fn(),
    },
}));

let container: HTMLDivElement;
let root: Root;

function Harness({
    initialChannel = 'github',
    onSaveAndCheck,
}: {
    initialChannel?: 'github' | 'webdav';
    onSaveAndCheck?: () => Promise<boolean>;
}) {
    const [config, setConfig] = useState<AppConfig>({
        aiProvider: 'minimax',
        desktopUpdater: {
            channel: initialChannel,
            webdav: {
                url: initialChannel === 'webdav' ? 'https://dav.jianguoyun.com/dav/MathlibUpdate/' : '',
                username: '',
                password: '',
            },
        },
    });
    return (
        <LanguageProvider>
            <DesktopUpdaterSetting
                config={config}
                setConfig={setConfig}
                disabled={false}
                onSaveAndCheck={onSaveAndCheck}
            />
        </LanguageProvider>
    );
}

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.clearAllMocks();
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

describe('DesktopUpdaterSetting', () => {
    it('默认选中 GitHub 更新源，切换到 WebDAV 后展开地址与账密输入框', async () => {
        await act(async () => root.render(<Harness />));

        const radios = container.querySelectorAll('[role="radio"]');
        expect(radios).toHaveLength(2);
        expect(radios[0].getAttribute('aria-checked')).toBe('true');
        expect(container.querySelector('#desktop-updater-webdav-url')).toBeNull();

        await act(async () => (radios[1] as HTMLButtonElement).click());
        expect(radios[1].getAttribute('aria-checked')).toBe('true');
        expect(container.querySelector('#desktop-updater-webdav-url')).not.toBeNull();
        expect(container.querySelector('#desktop-updater-webdav-user')).not.toBeNull();
        expect(container.querySelector('#desktop-updater-webdav-pass')).not.toBeNull();
    });

    it('点击测试更新源时调用探测接口并展示检测到的版本', async () => {
        vi.mocked(apiClient.post).mockResolvedValueOnce({
            ok: true,
            channel: 'webdav',
            version: '1.3.0',
            status: 200,
        });

        await act(async () => root.render(<Harness initialChannel="webdav" />));

        const buttons = Array.from(container.querySelectorAll('button'));
        const testBtn = buttons.find((btn) => btn.textContent?.includes('Test') || btn.textContent?.includes('测试'));
        expect(testBtn).toBeDefined();

        await act(async () => testBtn?.click());

        expect(apiClient.post).toHaveBeenCalledWith(
            '/api/settings/updater-test',
            expect.objectContaining({ channel: 'webdav' })
        );
        expect(container.querySelector('[role="status"]')?.textContent).toContain('v1.3.0');
    });

    it('仅在桌面端注入桥接时显示「保存并检查更新」并触发检查', async () => {
        const checkForUpdates = vi.fn();
        const onSaveAndCheck = vi.fn().mockResolvedValue(true);

        await act(async () => root.render(<Harness onSaveAndCheck={onSaveAndCheck} />));
        const withoutBridge = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Check for Updates') || b.textContent?.includes('检查更新'));
        expect(withoutBridge).toBeUndefined();

        vi.stubGlobal('mathlibDesktop', { isDesktop: true, checkForUpdates });
        await act(async () => root.render(<Harness key="desktop" onSaveAndCheck={onSaveAndCheck} />));
        const checkBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Check for Updates') || b.textContent?.includes('检查更新'));
        expect(checkBtn).toBeDefined();

        await act(async () => checkBtn?.click());
        expect(onSaveAndCheck).toHaveBeenCalledTimes(1);
        expect(checkForUpdates).toHaveBeenCalledTimes(1);
    });
});
