import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";

const logger = createLogger("frontend-logs");

const MAX_LOGS_PER_REQUEST = 50;
const MAX_MESSAGE_LENGTH = 2000;

export const runtime = "nodejs";

interface FrontendLogEntry {
    level: "info" | "warn" | "error";
    prefix: string;
    message: string;
    context?: Record<string, unknown>;
    timestamp: string;
    url?: string;
    userAgent?: string;
}

interface BatchLogRequest {
    logs: FrontendLogEntry[];
}

export async function POST(request: NextRequest) {
    try {
        const body = (await request.json()) as Partial<BatchLogRequest> & FrontendLogEntry;
        const logs: FrontendLogEntry[] = (Array.isArray(body.logs) ? body.logs : [body]).slice(0, MAX_LOGS_PER_REQUEST);

        for (const entry of logs) {
            const { level, prefix, context = {}, timestamp, url, userAgent } = entry;
            const message = String(entry.message ?? "").slice(0, MAX_MESSAGE_LENGTH);

            const logContext = {
                source: "frontend",
                prefix,
                url: url || request.headers.get("referer"),
                userAgent: userAgent || request.headers.get("user-agent"),
                clientTime: timestamp,
                ...context,
            };

            switch (level) {
                case "error":
                    logger.error(logContext, message);
                    break;
                case "warn":
                    logger.warn(logContext, message);
                    break;
                case "info":
                default:
                    logger.info(logContext, message);
                    break;
            }
        }

        return NextResponse.json({ success: true, count: logs.length });
    } catch (error) {
        logger.error({ error }, "Failed to process frontend log");
        return NextResponse.json({ success: false }, { status: 500 });
    }
}
