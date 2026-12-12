import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    buildBasicAuthHeader,
    extractWebdavHrefs,
    findObsoleteWebdavInstallers,
    findUploadTargets,
    isFormalReleaseTag,
    normalizeWebdavBaseUrl,
} from '../../../scripts/package/sync-webdav.mjs';

const tempDirs: string[] = [];

afterEach(() => {
    while (tempDirs.length > 0) {
        fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
});

describe('sync-webdav helper', () => {
    it('准确区分正式版标签与预发布版标签', () => {
        expect(isFormalReleaseTag('v1.0')).toBe(true);
        expect(isFormalReleaseTag('v1.2.1')).toBe(true);
        expect(isFormalReleaseTag('v1.2.1-1')).toBe(false);
        expect(isFormalReleaseTag('v1.2.1-rc.1')).toBe(false);
        expect(isFormalReleaseTag('')).toBe(false);
    });

    it('规范化 WebDAV 目录地址并生成 Basic Auth 头', () => {
        expect(normalizeWebdavBaseUrl('https://dav.jianguoyun.com/dav/MathlibUpdate')).toBe(
            'https://dav.jianguoyun.com/dav/MathlibUpdate/'
        );
        expect(normalizeWebdavBaseUrl('https://dav.jianguoyun.com/dav/MathlibUpdate/latest.yml')).toBe(
            'https://dav.jianguoyun.com/dav/MathlibUpdate/'
        );
        expect(normalizeWebdavBaseUrl('ftp://invalid.example.com/')).toBe('');

        expect(buildBasicAuthHeader('parent@example.com', 'app-pass')).toBe(
            `Basic ${Buffer.from('parent@example.com:app-pass').toString('base64')}`
        );
        expect(buildBasicAuthHeader('', '')).toBeNull();
    });

    it('从 WebDAV PROPFIND XML 提取路径并只筛选旧版安装包', () => {
        const xml = `<?xml version="1.0" encoding="utf-8"?>
        <d:multistatus xmlns:d="DAV:">
            <d:response><d:href>/dav/MathlibUpdate/</d:href></d:response>
            <d:response><d:href>/dav/MathlibUpdate/latest.yml</d:href></d:response>
            <d:response><d:href>/dav/MathlibUpdate/Mathlib-Win-Setup-1.2.0-x64.exe</d:href></d:response>
            <d:response><d:href>https://dav.jianguoyun.com/dav/MathlibUpdate/Mathlib-Win-Portable-1.1.0-x64.exe</d:href></d:response>
            <d:response><d:href>/dav/MathlibUpdate/Mathlib-Win-Setup-1.2.1-x64.exe</d:href></d:response>
            <d:response><d:href>/dav/MathlibUpdate/notes.txt</d:href></d:response>
        </d:multistatus>`;

        const hrefs = extractWebdavHrefs(xml);
        expect(hrefs).toHaveLength(6);

        expect(findObsoleteWebdavInstallers(hrefs, 'Mathlib-Win-Setup-1.2.1-x64.exe')).toEqual([
            'Mathlib-Win-Portable-1.1.0-x64.exe',
            'Mathlib-Win-Setup-1.2.0-x64.exe',
        ]);
    });

    it('从构建产物目录识别 Setup 安装包与 latest.yml', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mathlib-assets-'));
        tempDirs.push(dir);

        fs.writeFileSync(path.join(dir, 'Mathlib-Win-Setup-1.2.1-x64.exe'), 'exe');
        fs.writeFileSync(path.join(dir, 'latest.yml'), 'version: 1.2.1\n');
        fs.writeFileSync(path.join(dir, 'Mathlib-Win-Setup-1.2.1-x64.exe.blockmap'), 'map');

        expect(findUploadTargets(dir)).toEqual({
            setupName: 'Mathlib-Win-Setup-1.2.1-x64.exe',
            setupPath: path.join(dir, 'Mathlib-Win-Setup-1.2.1-x64.exe'),
            latestYmlPath: path.join(dir, 'latest.yml'),
        });
    });
});
