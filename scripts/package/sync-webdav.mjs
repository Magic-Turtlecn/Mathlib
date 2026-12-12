#!/usr/bin/env node
/**
 * 正式版发布后自动将最新 Windows 安装包与 latest.yml 同步到 WebDAV 目录（如坚果云），
 * 并在上传完成后自动清理目录中的旧版本安装包（仅保留最新版）。
 *
 * 环境变量：
 *   WEBDAV_URL        WebDAV 目录地址（留空则跳过同步）
 *   WEBDAV_USERNAME   WebDAV 账号（可选）
 *   WEBDAV_PASSWORD   WebDAV 应用授权密码（可选）
 *   RELEASE_TAG       当前发布的 Git 标签（仅正式版 vX.Y.Z 执行，含 '-' 的预发布版跳过）
 *   ASSETS_DIR        构建产物目录，默认 assets
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function isFormalReleaseTag(tag) {
    const trimmed = String(tag || '').trim();
    return /^v\d+\.\d+(?:\.\d+)?$/.test(trimmed);
}

export function normalizeWebdavBaseUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';

    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return '';
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return '';
    }
    if (/\/latest\.yml$/i.test(parsed.pathname)) {
        parsed.pathname = parsed.pathname.slice(0, -'latest.yml'.length);
    }
    if (!parsed.pathname.endsWith('/')) {
        parsed.pathname += '/';
    }
    return parsed.toString();
}

export function buildBasicAuthHeader(username, password) {
    const user = typeof username === 'string' ? username.trim() : '';
    const pass = typeof password === 'string' ? password : '';
    if (!user && !pass) return null;
    return `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;
}

/** 从 WebDAV PROPFIND XML 响应中提取所有 href 路径 */
export function extractWebdavHrefs(xmlText) {
    if (typeof xmlText !== 'string' || !xmlText) return [];
    const hrefs = [];
    const pattern = /<(?:[a-z0-9_-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_-]+:)?href>/gi;
    let match;
    while ((match = pattern.exec(xmlText)) !== null) {
        const raw = match[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .trim();
        if (raw) hrefs.push(raw);
    }
    return hrefs;
}

/** 筛选 WebDAV 目录中除当前新版外的旧版 Mathlib Windows 安装包文件名 */
export function findObsoleteWebdavInstallers(hrefs, currentSetupName) {
    if (!Array.isArray(hrefs)) return [];
    const obsolete = new Set();
    for (const href of hrefs) {
        let pathname = String(href || '').trim();
        if (!pathname) continue;
        try {
            if (/^https?:\/\//i.test(pathname)) {
                pathname = new URL(pathname).pathname;
            }
        } catch {
            continue;
        }
        if (pathname.endsWith('/')) continue;
        const rawName = pathname.split('/').pop() || '';
        let name;
        try {
            name = decodeURIComponent(rawName);
        } catch {
            name = rawName;
        }
        if (!/^Mathlib-Win-(?:Setup|Portable)-.+\.exe$/i.test(name)) continue;
        if (name === currentSetupName) continue;
        obsolete.add(name);
    }
    return [...obsolete].sort();
}

export function findUploadTargets(assetsDir) {
    const entries = fs.readdirSync(assetsDir);
    const setupFiles = entries.filter((name) => /^Mathlib-Win-Setup-.+\.exe$/i.test(name)).sort();
    if (setupFiles.length !== 1) {
        throw new Error(`预期在 ${assetsDir} 找到 1 个 Setup 安装包，实际找到 ${setupFiles.length} 个：${setupFiles.join(', ') || '无'}`);
    }
    if (!entries.includes('latest.yml')) {
        throw new Error(`在 ${assetsDir} 中未找到 latest.yml`);
    }
    return {
        setupName: setupFiles[0],
        setupPath: path.join(assetsDir, setupFiles[0]),
        latestYmlPath: path.join(assetsDir, 'latest.yml'),
    };
}

function runCurl(args, { authHeader, input = '' } = {}) {
    const configLines = [];
    if (authHeader) {
        configLines.push(`header = "Authorization: ${authHeader}"`);
    }
    const stdinPayload = `${configLines.join('\n')}\n${input}`;
    const result = spawnSync('curl', ['--config', '-', ...args], {
        input: stdinPayload,
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    return result;
}

function ensureWebdavDirectory(baseUrl, authHeader) {
    const probe = runCurl([
        '-sS',
        '-o', '/dev/null',
        '-w', '%{http_code}',
        '-X', 'PROPFIND',
        '-H', 'Depth: 0',
        baseUrl,
    ], { authHeader });
    const probeStatus = Number.parseInt((probe.stdout || '').trim(), 10);
    if (probe.status === 0 && [200, 207].includes(probeStatus)) {
        return;
    }
    if (probe.status === 0 && probeStatus === 404) {
        const res = runCurl([
            '-sS',
            '-o', '/dev/null',
            '-w', '%{http_code}',
            '-X', 'MKCOL',
            baseUrl,
        ], { authHeader });
        const status = Number.parseInt((res.stdout || '').trim(), 10);
        if (res.status !== 0 || ![200, 201, 204, 301, 405].includes(status)) {
            throw new Error(`创建 WebDAV 目录失败（HTTP ${res.stdout || 'unknown'}）：${res.stderr || ''}`.trim());
        }
        return;
    }
    throw new Error(`访问 WebDAV 目录失败（HTTP ${probe.stdout || 'unknown'}）：${probe.stderr || ''}`.trim());
}

function uploadFile(filePath, targetUrl, authHeader) {
    const res = runCurl([
        '--fail-with-body',
        '-sS',
        '--retry', '3',
        '--retry-delay', '5',
        '--max-time', '600',
        '-T', filePath,
        targetUrl,
    ], { authHeader });
    if (res.status !== 0) {
        throw new Error(`上传 ${path.basename(filePath)} 失败（退出码 ${res.status}）：${res.stderr || res.stdout}`.trim());
    }
}

function listWebdavDirectory(baseUrl, authHeader) {
    const res = runCurl([
        '--fail-with-body',
        '-sS',
        '--retry', '2',
        '--retry-delay', '3',
        '-X', 'PROPFIND',
        '-H', 'Depth: 1',
        baseUrl,
    ], { authHeader });
    if (res.status !== 0) {
        throw new Error(`读取 WebDAV 目录列表失败（退出码 ${res.status}）：${res.stderr || res.stdout}`.trim());
    }
    return res.stdout || '';
}

function deleteWebdavFile(targetUrl, authHeader) {
    const res = runCurl([
        '-sS',
        '-o', '/dev/null',
        '-w', '%{http_code}',
        '-X', 'DELETE',
        targetUrl,
    ], { authHeader });
    const status = Number.parseInt((res.stdout || '').trim(), 10);
    if (res.status !== 0 || ![200, 202, 204, 404].includes(status)) {
        throw new Error(`删除旧安装包失败（HTTP ${res.stdout || 'unknown'}）：${res.stderr || ''}`.trim());
    }
}

export function main() {
    const rawUrl = process.env.WEBDAV_URL || '';
    if (!rawUrl.trim()) {
        console.log('[webdav-sync] 未配置 WEBDAV_URL Secret，跳过 WebDAV 自动同步。');
        return;
    }

    const releaseTag = process.env.RELEASE_TAG || '';
    if (!isFormalReleaseTag(releaseTag)) {
        console.log(`[webdav-sync] 当前标签 "${releaseTag}" 不是正式版，跳过 WebDAV 自动同步。`);
        return;
    }

    const baseUrl = normalizeWebdavBaseUrl(rawUrl);
    if (!baseUrl) {
        throw new Error('WEBDAV_URL 格式无效，请填写有效的 http:// 或 https:// 目录地址');
    }

    const authHeader = buildBasicAuthHeader(process.env.WEBDAV_USERNAME, process.env.WEBDAV_PASSWORD);
    const assetsDir = path.resolve(process.env.ASSETS_DIR || 'assets');
    const { setupName, setupPath, latestYmlPath } = findUploadTargets(assetsDir);

    ensureWebdavDirectory(baseUrl, authHeader);

    // 必须先传安装包再传 latest.yml，防止客户端读取到新清单时安装包尚未上传完毕
    console.log(`[webdav-sync] 正在上传安装包：${setupName}`);
    uploadFile(setupPath, `${baseUrl}${encodeURIComponent(setupName)}`, authHeader);

    console.log('[webdav-sync] 正在上传更新清单：latest.yml');
    uploadFile(latestYmlPath, `${baseUrl}latest.yml`, authHeader);

    const xml = listWebdavDirectory(baseUrl, authHeader);
    const oldFiles = findObsoleteWebdavInstallers(extractWebdavHrefs(xml), setupName);
    if (oldFiles.length === 0) {
        console.log('[webdav-sync] 目录中无需清理的旧安装包。');
    } else {
        for (const name of oldFiles) {
            console.log(`[webdav-sync] 正在删除旧安装包：${name}`);
            deleteWebdavFile(`${baseUrl}${encodeURIComponent(name)}`, authHeader);
        }
    }

    console.log(`[webdav-sync] 已完成正式版 ${releaseTag} 同步，当前仅保留 ${setupName} 与 latest.yml。`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        main();
    } catch (error) {
        console.error(`[webdav-sync] ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
    }
}
