const path = require('node:path');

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

/**
 * 提取 electron-updater 传入的 releaseNotes 文本
 */
function formatReleaseNotes(rawNotes) {
    if (typeof rawNotes === 'string') return rawNotes.trim();
    if (Array.isArray(rawNotes)) {
        return rawNotes
            .map((entry) => (entry && typeof entry.note === 'string' ? entry.note.trim() : ''))
            .filter(Boolean)
            .join('\n\n');
    }
    return '';
}

module.exports = {
    parseSemver,
    compareVersions,
    isCrossVersionUpgrade,
    resolveUpdaterDownloadDir,
    formatReleaseNotes,
};
