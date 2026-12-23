import { NextResponse } from "next/server";
import { getAppConfig, updateAppConfig } from "@/lib/config";
import { badRequest, internalError } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import { isValidTimeZone } from "@/lib/date-time";
import { isValidUpdateChannel, normalizeWebdavUrl } from "@/lib/desktop-updater-config";

const logger = createLogger("api:settings");

export const dynamic = "force-dynamic";

export async function GET() {
    return NextResponse.json(getAppConfig());
}

export async function POST(req: Request) {
    try {
        const body = await req.json();
        if (body.timeZone !== undefined) {
            if (!isValidTimeZone(body.timeZone)) return badRequest("INVALID_TIME_ZONE");
            body.timeZone = body.timeZone.trim();
        }
        const currentConfig = getAppConfig();

        if (body.desktopUpdater !== undefined) {
            if (!body.desktopUpdater || typeof body.desktopUpdater !== "object" || Array.isArray(body.desktopUpdater)) {
                return badRequest("INVALID_UPDATER_CONFIG");
            }
            if (body.desktopUpdater.channel !== undefined && !isValidUpdateChannel(body.desktopUpdater.channel)) {
                return badRequest("INVALID_UPDATER_CHANNEL");
            }
            if (body.desktopUpdater.webdav !== undefined) {
                if (!body.desktopUpdater.webdav || typeof body.desktopUpdater.webdav !== "object" || Array.isArray(body.desktopUpdater.webdav)) {
                    return badRequest("INVALID_WEBDAV_CONFIG");
                }
                if (body.desktopUpdater.webdav.password === "********") {
                    body.desktopUpdater.webdav.password = currentConfig.desktopUpdater?.webdav?.password || "";
                }
                if (body.desktopUpdater.webdav.url !== undefined) {
                    if (typeof body.desktopUpdater.webdav.url !== "string") {
                        return badRequest("INVALID_WEBDAV_URL");
                    }
                    const trimmed = body.desktopUpdater.webdav.url.trim();
                    if (trimmed) {
                        const normalized = normalizeWebdavUrl(trimmed);
                        if (!normalized) return badRequest("INVALID_WEBDAV_URL");
                        body.desktopUpdater.webdav.url = normalized;
                    } else {
                        body.desktopUpdater.webdav.url = "";
                    }
                }
            }
            const effectiveChannel = body.desktopUpdater.channel ?? currentConfig.desktopUpdater?.channel ?? "github";
            const effectiveUrl = body.desktopUpdater.webdav?.url !== undefined
                ? body.desktopUpdater.webdav.url
                : (currentConfig.desktopUpdater?.webdav?.url || "");
            if (effectiveChannel === "webdav" && !normalizeWebdavUrl(effectiveUrl)) {
                return badRequest("INVALID_WEBDAV_URL");
            }
        }

        const payload = {
            ...(body.timeZone !== undefined ? { timeZone: body.timeZone } : {}),
            ...(body.desktopUpdater !== undefined ? { desktopUpdater: body.desktopUpdater } : {}),
        };

        const updatedConfig = updateAppConfig(payload);
        return NextResponse.json(updatedConfig);
    } catch (error) {
        logger.error({ error }, "Failed to update settings");
        return internalError("Failed to update settings");
    }
}
