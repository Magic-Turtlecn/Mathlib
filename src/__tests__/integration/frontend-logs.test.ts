import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), box: vi.fn(), divider: vi.fn() },
}));

vi.mock("@/lib/logger", () => ({ createLogger: vi.fn(() => mocks.logger) }));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/logs/frontend/route";

function makeRequest(body: unknown): NextRequest {
    return new NextRequest("http://localhost/api/logs/frontend", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
    });
}

describe("POST /api/logs/frontend", () => {
    beforeEach(() => vi.clearAllMocks());

    it("正常写入前端日志", async () => {
        await POST(makeRequest({ level: "warn", prefix: "[x]", message: "hello" }));
        expect(mocks.logger.warn).toHaveBeenCalledWith(expect.objectContaining({ source: "frontend", prefix: "[x]" }), "hello");
    });

    it("单次最多记录 50 条，单条消息截断到 2000 字符", async () => {
        const logs = Array.from({ length: 80 }, () => ({ level: "info", prefix: "[x]", message: "a".repeat(5000) }));
        const response = await POST(makeRequest({ logs }));
        expect((await response.json()).count).toBe(50);
        expect(mocks.logger.info).toHaveBeenCalledTimes(50);
        expect(mocks.logger.info.mock.calls[0][1]).toHaveLength(2000);
    });
});
