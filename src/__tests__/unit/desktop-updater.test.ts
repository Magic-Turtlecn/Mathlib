/**
 * 桌面端自动更新工具模块单元测试
 * 覆盖跨版本比对、下载缓存目录推导与更新说明格式化
 */
import { createRequire } from 'module';
import path from 'path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const updaterUtils = require('../../../packaging/desktop/updater-utils.js') as {
    parseSemver: (raw: string) => { core: number[]; prerelease: string; clean: string } | null;
    compareVersions: (a: string, b: string) => number;
    isCrossVersionUpgrade: (current: string, target: string) => boolean;
    resolveUpdaterDownloadDir: (opts?: {
        platform?: string;
        appName?: string;
        localAppData?: string;
        homeDir?: string;
        tempDir?: string;
    }) => string;
    parseReleaseNotesToBlocks: (raw: unknown) => Array<{ type: 'heading' | 'item' | 'text'; text: string }>;
    formatReleaseNotes: (raw: unknown) => string;
    extractVersionFromInstallerName: (fileName: string) => string | null;
    findObsoleteUpdaterFiles: (
        entries: string[],
        currentVersion: string,
        opts?: { updateInfo?: { version?: string; fileName?: string } | null; forceCleanAll?: boolean }
    ) => string[];
    normalizeWebdavUrl: (raw: unknown) => string;
    buildWebdavAuthHeader: (username?: string, password?: string) => string | null;
    resolveUpdaterFeedConfig: (
        appConfig: unknown,
        repoInfo?: { owner: string; repo: string }
    ) => {
        channel: 'github' | 'webdav';
        feedOptions: Record<string, string> | null;
        requestHeaders: Record<string, string> | null;
        error: string | null;
    };
};

