import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    mockGetAppConfig: vi.fn(() => ({
        timeZone: "Asia/Shanghai",
        desktopUpdater: {
            channel: "github",
            webdav: { url: "", username: "", password: "saved-webdav-password" },
        },
    })),
    mockUpdateAppConfig: vi.fn((config: Partial<AppConfig>) => ({ ...config })),
}));

vi.mock("@/lib/config", () => ({
    getAppConfig: mocks.mockGetAppConfig,
    updateAppConfig: mocks.mockUpdateAppConfig,
}));

import { GET, POST } from "@/app/api/settings/route";
import type { AppConfig } from "@/lib/config";

describe("/api/settings (纯本地单用户)", () => {
    beforeEach(() => vi.clearAllMocks());

    it("GET 返回本地配置", async () => {
        const res = await GET();
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.timeZone).toBe("Asia/Shanghai");
        expect(data.desktopUpdater).toBeDefined();
    });

    it("POST 保存有效时区并拒绝无效时区", async () => {
        const ok = await POST(new Request("http://localhost/api/settings", { method: "POST", body: JSON.stringify({ timeZone: " America/New_York " }) }));
        expect(ok.status).toBe(200);
        expect(mocks.mockUpdateAppConfig).toHaveBeenCalledWith({ timeZone: "America/New_York" });

        for (const timeZone of ["invalid/zone", "", null, 8]) {
            const bad = await POST(new Request("http://localhost/api/settings", { method: "POST", body: JSON.stringify({ timeZone }) }));
            expect(bad.status).toBe(400);
        }
    });

    it("POST 支持保存 WebDAV 更新源配置并保留掩码密码", async () => {
        const res = await POST(new Request("http://localhost/api/settings", {
            method: "POST",
            body: JSON.stringify({
                desktopUpdater: {
                    channel: "webdav",
                    webdav: {
                        url: "https://dav.jianguoyun.com/dav/MathlibUpdate",
                        username: "parent@example.com",
                        password: "********",
                    },
                },
            }),
            headers: { "Content-Type": "application/json" },
        }));
        expect(res.status).toBe(200);
        expect(mocks.mockUpdateAppConfig).toHaveBeenCalledWith({
            desktopUpdater: {
                channel: "webdav",
                webdav: {
                    url: "https://dav.jianguoyun.com/dav/MathlibUpdate/",
                    username: "parent@example.com",
                    password: "saved-webdav-password",
                },
            },
        });
    });

    it("切换为 WebDAV 但地址无效或缺失时返回 400", async () => {
        for (const badBody of [
            { desktopUpdater: { channel: "mirror" } },
            { desktopUpdater: { channel: "webdav", webdav: { url: "" } } },
            { desktopUpdater: { channel: "webdav", webdav: { url: "not-a-url" } } },
        ]) {
            const res = await POST(new Request("http://localhost/api/settings", {
                method: "POST",
                body: JSON.stringify(badBody),
                headers: { "Content-Type": "application/json" },
            }));
            expect(res.status).toBe(400);
        }
    });
});
