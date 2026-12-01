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
    formatReleaseNotes: (raw: unknown) => string;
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
});
