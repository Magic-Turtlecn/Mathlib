const path = require('node:path');

const DEFAULT_GITHUB_REPO = {
    owner: 'Magic-Turtlecn',
    repo: 'Mathlib',
};

/**
 * 规范化 WebDAV 目录地址：校验 http/https 协议，自动移除误填的 latest.yml 后缀并补齐末尾斜杠。
 * 非法地址返回空字符串。
 */
function normalizeWebdavUrl(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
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

function buildWebdavAuthHeader(username, password) {
    const user = typeof username === 'string' ? username.trim() : '';
    const pass = typeof password === 'string' ? password : '';
    if (!user && !pass) return null;
    return `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;
}

/**
 * 根据 app-config.json 中的 desktopUpdater 配置解析 electron-updater 更新源参数
 */
function resolveUpdaterFeedConfig(appConfig, repoInfo = DEFAULT_GITHUB_REPO) {
    const updater = appConfig && typeof appConfig === 'object' ? appConfig.desktopUpdater : null;
    const channel = updater && updater.channel === 'webdav' ? 'webdav' : 'github';

    if (channel === 'webdav') {
        const url = normalizeWebdavUrl(updater?.webdav?.url);
        if (!url) {
            return {
                channel: 'webdav',
                feedOptions: null,
                requestHeaders: null,
                error: 'INVALID_WEBDAV_URL',
            };
        }
        const authHeader = buildWebdavAuthHeader(updater?.webdav?.username, updater?.webdav?.password);
        return {
            channel: 'webdav',
            feedOptions: {
                provider: 'generic',
                url,
            },
            requestHeaders: authHeader ? { Authorization: authHeader } : null,
            error: null,
        };
    }

    return {
        channel: 'github',
        feedOptions: {
            provider: 'github',
            owner: repoInfo.owner,
            repo: repoInfo.repo,
        },
        requestHeaders: null,
        error: null,
    };
}

/**
 * 规范化语义化版本号并拆分为核心数字段与预发布后缀，支持 "1.0"、"v1.0.1"、"1.2.0-1"
 */
function parseSemver(raw) {
    const clean = String(raw || '').trim().replace(/^v/i, '');
    if (!clean) return null;
    const dashIndex = clean.indexOf('-');
    const coreStr = dashIndex >= 0 ? clean.slice(0, dashIndex) : clean;
    const prerelease = dashIndex >= 0 ? clean.slice(dashIndex + 1) : '';
    const parts = coreStr.split('.').map((p) => Number.parseInt(p, 10));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    while (parts.length < 3) parts.push(0);
    return { core: parts, prerelease, clean };
}

/**
 * 比较两个版本号：a > b 返回 1，a < b 返回 -1，相等返回 0
 */
function compareVersions(a, b) {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (!pa || !pb) return String(a || '').localeCompare(String(b || ''));

    const len = Math.max(pa.core.length, pb.core.length);
    for (let i = 0; i < len; i++) {
        const va = pa.core[i] ?? 0;
        const vb = pb.core[i] ?? 0;
        if (va > vb) return 1;
        if (va < vb) return -1;
    }

    if (!pa.prerelease && pb.prerelease) return 1;
    if (pa.prerelease && !pb.prerelease) return -1;
    if (pa.prerelease === pb.prerelease) return 0;

    const preA = pa.prerelease.split('.');
    const preB = pb.prerelease.split('.');
    const preLen = Math.max(preA.length, preB.length);
    for (let i = 0; i < preLen; i++) {
        if (i >= preA.length) return -1;
        if (i >= preB.length) return 1;
        const na = /^\d+$/.test(preA[i]) ? Number(preA[i]) : null;
        const nb = /^\d+$/.test(preB[i]) ? Number(preB[i]) : null;
        if (na !== null && nb !== null) {
            if (na > nb) return 1;
            if (na < nb) return -1;
        } else {
            const cmp = preA[i].localeCompare(preB[i]);
            if (cmp !== 0) return cmp > 0 ? 1 : -1;
        }
    }
    return 0;
}

/**
 * 判断是否属于跨版本升级（主/次版本跃升，或修订号跨度 > 1）
 */
function isCrossVersionUpgrade(currentVersion, targetVersion) {
    const cur = parseSemver(currentVersion);
    const tgt = parseSemver(targetVersion);
    if (!cur || !tgt) return false;
    if (compareVersions(targetVersion, currentVersion) <= 0) return false;
    if (tgt.core[0] > cur.core[0] || tgt.core[1] > cur.core[1]) return true;
    return tgt.core[2] - cur.core[2] > 1;
}

/**
 * 推断 electron-updater 在当前平台下的更新包缓存目录
 */
function resolveUpdaterDownloadDir({
    platform = process.platform,
    appName = 'mathlib-desktop',
    localAppData = process.env.LOCALAPPDATA,
    homeDir = process.env.USERPROFILE || process.env.HOME || '',
    tempDir = '',
} = {}) {
    if (platform === 'win32') {
        const base = localAppData || (homeDir ? path.join(homeDir, 'AppData', 'Local') : tempDir);
        return path.join(base, `${appName}-updater`, 'pending');
    }
    if (platform === 'darwin') {
        const base = homeDir ? path.join(homeDir, 'Library', 'Application Support', 'Caches') : tempDir;
        return path.join(base, `${appName}-updater`, 'pending');
    }
    const base = process.env.XDG_CACHE_HOME || (homeDir ? path.join(homeDir, '.cache') : tempDir);
    return path.join(base, `${appName}-updater`, 'pending');
}

const NAMED_HTML_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
};

function decodeHtmlEntities(text) {
    return String(text || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
        const lower = entity.toLowerCase();
        if (NAMED_HTML_ENTITIES[lower]) return NAMED_HTML_ENTITIES[lower];
        if (lower.startsWith('#x')) {
            const cp = Number.parseInt(lower.slice(2), 16);
            return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
        }
        if (lower.startsWith('#')) {
            const cp = Number.parseInt(lower.slice(1), 10);
            return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
        }
        return match;
    });
}

function normalizeInlineText(text) {
    return decodeHtmlEntities(text).replace(/[ \t\r]+/g, ' ').trim();
}

function parseSingleReleaseNoteToBlocks(note) {
    const raw = String(note || '').trim();
    if (!raw) return [];

    const hasHtml = /<[a-z][^>]*>/i.test(raw);
    const prepared = hasHtml
        ? raw
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n@@HEADING@@$1\n')
            .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n@@ITEM@@$1\n')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/?(?:p|div|ul|ol|blockquote|section|article|tr|table|thead|tbody)[^>]*>/gi, '\n')
            .replace(/<[^>]+>/g, '')
        : raw;

    const blocks = [];
    for (const rawLine of prepared.split('\n')) {
        const line = normalizeInlineText(rawLine);
        if (!line) continue;
        if (line.startsWith('@@HEADING@@')) {
            const text = normalizeInlineText(line.slice('@@HEADING@@'.length));
            if (text) blocks.push({ type: 'heading', text });
            continue;
        }
        if (line.startsWith('@@ITEM@@')) {
            const text = normalizeInlineText(line.slice('@@ITEM@@'.length));
            if (text) blocks.push({ type: 'item', text });
            continue;
        }
        const mdHeading = line.match(/^#{1,6}\s+(.+)$/);
        if (mdHeading) {
            blocks.push({ type: 'heading', text: normalizeInlineText(mdHeading[1]) });
            continue;
        }
        const mdItem = line.match(/^[-*•]\s+(.+)$/);
        if (mdItem) {
            blocks.push({ type: 'item', text: normalizeInlineText(mdItem[1]) });
            continue;
        }
        blocks.push({ type: 'text', text: line });
    }
    return blocks;
}

/**
 * 将 releaseNotes（HTML 或 Markdown/纯文本）解析为结构化块，供更新窗口安全渲染
 */
function parseReleaseNotesToBlocks(rawNotes) {
    if (typeof rawNotes === 'string') {
        return parseSingleReleaseNoteToBlocks(rawNotes);
    }
    if (Array.isArray(rawNotes)) {
        const blocks = [];
        for (const entry of rawNotes) {
            if (!entry || typeof entry.note !== 'string') continue;
            const entryBlocks = parseSingleReleaseNoteToBlocks(entry.note);
            blocks.push(...entryBlocks);
        }
        return blocks;
    }
    return [];
}

function formatBlocksAsText(blocks) {
    const lines = [];
    for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        if (block.type === 'heading') {
            if (lines.length > 0) lines.push('');
            lines.push(block.text);
        } else if (block.type === 'item') {
            lines.push(`• ${block.text}`);
        } else {
            lines.push(block.text);
        }
    }
    return lines.join('\n').trim();
}

/**
 * 提取 electron-updater 传入的 releaseNotes 并清洗为可读纯文本（去除 HTML 标签与实体噪音）
 */
function formatReleaseNotes(rawNotes) {
    if (typeof rawNotes === 'string') {
        return formatBlocksAsText(parseSingleReleaseNoteToBlocks(rawNotes));
    }
    if (Array.isArray(rawNotes)) {
        return rawNotes
            .map((entry) => (entry && typeof entry.note === 'string'
                ? formatBlocksAsText(parseSingleReleaseNoteToBlocks(entry.note))
                : ''))
            .filter(Boolean)
            .join('\n\n');
    }
    return '';
}

/**
 * 从安装包文件名提取语义化版本号，忽略架构后缀（如 -x64、-arm64）
 */
function extractVersionFromInstallerName(fileName) {
    const match = String(fileName || '').match(
        /(\d+\.\d+\.\d+(?:-(?!x64\b|ia32\b|arm64\b|x86_64\b|universal\b)[0-9A-Za-z.]+)?)/i
    );
    return match ? match[1] : null;
}

/**
 * 筛选更新缓存目录中可安全删除的已安装/过期/残留文件
 */
function findObsoleteUpdaterFiles(entries, currentVersion, { updateInfo = null, forceCleanAll = false } = {}) {
    if (!Array.isArray(entries) || entries.length === 0) return [];
    if (forceCleanAll) return [...entries];

    const pendingVersion = updateInfo?.version || extractVersionFromInstallerName(updateInfo?.fileName);
    const pendingFileExists = Boolean(updateInfo?.fileName && entries.includes(updateInfo.fileName));
    const hasNewerPending = Boolean(
        pendingVersion && pendingFileExists && compareVersions(pendingVersion, currentVersion) > 0
    );

    const obsolete = [];
    for (const name of entries) {
        const lower = String(name).toLowerCase();
        if (lower === 'update-info.json') {
            if (!hasNewerPending) obsolete.push(name);
            continue;
        }
        if (
            lower.endsWith('.tmp')
            || lower.endsWith('.part')
            || lower.endsWith('.partial')
            || lower.endsWith('.download')
            || lower.startsWith('temp-')
        ) {
            obsolete.push(name);
            continue;
        }
        const fileVer = extractVersionFromInstallerName(name);
        if (fileVer) {
            if (compareVersions(fileVer, currentVersion) <= 0) {
                obsolete.push(name);
            }
            continue;
        }
        if (!hasNewerPending) {
            obsolete.push(name);
        }
    }
    return obsolete;
}

module.exports = {
    parseSemver,
    compareVersions,
    isCrossVersionUpgrade,
    resolveUpdaterDownloadDir,
    parseReleaseNotesToBlocks,
    formatReleaseNotes,
    extractVersionFromInstallerName,
    findObsoleteUpdaterFiles,
    normalizeWebdavUrl,
    buildWebdavAuthHeader,
    resolveUpdaterFeedConfig,
};
