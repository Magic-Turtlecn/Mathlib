import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireAdmin } from "@/lib/auth-utils";
import { getAppConfig, updateAppConfig } from "@/lib/config";
import { badRequest, forbidden, internalError, unauthorized } from "@/lib/api-errors";
import { createLogger } from "@/lib/logger";
import type { OpenAIInstance } from "@/types/api";
import { isValidTimeZone } from "@/lib/date-time";
import { isValidUpdateChannel, normalizeWebdavUrl } from "@/lib/desktop-updater-config";
import { VENDOR_PROVIDER_IDS } from "@/lib/ai/vendor-presets";

const logger = createLogger('api:settings');

export const dynamic = 'force-dynamic';

export async function GET() {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
        return unauthorized("Authentication required");
    }

    const config = getAppConfig();
    // 完整配置（含 API Key）只给管理员；普通用户只需要页面用到的非敏感字段
    if (!requireAdmin(session)) {
        return NextResponse.json({ aiProvider: config.aiProvider, timeouts: config.timeouts, timeZone: config.timeZone });
    }
    return NextResponse.json(config);
}

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
        return unauthorized("Authentication required");
    }
    if (!requireAdmin(session)) {
        return forbidden("Admin access required");
    }

    try {
        const body = await req.json();
        if (body.timeZone !== undefined) {
            if (!isValidTimeZone(body.timeZone)) return badRequest('INVALID_TIME_ZONE');
            body.timeZone = body.timeZone.trim();
        }
        if (body.aiDailyLimit !== undefined && !(Number.isInteger(body.aiDailyLimit) && body.aiDailyLimit >= 0)) {
            return badRequest('INVALID_AI_DAILY_LIMIT');
        }
        const currentConfig = getAppConfig();

        if (body.desktopUpdater !== undefined) {
            if (!body.desktopUpdater || typeof body.desktopUpdater !== 'object' || Array.isArray(body.desktopUpdater)) {
                return badRequest('INVALID_UPDATER_CONFIG');
            }
            if (body.desktopUpdater.channel !== undefined && !isValidUpdateChannel(body.desktopUpdater.channel)) {
                return badRequest('INVALID_UPDATER_CHANNEL');
            }
            if (body.desktopUpdater.webdav !== undefined) {
                if (!body.desktopUpdater.webdav || typeof body.desktopUpdater.webdav !== 'object' || Array.isArray(body.desktopUpdater.webdav)) {
                    return badRequest('INVALID_WEBDAV_CONFIG');
                }
                if (body.desktopUpdater.webdav.password === '********') {
                    body.desktopUpdater.webdav.password = currentConfig.desktopUpdater?.webdav?.password || '';
                }
                if (body.desktopUpdater.webdav.url !== undefined) {
                    if (typeof body.desktopUpdater.webdav.url !== 'string') {
                        return badRequest('INVALID_WEBDAV_URL');
                    }
                    const trimmed = body.desktopUpdater.webdav.url.trim();
                    if (trimmed) {
                        const normalized = normalizeWebdavUrl(trimmed);
                        if (!normalized) return badRequest('INVALID_WEBDAV_URL');
                        body.desktopUpdater.webdav.url = normalized;
                    } else {
                        body.desktopUpdater.webdav.url = '';
                    }
                }
            }
            const effectiveChannel = body.desktopUpdater.channel ?? currentConfig.desktopUpdater?.channel ?? 'github';
            const effectiveUrl = body.desktopUpdater.webdav?.url !== undefined
                ? body.desktopUpdater.webdav.url
                : (currentConfig.desktopUpdater?.webdav?.url || '');
            if (effectiveChannel === 'webdav' && !normalizeWebdavUrl(effectiveUrl)) {
                return badRequest('INVALID_WEBDAV_URL');
            }
        }

        // Don't save masked keys if they somehow get sent back (for Gemini)
        if (body.gemini?.apiKey === '********') {
            // 保留原有的 API Key
            body.gemini.apiKey = currentConfig.gemini?.apiKey;
        }

        // For OpenAI instances, preserve original keys for masked entries
        if (body.openai?.instances) {
            const currentInstances = currentConfig.openai?.instances || [];
            body.openai.instances = body.openai.instances.map((instance: OpenAIInstance) => {
                if (instance.apiKey === '********') {
                    // 查找原有实例并保留其 API Key
                    const originalInstance = currentInstances.find((i: OpenAIInstance) => i.id === instance.id);
                    return {
                        ...instance,
                        apiKey: originalInstance?.apiKey || '',
                    };
                }
                return instance;
            });
        }

        // For Azure, preserve original key if masked
        if (body.azure?.apiKey === '********') {
            body.azure.apiKey = currentConfig.azure?.apiKey;
        }

        if (body.anthropic?.apiKey === '********') {
            body.anthropic.apiKey = currentConfig.anthropic?.apiKey;
        }

        for (const id of VENDOR_PROVIDER_IDS) {
            if (body[id]?.apiKey === '********') {
                body[id].apiKey = currentConfig[id]?.apiKey;
            }
        }

        const updatedConfig = updateAppConfig(body);
        return NextResponse.json(updatedConfig);
    } catch (error) {
        logger.error({ error }, 'Failed to update settings');
        return internalError("Failed to update settings");
    }
}