describe('desktop updater utils', () => {
    it('正确比较包含两位/三位版本号与预发布后缀的语义化版本', () => {
        expect(updaterUtils.compareVersions('v1.0', '1.0.0')).toBe(0);
        expect(updaterUtils.compareVersions('1.0.2', '1.0.0')).toBe(1);
        expect(updaterUtils.compareVersions('1.1.0', '1.0.9')).toBe(1);
        expect(updaterUtils.compareVersions('1.0.1-1', '1.0.1')).toBe(-1);
        expect(updaterUtils.compareVersions('1.0.2-1', '1.0.0')).toBe(1);
    });

    it('准确识别跨版本升级（跳过修订版或主/次版本升级）', () => {
        expect(updaterUtils.isCrossVersionUpgrade('1.0.0', '1.0.1')).toBe(false);
        expect(updaterUtils.isCrossVersionUpgrade('1.0.0', '1.0.2')).toBe(true);
        expect(updaterUtils.isCrossVersionUpgrade('1.0.1', '1.1.0')).toBe(true);
        expect(updaterUtils.isCrossVersionUpgrade('1.0.1', '2.0.0')).toBe(true);
        expect(updaterUtils.isCrossVersionUpgrade('1.2.0', '1.0.0')).toBe(false);
    });

    it('正确推算 Windows 下更新包下载缓存目录', () => {
        const dir = updaterUtils.resolveUpdaterDownloadDir({
            platform: 'win32',
            appName: 'mathlib-desktop',
            localAppData: path.join('C:', 'Users', 'Test', 'AppData', 'Local'),
        });
        expect(dir).toBe(path.join('C:', 'Users', 'Test', 'AppData', 'Local', 'mathlib-desktop-updater', 'pending'));
    });

    it('支持字符串与数组两种格式的 releaseNotes 合并', () => {
        expect(updaterUtils.formatReleaseNotes('  修复若干问题  ')).toBe('修复若干问题');
        expect(
            updaterUtils.formatReleaseNotes([
                { version: '1.0.1', note: '第一条' },
                { version: '1.0.2', note: '第二条' },
            ])
        ).toBe('第一条\n\n第二条');
        expect(updaterUtils.formatReleaseNotes(null)).toBe('');
    });

    it('清洗 GitHub Releases 返回的 HTML 更新说明并解析为结构化块', () => {
        const html = [
            '<h3>✨ 新功能</h3>',
            '<ul>',
            '<li>支持自定义标签 &amp; 自动同步</li>',
            '<li>支持跨版本自动更新</li>',
            '</ul>',
            '<p><strong>完整变更</strong>：<a class="commit-link" href="https://github.com/Magic-Turtlecn/Mathlib/compare/v1.0.1...v1.0.2"><tt>v1.0.1...v1.0.2</tt></a></p>',
        ].join('\n');

        expect(updaterUtils.parseReleaseNotesToBlocks(html)).toEqual([
            { type: 'heading', text: '✨ 新功能' },
            { type: 'item', text: '支持自定义标签 & 自动同步' },
            { type: 'item', text: '支持跨版本自动更新' },
            { type: 'text', text: '完整变更：v1.0.1...v1.0.2' },
        ]);

        expect(updaterUtils.formatReleaseNotes(html)).toBe(
            '✨ 新功能\n• 支持自定义标签 & 自动同步\n• 支持跨版本自动更新\n完整变更：v1.0.1...v1.0.2'
        );
    });

    it('准确提取安装包文件名版本号并筛选可安全删除的过期更新包', () => {
        expect(updaterUtils.extractVersionFromInstallerName('Mathlib-Win-Setup-1.0.2-x64.exe')).toBe('1.0.2');
        expect(updaterUtils.extractVersionFromInstallerName('Mathlib-Win-Setup-1.0.2-1-x64.exe')).toBe('1.0.2-1');
        expect(updaterUtils.extractVersionFromInstallerName('Mathlib-Mac-1.2.0-arm64.dmg')).toBe('1.2.0');

        const obsoleteAfterInstall = updaterUtils.findObsoleteUpdaterFiles(
            ['Mathlib-Win-Setup-1.0.2-x64.exe', 'update-info.json', 'temp-123.exe'],
            '1.0.2',
            { updateInfo: { fileName: 'Mathlib-Win-Setup-1.0.2-x64.exe' } }
        );
        expect(obsoleteAfterInstall).toEqual([
            'Mathlib-Win-Setup-1.0.2-x64.exe',
            'update-info.json',
            'temp-123.exe',
        ]);

        const keepNewerDeferred = updaterUtils.findObsoleteUpdaterFiles(
            ['Mathlib-Win-Setup-1.0.1-x64.exe', 'Mathlib-Win-Setup-1.0.3-x64.exe', 'update-info.json', 'broken.tmp'],
            '1.0.2',
            { updateInfo: { version: '1.0.3', fileName: 'Mathlib-Win-Setup-1.0.3-x64.exe' } }
        );
        expect(keepNewerDeferred).toEqual(['Mathlib-Win-Setup-1.0.1-x64.exe', 'broken.tmp']);

        expect(
            updaterUtils.findObsoleteUpdaterFiles(['Mathlib-Win-Setup-1.0.3-x64.exe'], '1.0.2', { forceCleanAll: true })
        ).toEqual(['Mathlib-Win-Setup-1.0.3-x64.exe']);
    });

    it('规范化 WebDAV 地址并解析 GitHub / WebDAV 更新源配置', () => {
        expect(updaterUtils.normalizeWebdavUrl('https://dav.jianguoyun.com/dav/MathlibUpdate')).toBe(
            'https://dav.jianguoyun.com/dav/MathlibUpdate/'
        );
        expect(updaterUtils.normalizeWebdavUrl('https://dav.jianguoyun.com/dav/MathlibUpdate/latest.yml')).toBe(
            'https://dav.jianguoyun.com/dav/MathlibUpdate/'
        );
        expect(updaterUtils.normalizeWebdavUrl('ftp://invalid.example.com/')).toBe('');

        expect(updaterUtils.resolveUpdaterFeedConfig({})).toEqual({
            channel: 'github',
            feedOptions: { provider: 'github', owner: 'Magic-Turtlecn', repo: 'Mathlib' },
            requestHeaders: null,
            error: null,
        });

        const webdavResolved = updaterUtils.resolveUpdaterFeedConfig({
            desktopUpdater: {
                channel: 'webdav',
                webdav: {
                    url: 'https://dav.jianguoyun.com/dav/MathlibUpdate',
                    username: 'parent@example.com',
                    password: 'app-password',
                },
            },
        });
        expect(webdavResolved.channel).toBe('webdav');
        expect(webdavResolved.error).toBeNull();
        expect(webdavResolved.feedOptions).toEqual({
            provider: 'generic',
            url: 'https://dav.jianguoyun.com/dav/MathlibUpdate/',
        });
        expect(webdavResolved.requestHeaders).toEqual({
            Authorization: `Basic ${Buffer.from('parent@example.com:app-password').toString('base64')}`,
        });

        expect(
            updaterUtils.resolveUpdaterFeedConfig({
                desktopUpdater: { channel: 'webdav', webdav: { url: 'not-a-url' } },
            })
        ).toEqual({
            channel: 'webdav',
            feedOptions: null,
            requestHeaders: null,
            error: 'INVALID_WEBDAV_URL',
        });
    });
});
