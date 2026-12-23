import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({
    mockGetAppConfig: vi.fn(() => ({
        desktopUpdater: {
            channel: "webdav",
            webdav: {
                url: "https://dav.jianguoyun.com/dav/MathlibUpdate/",
                username: "parent@example.com",
                password: "saved-app-password",
            },
        },
    })),
}));

vi.mock("@/lib/config", () => ({ getAppConfig: mocks.mockGetAppConfig }));

import { POST } from "@/app/api/settings/updater-test/route";

describe("/api/settings/updater-test (纯本地单用户)", () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => vi.unstubAllGlobals());

    it("拒绝非法通道或非法 WebDAV 地址", async () => {
        expect((await POST(new Request("http://localhost/api/settings/updater-test", { method: "POST", body: JSON.stringify({ channel: "ftp" }) }))).status).toBe(400);
        expect((await POST(new Request("http://localhost/api/settings/updater-test", { method: "POST", body: JSON.stringify({ channel: "webdav", webdav: { url: "invalid" } }) }))).status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("WebDAV 携带 Basic Auth 请求 latest.yml 并解析版本号，支持掩码密码回退", async () => {
        fetchMock.mockResolvedValueOnce(new Response("version: 1.2.3\npath: Mathlib-Win-Setup-1.2.3-x64.exe\n", { status: 200 }));
        const res = await POST(new Request("http://localhost/api/settings/updater-test", {
            method: "POST",
            body: JSON.stringify({
                channel: "webdav",
                webdav: { url: "https://dav.jianguoyun.com/dav/MathlibUpdate", username: "parent@example.com", password: "********" },
            }),
        }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true, channel: "webdav", version: "1.2.3", status: 200 });
        expect(fetchMock).toHaveBeenCalledWith(
            "https://dav.jianguoyun.com/dav/MathlibUpdate/latest.yml",
            expect.objectContaining({
                method: "GET",
                headers: expect.objectContaining({
                    Authorization: `Basic ${Buffer.from("parent@example.com:saved-app-password").toString("base64")}`,
                }),
            }),
        );
    });

    it("正确区分 401、404、HTML 与网络错误", async () => {
        fetchMock.mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));
        expect(await (await POST(new Request("http://localhost/api/settings/updater-test", { method: "POST", body: JSON.stringify({ channel: "webdav", webdav: { url: "https://dav.jianguoyun.com/dav/MathlibUpdate/" } }) }))).json()).toMatchObject({ ok: false, code: "AUTH_FAILED", status: 401 });

        fetchMock.mockResolvedValueOnce(new Response("Not Found", { status: 404 }));
        expect(await (await POST(new Request("http://localhost/api/settings/updater-test", { method: "POST", body: JSON.stringify({ channel: "webdav", webdav: { url: "https://dav.jianguoyun.com/dav/MathlibUpdate/" } }) }))).json()).toMatchObject({ ok: false, code: "MANIFEST_NOT_FOUND", status: 404 });

        fetchMock.mockResolvedValueOnce(new Response("<html></html>", { status: 200 }));
        expect(await (await POST(new Request("http://localhost/api/settings/updater-test", { method: "POST", body: JSON.stringify({ channel: "github" }) }))).json()).toMatchObject({ ok: false, code: "INVALID_MANIFEST" });

        fetchMock.mockRejectedValueOnce(new Error("ETIMEDOUT"));
        expect(await (await POST(new Request("http://localhost/api/settings/updater-test", { method: "POST", body: JSON.stringify({ channel: "github" }) }))).json()).toMatchObject({ ok: false, code: "NETWORK_ERROR", message: "ETIMEDOUT" });
    });
});
