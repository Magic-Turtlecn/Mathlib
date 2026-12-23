import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from './logger';
import { extractZipFile } from './zip-extract';

const logger = createLogger('geogebra-bundle');

/** GeoGebra 官方自托管离线包地址（Math Apps Bundle） */
export const GEOGEBRA_BUNDLE_DOWNLOAD_URL = 'https://download.geogebra.org/package/geogebra-math-apps-bundle';
export const GEOGEBRA_ONLINE_DEPLOY_URL = 'https://www.geogebra.org/apps/deployggb.js';
export const GEOGEBRA_LOCAL_DEPLOY_URL = '/api/geogebra-bundle/assets/deployggb.js';

const META_FILE_NAME = 'meta.json';
const MAX_DOWNLOAD_BYTES = 200 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([
    '.js', '.mjs', '.css', '.html', '.htm',
    '.svg', '.png', '.gif', '.jpg', '.jpeg', '.webp', '.ico',
    '.woff', '.woff2', '.ttf', '.otf', '.eot', '.cur',
    '.json', '.wasm', '.properties', '.txt', '.xml',
]);

const CONTENT_TYPES: Record<string, string> = {
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.eot': 'application/vnd.ms-fontobject',
    '.cur': 'image/x-icon',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.properties': 'text/plain; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
};

export type GeogebraBundlePhase = 'idle' | 'downloading' | 'extracting' | 'error';

export interface GeogebraBundleMeta {
    version: string | null;
    downloadedAt: string;
    sizeBytes: number;
    codebaseRelPath: string; // 如 "HTML5/5.0/web3d"
    sourceUrl: string;
}

export interface GeogebraBundleStatus {
    installed: boolean;
    phase: GeogebraBundlePhase;
    percent: number;
    downloadedBytes: number;
    totalBytes: number;
    sizeBytes: number;
    version: string | null;
    downloadedAt: string | null;
    cacheDir: string;
    deployScriptUrl: string | null;
    codebaseUrl: string | null;
    error: string | null;
}

interface RuntimeState {
    phase: GeogebraBundlePhase;
    percent: number;
    downloadedBytes: number;
    totalBytes: number;
    error: string | null;
    abortController: AbortController | null;
    taskPromise: Promise<void> | null;
}

declare global {
    var __mathlibGgbBundleState: RuntimeState | undefined;
}

function getRuntimeState(): RuntimeState {
    if (!globalThis.__mathlibGgbBundleState) {
        globalThis.__mathlibGgbBundleState = {
            phase: 'idle',
            percent: 0,
            downloadedBytes: 0,
            totalBytes: 0,
            error: null,
            abortController: null,
            taskPromise: null,
        };
    }
    return globalThis.__mathlibGgbBundleState;
}

/** 复用桌面端/安装包的 userData/data 数据目录约定 */
export function resolveDataRootDir(): string {
    if (process.env.WRONG_NOTEBOOK_HOME) {
        return path.resolve(process.env.WRONG_NOTEBOOK_HOME);
    }
    if (process.env.CONFIG_DIR) {
        return path.resolve(path.dirname(process.env.CONFIG_DIR));
    }
    return path.resolve(process.cwd(), 'data');
}

export function getGeogebraBaseDir(): string {
    return path.join(resolveDataRootDir(), 'geogebra');
}

export function getGeogebraBundleDir(): string {
    return path.join(getGeogebraBaseDir(), 'bundle');
}

function getMetaPath(): string {
    return path.join(getGeogebraBaseDir(), META_FILE_NAME);
}

function readBundleMeta(): GeogebraBundleMeta | null {
    const metaPath = getMetaPath();
    if (!fs.existsSync(metaPath)) return null;
    try {
        const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<GeogebraBundleMeta>;
        if (!raw || typeof raw.codebaseRelPath !== 'string' || !raw.codebaseRelPath.trim()) {
            return null;
        }
        return {
            version: typeof raw.version === 'string' ? raw.version : null,
            downloadedAt: typeof raw.downloadedAt === 'string' ? raw.downloadedAt : new Date().toISOString(),
            sizeBytes: typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes) ? raw.sizeBytes : 0,
            codebaseRelPath: raw.codebaseRelPath.replace(/^\/+|\/+$/g, ''),
            sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : GEOGEBRA_BUNDLE_DOWNLOAD_URL,
        };
    } catch {
        return null;
    }
}

