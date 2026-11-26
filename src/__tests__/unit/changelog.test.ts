import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    getChangelogData,
    markChangelogVersionSeen,
    normalizeVersionString,
    parseChangelogMarkdown,
    versionsMatch,
} from '@/lib/changelog';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop()!;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

describe('changelog 解析与版本弹窗状态管理', () => {
    it('normalizeVersionString 与 versionsMatch 兼容 v 前缀及末尾 .0', () => {
        expect(normalizeVersionString(' v1.0.2 ')).toBe('1.0.2');
        expect(versionsMatch('1.0', '1.0.0')).toBe(true);
        expect(versionsMatch('v1.2.0', '1.2')).toBe(true);
        expect(versionsMatch('1.2.1-1', '1.2.1-1')).toBe(true);
        expect(versionsMatch('1.2.1-1', '1.2.1')).toBe(false);
        expect(versionsMatch('1.0.0', '1.0.1')).toBe(false);
    });

    it('parseChangelogMarkdown 正确拆解多个版本小节及分类条目', () => {
        const md = `# 更新日志

## [1.1.0](https://github.com/example/releases/tag/v1.1.0) - 2026-12-01

### ✨ 新功能
- 支持 Word 导出
- 优化几何图形识别

### 🛠 修复
- 修复导出编码问题

## [1.0](https://github.com/example/releases/tag/v1.0) - 2026-11-24

### ✨ 新功能
- 首次发布
`;
        const releases = parseChangelogMarkdown(md);
        expect(releases).toHaveLength(2);
        expect(releases[0].version).toBe('1.1.0');
        expect(releases[0].date).toBe('2026-12-01');
        expect(releases[0].sections).toEqual([
            { title: '✨ 新功能', items: ['支持 Word 导出', '优化几何图形识别'] },
            { title: '🛠 修复', items: ['修复导出编码问题'] },
        ]);
        expect(releases[1].version).toBe('1.0');
    });

    it('首次进入新版本时提示弹窗一次，确认后同版本不再弹窗，再次升级又会弹出', () => {
        const rootDir = createTempDir('cl-root-');
        const configDir = createTempDir('cl-cfg-');

        fs.writeFileSync(
            path.join(rootDir, 'CHANGELOG.md'),
            '## [1.1.0] - 2026-12-01\n\n### ✨ 新功能\n- 新增 Word 导出\n',
            'utf8',
        );

        // 首次进入 1.1.0 -> 应弹窗
        const first = getChangelogData({ rootDir, configDir, userKey: 'u1', currentVersion: '1.1.0' });
        expect(first.shouldShowPopup).toBe(true);
        expect(first.seenVersion).toBeNull();
        expect(first.currentRelease?.version).toBe('1.1.0');

        // 标记已读 -> 同版本不再弹窗（含 v 前缀形式）
        markChangelogVersionSeen('v1.1.0', { configDir, userKey: 'u1' });
        const second = getChangelogData({ rootDir, configDir, userKey: 'u1', currentVersion: '1.1.0' });
        expect(second.shouldShowPopup).toBe(false);
        expect(second.seenVersion).toBe('1.1.0');

        // 升级到 1.2.0-1（通过打包 release-notes.json 提供兜底内容）-> 重新弹窗
        fs.writeFileSync(
            path.join(rootDir, 'release-notes.json'),
            JSON.stringify({ version: '1.2.0-1', date: '2026-12-10', markdown: '### ✨ 新功能\n- 预发布改进' }),
            'utf8',
        );
        const upgraded = getChangelogData({ rootDir, configDir, userKey: 'u1', currentVersion: '1.2.0-1' });
        expect(upgraded.shouldShowPopup).toBe(true);
        expect(upgraded.currentRelease?.markdown).toContain('预发布改进');
    });
});
