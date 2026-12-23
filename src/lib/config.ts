import fs from "fs";
import path from "path";
import { createLogger } from "./logger";
import { DEFAULT_TIME_ZONE, isValidTimeZone } from "./date-time";
import {
    DEFAULT_DESKTOP_UPDATER_CONFIG,
    isValidUpdateChannel,
    normalizeWebdavUrl,
} from "./desktop-updater-config";
import type { DesktopUpdaterConfig } from "./desktop-updater-config";

const logger = createLogger("config");

const CONFIG_FILE_PATH = path.join(process.env.CONFIG_DIR || path.join(process.cwd(), "config"), "app-config.json");

export interface AppConfig {
    timeZone?: string;
    desktopUpdater?: DesktopUpdaterConfig;
}

const DEFAULT_CONFIG: AppConfig = {
    timeZone: DEFAULT_TIME_ZONE,
    desktopUpdater: DEFAULT_DESKTOP_UPDATER_CONFIG,
};

function mergeDesktopUpdaterConfig(
    base?: DesktopUpdaterConfig,
    override?: Partial<DesktopUpdaterConfig>,
): DesktopUpdaterConfig {
    const channel = isValidUpdateChannel(override?.channel)
        ? override.channel
        : isValidUpdateChannel(base?.channel) ? base.channel : "github";
    const rawUrl = override?.webdav?.url ?? base?.webdav?.url ?? "";
    const trimmedUrl = typeof rawUrl === "string" ? rawUrl.trim() : "";
    const normalizedUrl = trimmedUrl ? normalizeWebdavUrl(trimmedUrl) : "";
    const rawUsername = override?.webdav?.username ?? base?.webdav?.username ?? "";
    const rawPassword = override?.webdav?.password ?? base?.webdav?.password ?? "";

    return {
        channel,
        webdav: {
            url: normalizedUrl,
            username: typeof rawUsername === "string" ? rawUsername.trim() : "",
            password: typeof rawPassword === "string" ? rawPassword : "",
        },
    };
}

function readConfigFile(): string | null {
    try {
        return fs.readFileSync(CONFIG_FILE_PATH, "utf-8");
    } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
        throw error;
    }
}

function writeConfigFile(config: unknown): void {
    fs.mkdirSync(path.dirname(CONFIG_FILE_PATH), { recursive: true });
    const tmp = `${CONFIG_FILE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2));
    fs.renameSync(tmp, CONFIG_FILE_PATH);
}

export function getAppConfig(): AppConfig {
    let fileContent: string | null;
    try {
        fileContent = readConfigFile();
    } catch (error) {
        logger.error({ error }, "Failed to read config file");
        return DEFAULT_CONFIG;
    }
    if (fileContent !== null) {
        try {
            const userConfig = JSON.parse(fileContent) as Record<string, unknown>;
            return {
                timeZone: typeof userConfig.timeZone === "string" && isValidTimeZone(userConfig.timeZone)
                    ? userConfig.timeZone.trim()
                    : DEFAULT_TIME_ZONE,
                desktopUpdater: mergeDesktopUpdaterConfig(
                    DEFAULT_CONFIG.desktopUpdater,
                    userConfig.desktopUpdater as Partial<DesktopUpdaterConfig> | undefined,
                ),
            };
        } catch (error) {
            logger.error({ error }, "Failed to read config file");
            return DEFAULT_CONFIG;
        }
    }
    return DEFAULT_CONFIG;
}

export function updateAppConfig(newConfig: Partial<AppConfig>): AppConfig {
    if (newConfig.timeZone !== undefined && !isValidTimeZone(newConfig.timeZone)) {
        throw new Error("INVALID_TIME_ZONE");
    }
    if (newConfig.desktopUpdater !== undefined) {
        const nextUpdater = newConfig.desktopUpdater;
        if (nextUpdater.channel !== undefined && !isValidUpdateChannel(nextUpdater.channel)) {
            throw new Error("INVALID_UPDATER_CHANNEL");
        }
        const rawUrl = nextUpdater.webdav?.url;
        if (rawUrl !== undefined && typeof rawUrl !== "string") {
            throw new Error("INVALID_WEBDAV_URL");
        }
        if (typeof rawUrl === "string" && rawUrl.trim() && !normalizeWebdavUrl(rawUrl)) {
            throw new Error("INVALID_WEBDAV_URL");
        }
    }
    const currentConfig = getAppConfig();
    const mergedUpdater = mergeDesktopUpdaterConfig(currentConfig.desktopUpdater, newConfig.desktopUpdater);
    if (newConfig.desktopUpdater !== undefined && mergedUpdater.channel === "webdav" && !mergedUpdater.webdav?.url) {
        throw new Error("INVALID_WEBDAV_URL");
    }
    const updatedConfig: AppConfig = {
        timeZone: newConfig.timeZone?.trim() ?? currentConfig.timeZone ?? DEFAULT_TIME_ZONE,
        desktopUpdater: mergedUpdater,
    };

    try {
        writeConfigFile(updatedConfig);
        return updatedConfig;
    } catch (error) {
        logger.error({ error }, "Failed to write config file");
        throw error;
    }
}

export function getAppTimeZone(): string {
    return getAppConfig().timeZone || DEFAULT_TIME_ZONE;
}