function findDirContainingDeployScript(rootDir: string, depth = 0): string | null {
    if (depth > 3 || !fs.existsSync(rootDir)) return null;
    if (fs.existsSync(path.join(rootDir, 'deployggb.js'))) {
        return rootDir;
    }
    for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const hit = findDirContainingDeployScript(path.join(rootDir, entry.name), depth + 1);
        if (hit) return hit;
    }
    return null;
}

function detectCodebaseRelPath(bundleDir: string): string | null {
    const candidates = [
        'HTML5/5.0/web3d',
        'HTML5/5.0/web',
        'HTML5/5.0/webSimple',
    ];
    for (const rel of candidates) {
        const full = path.join(bundleDir, ...rel.split('/'));
        if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
            return rel;
        }
    }
    // 兼容未来版本号从 5.0 升为其他版本目录
    const html5Dir = path.join(bundleDir, 'HTML5');
    if (fs.existsSync(html5Dir)) {
        for (const ver of fs.readdirSync(html5Dir, { withFileTypes: true })) {
            if (!ver.isDirectory()) continue;
            for (const flavor of ['web3d', 'web', 'webSimple']) {
                const candidate = path.join(html5Dir, ver.name, flavor);
                if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
                    return `HTML5/${ver.name}/${flavor}`;
                }
            }
        }
    }
    return null;
}

