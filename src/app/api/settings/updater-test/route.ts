import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireAdmin } from "@/lib/auth-utils";
import { getAppConfig } from "@/lib/config";
import { badRequest, forbidden, unauthorized } from "@/lib/api-errors";
import { PROJECT_REPO_URL } from "@/lib/constants/project";
import {
    buildWebdavAuthHeader,
    isValidUpdateChannel,
    normalizeWebdavUrl,
    parseLatestYmlVersion,
} from "@/lib/desktop-updater-config";
import { getErrorMessage } from "@/lib/error-message";
import { createLogger } from "@/lib/logger";

const logger = createLogger('api:settings:updater-test');

export const dynamic = 'force-dynamic';

const GITHUB_LATEST_YML_URL = `${PROJECT_REPO_URL}/releases/latest/download/latest.yml`;

export interface UpdaterTestResponse {
    ok: boolean;
    channel: 'github' | 'webdav';
    version?: string;
    status?: number;
    code?: 'AUTH_FAILED' | 'MANIFEST_NOT_FOUND' | 'INVALID_MANIFEST' | 'HTTP_ERROR' | 'NETWORK_ERROR';
    message?: string;
}

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
        return unauthorized("Authentication required");
    }
    if (!requireAdmin(session)) {
        return forbidden("Admin access required");
    }

    let body: {
        channel?: unknown;
        webdav?: { url?: unknown; username?: unknown; password?: unknown };
    };
    try {
        body = await req.json();
    } catch {
        return badRequest('INVALID_JSON');
    }

    const channel = body?.channel;
    if (!isValidUpdateChannel(channel)) {
        return badRequest('INVALID_UPDATER_CHANNEL');
    }

    const currentConfig = getAppConfig();
    let targetUrl = GITHUB_LATEST_YML_URL;
    const headers: Record<string, string> = {
        'User-Agent': 'Mathlib-Updater-Test',
        'Accept': 'text/yaml, text/plain, */*',
    };

    if (channel === 'webdav') {
        const normalizedBase = normalizeWebdavUrl(body.webdav?.url);
        if (!normalizedBase) {
            return badRequest('INVALID_WEBDAV_URL');
        }
        targetUrl = `${normalizedBase}latest.yml`;
        const username = typeof body.webdav?.username === 'string' ? body.webdav.username : '';
        const rawPassword = typeof body.webdav?.password === 'string' ? body.webdav.password : '';
        const password = rawPassword === '********'
            ? (currentConfig.desktopUpdater?.webdav?.password || '')
            : rawPassword;
        const authHeader = buildWebdavAuthHeader(username, password);
        if (authHeader) {
            headers['Authorization'] = authHeader;
        }
    }

    try {
        const response = await fetch(targetUrl, {
            method: 'GET',
            headers,
            signal: AbortSignal.timeout(10_000),
            cache: 'no-store',
        });

        if (!response.ok) {
            const code = response.status === 401 || response.status === 403
                ? 'AUTH_FAILED'
                : response.status === 404
                    ? 'MANIFEST_NOT_FOUND'
                    : 'HTTP_ERROR';
            return NextResponse.json<UpdaterTestResponse>({
                ok: false,
                channel,
                status: response.status,
                code,
                message: `HTTP ${response.status}`,
            });
        }

        const text = await response.text();
        const version = parseLatestYmlVersion(text);
        if (!version) {
            return NextResponse.json<UpdaterTestResponse>({
                ok: false,
                channel,
                status: response.status,
                code: 'INVALID_MANIFEST',
                message: 'Response is not a valid latest.yml manifest',
            });
        }

        return NextResponse.json<UpdaterTestResponse>({
            ok: true,
            channel,
            version,
            status: response.status,
        });
    } catch (error) {
        const message = getErrorMessage(error) || 'Network request failed';
        logger.warn({ channel, targetUrl, error: message }, 'Desktop updater source test failed');
        return NextResponse.json<UpdaterTestResponse>({
            ok: false,
            channel,
            code: 'NETWORK_ERROR',
            message,
        });
    }
}
