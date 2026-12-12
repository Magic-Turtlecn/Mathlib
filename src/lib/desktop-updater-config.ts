/**
 * 桌面端自动更新源配置与校验工具
 * 支持在 GitHub Releases（海外直连）与 WebDAV（国内网盘，如坚果云）之间切换。
 */

export const DESKTOP_UPDATE_CHANNELS = ['github', 'webdav'] as const;

export type DesktopUpdateChannel = (typeof DESKTOP_UPDATE_CHANNELS)[number];

export interface DesktopUpdaterWebdavConfig {
    url?: string;
    username?: string;
    password?: string;
}

export interface DesktopUpdaterConfig {
    channel: DesktopUpdateChannel;
    webdav?: DesktopUpdaterWebdavConfig;
}

export const DEFAULT_DESKTOP_UPDATER_CONFIG: DesktopUpdaterConfig = {
    channel: 'github',
    webdav: {
        url: '',
        username: '',
        password: '',
    },
};

export function isValidUpdateChannel(value: unknown): value is DesktopUpdateChannel {
    return value === 'github' || value === 'webdav';
}

/**
 * 规范化 WebDAV 目录地址：校验 http/https 协议，自动移除误填的 latest.yml 后缀并补齐末尾斜杠。
 * 非法地址返回空字符串。
 */
export function normalizeWebdavUrl(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';

    let parsed: URL;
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

export function isValidWebdavUrl(raw: unknown): boolean {
    return normalizeWebdavUrl(raw) !== '';
}

export function buildWebdavAuthHeader(username?: string, password?: string): string | null {
    const user = (username || '').trim();
    const pass = password || '';
    if (!user && !pass) return null;
    return `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;
}

/** 从 electron-updater 的 latest.yml 文本中提取版本号；非合法清单返回 null */
export function parseLatestYmlVersion(yamlText: string): string | null {
    if (typeof yamlText !== 'string' || !yamlText.trim()) return null;
    // 排除误返回 HTML 登录页/错误页但状态码为 200 的情况
    if (/^\s*<!doctype\s+html|^\s*<html/i.test(yamlText)) return null;
    const match = yamlText.match(/^version:\s*['"]?(\d+\.\d+[^\s'"#\r\n]*)['"]?\s*(?:#.*)?$/m);
    return match ? match[1] : null;
}