function extractVersionFromDeployScript(deployScriptPath: string): string | null {
    try {
        const text = fs.readFileSync(deployScriptPath, 'utf8').slice(0, 6000);
        const match = text.match(/deployggb\.js\?ver=([0-9.-]+)/i)
            || text.match(/HTML5\/5\.0\/web3d\/.*?([56]\.[0-9]+\.[0-9]+)/i)
            || text.match(/version\s*[:=]\s*["']([0-9]+\.[0-9]+(?:\.[0-9]+)?)["']/i);
        return match ? match[1] : null;
    } catch {
        return null;
    }
}

function computeDirSize(dir: string): number {
    if (!fs.existsSync(dir)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) total += computeDirSize(full);
        else if (entry.isFile()) total += fs.statSync(full).size;
    }
    return total;
}

/**
 * 保留 deployggb.js 及 HTML5/<ver>/ 下的公共资源（如 css/、web3d/），
 * 跳过重复的 web / webSimple 变体以节省磁盘空间。
 */
function shouldExtractEntry(entryPath: string): boolean {
    const unified = entryPath.replace(/\\/g, '/');
    if (/(?:^|\/)deployggb\.js$/i.test(unified)) return true;
    if (/(?:^|\/)HTML5\/[^/]+\//i.test(unified)) {
        // 避免只跳过 web/ 与 webSimple/，保留 css/ 等所有公共资源与 web3d/
        if (/(?:^|\/)HTML5\/[^/]+\/(?:web|webSimple)\//i.test(unified)) {
            return false;
        }
        return true;
    }
    return false;
}

/** 去掉 zip 顶层多余目录前缀（如 GeoGebra/），让 deployggb.js 位于 bundle 根目录 */
function stripBundleRootPrefix(entryPath: string): string | null {
    const unified = entryPath.replace(/\\/g, '/');
    const htmlIdx = unified.search(/(?:^|\/)(deployggb\.js|HTML5\/)/i);
    if (htmlIdx === -1) return null;
    const stripped = unified[htmlIdx] === '/' ? unified.slice(htmlIdx + 1) : unified.slice(htmlIdx);
    // 优先只落盘 web3d（完整支持 2D + 3D + Classic），若上游后续去掉 web3d 再回退
    return stripped;
}

export function getGeogebraBundleStatus(): GeogebraBundleStatus {
    const state = getRuntimeState();
    const bundleDir = getGeogebraBundleDir();
    const deployPath = path.join(bundleDir, 'deployggb.js');
    const meta = readBundleMeta();
    const codebaseRelPath = meta?.codebaseRelPath || detectCodebaseRelPath(bundleDir);
    const hasCoreDir = Boolean(codebaseRelPath)
        && fs.existsSync(path.join(bundleDir, ...(codebaseRelPath || '').split('/')));
    // 同时校验同级 css/ 目录，防止旧版残缺缓存缺少样式表导致 GeoGebra 卡死在加载中
    const html5VerRel = codebaseRelPath ? codebaseRelPath.split('/').slice(0, 2).join('/') : '';
    const hasCssDir = !html5VerRel
        || fs.existsSync(path.join(bundleDir, ...html5VerRel.split('/'), 'css'));
    const installed = fs.existsSync(deployPath) && hasCoreDir && hasCssDir;

    return {
        installed,
        phase: state.phase,
        percent: state.percent,
        downloadedBytes: state.downloadedBytes,
        totalBytes: state.totalBytes,
        sizeBytes: installed ? (meta?.sizeBytes || 0) : 0,
        version: installed ? (meta?.version ?? null) : null,
        downloadedAt: installed ? (meta?.downloadedAt ?? null) : null,
        cacheDir: bundleDir,
        deployScriptUrl: installed ? GEOGEBRA_LOCAL_DEPLOY_URL : null,
        codebaseUrl: installed && codebaseRelPath
            ? `/api/geogebra-bundle/assets/${codebaseRelPath}/`
            : null,
        error: state.error,
    };
}

function pruneUnneededFlavors(bundleDir: string, keepRelPath: string) {
    const html5Dir = path.join(bundleDir, 'HTML5');
    if (!fs.existsSync(html5Dir)) return;
    const keepFull = path.resolve(bundleDir, ...keepRelPath.split('/'));
    for (const ver of fs.readdirSync(html5Dir, { withFileTypes: true })) {
        if (!ver.isDirectory()) continue;
        const verDir = path.join(html5Dir, ver.name);
        for (const sub of fs.readdirSync(verDir, { withFileTypes: true })) {
            if (!sub.isDirectory()) continue;
            const candidate = path.resolve(verDir, sub.name);
            if (candidate !== keepFull && ['web3d', 'webSimple', 'web'].includes(sub.name)) {
                fs.rmSync(candidate, { recursive: true, force: true });
            }
        }
    }
}

async function runBundleDownload(): Promise<void> {
    const state = getRuntimeState();
    const baseDir = getGeogebraBaseDir();
    const bundleDir = getGeogebraBundleDir();
    const tmpZipPath = path.join(baseDir, 'bundle.download.tmp.zip');
    const tmpExtractDir = path.join(baseDir, 'bundle.extract.tmp');

    fs.mkdirSync(baseDir, { recursive: true });
    fs.rmSync(tmpZipPath, { force: true });
    fs.rmSync(tmpExtractDir, { recursive: true, force: true });

    const abortController = new AbortController();
    state.abortController = abortController;
    state.phase = 'downloading';
    state.percent = 0;
    state.downloadedBytes = 0;
    state.totalBytes = 0;
    state.error = null;

    try {
        logger.info({ url: GEOGEBRA_BUNDLE_DOWNLOAD_URL }, 'Starting GeoGebra offline bundle download');
        const response = await fetch(GEOGEBRA_BUNDLE_DOWNLOAD_URL, {
            redirect: 'follow',
            signal: abortController.signal,
        });
        if (!response.ok || !response.body) {
            throw new Error(`HTTP_${response.status}`);
        }

        const contentLengthHeader = response.headers.get('content-length');
        const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
        if (Number.isFinite(totalBytes) && totalBytes > 0) {
            state.totalBytes = totalBytes;
        }
        if (state.totalBytes > MAX_DOWNLOAD_BYTES) {
            throw new Error('BUNDLE_TOO_LARGE');
        }

        const fileStream = fs.createWriteStream(tmpZipPath);
        const reader = response.body.getReader();
        let downloaded = 0;

        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (!value) continue;
                downloaded += value.byteLength;
                if (downloaded > MAX_DOWNLOAD_BYTES) {
                    throw new Error('BUNDLE_TOO_LARGE');
                }
                await new Promise<void>((resolve, reject) => {
                    fileStream.write(value, (err) => (err ? reject(err) : resolve()));
                });
                state.downloadedBytes = downloaded;
                if (state.totalBytes > 0) {
                    state.percent = Math.min(85, Math.round((downloaded / state.totalBytes) * 85));
                }
            }
            await new Promise<void>((resolve, reject) => {
                fileStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
            });
        } catch (err) {
            fileStream.destroy();
            throw err;
        }

        if (abortController.signal.aborted) {
            throw new Error('ABORTED');
        }

        state.phase = 'extracting';
        state.percent = 86;
        logger.info({ downloadedBytes: downloaded }, 'Extracting GeoGebra offline bundle');

        extractZipFile(tmpZipPath, tmpExtractDir, {
            filter: shouldExtractEntry,
            mapPath: stripBundleRootPrefix,
            onProgress: (done, total) => {
                if (total > 0) {
                    state.percent = Math.min(98, 86 + Math.round((done / total) * 12));
                }
            },
        });

        const detectedRoot = findDirContainingDeployScript(tmpExtractDir);
        if (!detectedRoot) {
            throw new Error('MISSING_DEPLOY_SCRIPT');
        }
        const codebaseRelPath = detectCodebaseRelPath(detectedRoot);
        if (!codebaseRelPath) {
            throw new Error('MISSING_HTML5_CODEBASE');
        }

        pruneUnneededFlavors(detectedRoot, codebaseRelPath);
        const sizeBytes = computeDirSize(detectedRoot);
        const version = extractVersionFromDeployScript(path.join(detectedRoot, 'deployggb.js'));

        // 先切换备份目录再替换，避免解压中断毁坏原有可用离线包
        const backupDir = path.join(baseDir, 'bundle.old.tmp');
        fs.rmSync(backupDir, { recursive: true, force: true });
        if (fs.existsSync(bundleDir)) {
            fs.renameSync(bundleDir, backupDir);
        }
        try {
            fs.renameSync(detectedRoot, bundleDir);
            fs.rmSync(backupDir, { recursive: true, force: true });
        } catch (swapErr) {
            if (fs.existsSync(backupDir) && !fs.existsSync(bundleDir)) {
                fs.renameSync(backupDir, bundleDir);
            }
            throw swapErr;
        }

        const meta: GeogebraBundleMeta = {
            version,
            downloadedAt: new Date().toISOString(),
            sizeBytes,
            codebaseRelPath,
            sourceUrl: GEOGEBRA_BUNDLE_DOWNLOAD_URL,
        };
        fs.writeFileSync(getMetaPath(), JSON.stringify(meta, null, 2), 'utf8');

        state.phase = 'idle';
        state.percent = 100;
        state.error = null;
        logger.info({ version, codebaseRelPath, sizeBytes }, 'GeoGebra offline bundle ready');
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'ABORTED' || abortController.signal.aborted) {
            state.phase = 'idle';
            state.percent = 0;
            state.error = null;
        } else {
            state.phase = 'error';
            state.error = message;
            logger.error({ error: message }, 'Failed to download GeoGebra offline bundle');
        }
    } finally {
        state.abortController = null;
        state.taskPromise = null;
        fs.rmSync(tmpZipPath, { force: true });
        fs.rmSync(tmpExtractDir, { recursive: true, force: true });
    }
}

