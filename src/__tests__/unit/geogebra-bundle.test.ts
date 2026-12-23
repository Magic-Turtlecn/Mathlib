// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    getGeogebraBundleStatus,
    removeGeogebraBundle,
    resolveBundleAssetPath,
} from '@/lib/geogebra-bundle';
import { sanitizeFigureGgb, MAX_FIGURE_SVG_LENGTH } from '@/lib/figure-svg';

const originalHome = process.env.WRONG_NOTEBOOK_HOME;
let tempHome = '';

beforeEach(() => {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'mathlib-ggb-bundle-'));
    process.env.WRONG_NOTEBOOK_HOME = tempHome;
});

afterEach(() => {
    process.env.WRONG_NOTEBOOK_HOME = originalHome;
    if (tempHome) {
        fs.rmSync(tempHome, { recursive: true, force: true });
    }
});

describe('geogebra-bundle 工具', () => {
    it('未安装离线包时返回 installed=false', () => {
        const status = getGeogebraBundleStatus();
        expect(status.installed).toBe(false);
        expect(status.deployScriptUrl).toBeNull();
        expect(status.codebaseUrl).toBeNull();
    });

    it('正确识别已安装的离线包并安全解析静态资源路径', () => {
        const bundleDir = path.join(tempHome, 'geogebra', 'bundle');
        const web3dDir = path.join(bundleDir, 'HTML5', '5.0', 'web3d');
        const cssDir = path.join(bundleDir, 'HTML5', '5.0', 'css');
        fs.mkdirSync(web3dDir, { recursive: true });
        fs.writeFileSync(path.join(bundleDir, 'deployggb.js'), '// deploy', 'utf8');
        fs.writeFileSync(path.join(web3dDir, 'web3d.nocache.js'), '// core', 'utf8');
        fs.writeFileSync(path.join(web3dDir, 'secret.env'), 'TOKEN=1', 'utf8');
        fs.writeFileSync(
            path.join(tempHome, 'geogebra', 'meta.json'),
            JSON.stringify({
                version: '5.2.880',
                downloadedAt: '2026-12-23T00:00:00.000Z',
                sizeBytes: 12345,
                codebaseRelPath: 'HTML5/5.0/web3d',
                sourceUrl: 'https://download.geogebra.org/package/geogebra-math-apps-bundle',
            })
        );

        // 缺少同级 css/ 目录的残缺离线包应判定为未安装
        expect(getGeogebraBundleStatus().installed).toBe(false);

        fs.mkdirSync(cssDir, { recursive: true });
        fs.writeFileSync(path.join(cssDir, 'fonts.css'), '/* fonts */', 'utf8');

        const status = getGeogebraBundleStatus();
        expect(status.installed).toBe(true);
        expect(status.version).toBe('5.2.880');
        expect(status.deployScriptUrl).toBe('/api/geogebra-bundle/assets/deployggb.js');
        expect(status.codebaseUrl).toBe('/api/geogebra-bundle/assets/HTML5/5.0/web3d/');

        const resolved = resolveBundleAssetPath(['HTML5', '5.0', 'web3d', 'web3d.nocache.js']);
        expect(resolved?.contentType).toContain('javascript');
        // 阻止路径穿越和非白名单扩展名
        expect(resolveBundleAssetPath(['..', 'meta.json'])).toBeNull();
        expect(resolveBundleAssetPath(['HTML5', '5.0', 'web3d', 'secret.env'])).toBeNull();

        const afterRemove = removeGeogebraBundle();
        expect(afterRemove.installed).toBe(false);
    });

    it('sanitizeFigureGgb 正确校验 Base64 格式且 SVG 上限已放宽', () => {
        expect(MAX_FIGURE_SVG_LENGTH).toBeGreaterThanOrEqual(500_000);
        expect(sanitizeFigureGgb('UEsDBAoAAAAA')).toBe('UEsDBAoAAAAA');
        expect(sanitizeFigureGgb('  not valid!@#  ')).toBeNull();
        expect(sanitizeFigureGgb('')).toBeNull();
        expect(sanitizeFigureGgb(null)).toBeNull();
    });
});