export function startGeogebraBundleDownload(): GeogebraBundleStatus {
    const state = getRuntimeState();
    if (!state.taskPromise) {
        state.taskPromise = runBundleDownload();
    }
    return getGeogebraBundleStatus();
}

export function removeGeogebraBundle(): GeogebraBundleStatus {
    const state = getRuntimeState();
    if (state.abortController) {
        state.abortController.abort();
    }
    const baseDir = getGeogebraBaseDir();
    fs.rmSync(getGeogebraBundleDir(), { recursive: true, force: true });
    fs.rmSync(getMetaPath(), { force: true });
    fs.rmSync(path.join(baseDir, 'bundle.download.tmp.zip'), { force: true });
    fs.rmSync(path.join(baseDir, 'bundle.extract.tmp'), { recursive: true, force: true });
    state.phase = 'idle';
    state.percent = 0;
    state.downloadedBytes = 0;
    state.totalBytes = 0;
    state.error = null;
    return getGeogebraBundleStatus();
}

/** 安全解析离线包静态资源路径并校验白名单扩展名，防止路径穿越 */
export function resolveBundleAssetPath(segments: string[]): { filePath: string; contentType: string } | null {
    if (!Array.isArray(segments) || segments.length === 0) return null;
    for (const seg of segments) {
        if (!seg || seg === '.' || seg === '..' || seg.includes('/') || seg.includes('\\') || seg.includes('\0')) {
            return null;
        }
    }
    const bundleRoot = path.resolve(getGeogebraBundleDir());
    const targetPath = path.resolve(bundleRoot, ...segments);
    if (!targetPath.startsWith(bundleRoot + path.sep)) return null;
    const ext = path.extname(targetPath).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) return null;
    if (!fs.existsSync(targetPath)) return null;
    try {
        const stat = fs.statSync(targetPath);
        if (!stat.isFile()) return null;
    } catch {
        return null;
    }
    return {
        filePath: targetPath,
        contentType: CONTENT_TYPES[ext] || 'application/octet-stream',
    };
}
