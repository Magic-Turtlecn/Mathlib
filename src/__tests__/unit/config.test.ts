import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";

vi.mock("fs", () => {
    const mocked = { readFileSync: vi.fn(), writeFileSync: vi.fn(), renameSync: vi.fn(), mkdirSync: vi.fn() };
    return { default: mocked, ...mocked };
});

function mockNoConfigFile() {
    vi.mocked(fs.readFileSync).mockImplementation(() => {
        throw Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" });
    });
}

const originalEnv = { ...process.env };

describe("config module", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env = { ...originalEnv };
        vi.resetModules();
    });

    afterEach(() => {
        process.env = originalEnv;
    });

    describe("getAppConfig", () => {
        it("文件不存在时返回默认配置", async () => {
            mockNoConfigFile();
            const { getAppConfig } = await import("@/lib/config");
            const config = getAppConfig();
            expect(config.timeZone).toBe("Asia/Shanghai");
            expect(config.desktopUpdater?.channel).toBe("github");
        });

        it.each([undefined, null, "invalid/zone"])("旧配置或无效时区 %s 回退为北京时间", async (timeZone) => {
            vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify({ aiProvider: "gemini", timeZone }));
            const { getAppConfig, getAppTimeZone } = await import("@/lib/config");
            expect(getAppConfig().timeZone).toBe("Asia/Shanghai");
            expect(getAppTimeZone()).toBe("Asia/Shanghai");
        });

        it("读取旧配置文件时忽略已移除的 AI 与注册开关字段", async () => {
            vi.mocked(fs.readFileSync).mockReturnValue(JSON.stringify({
                aiProvider: "openai",
                allowRegistration: true,
                timeZone: "UTC",
            }));
            const { getAppConfig } = await import("@/lib/config");
            const config = getAppConfig();
            expect(config.timeZone).toBe("UTC");
            expect(config).not.toHaveProperty("aiProvider");
            expect(config).not.toHaveProperty("allowRegistration");
        });

        it("拒绝无效时区", async () => {
            mockNoConfigFile();
            const { updateAppConfig } = await import("@/lib/config");
            expect(() => updateAppConfig({ timeZone: "invalid/zone" })).toThrow("INVALID_TIME_ZONE");
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it("配置文件解析失败时返回默认值", async () => {
            vi.mocked(fs.readFileSync).mockReturnValue("invalid json{");
            const { getAppConfig } = await import("@/lib/config");
            expect(getAppConfig().timeZone).toBe("Asia/Shanghai");
        });
    });

    describe("updateAppConfig", () => {
        it("先写临时文件再改名替换", async () => {
            mockNoConfigFile();
            const { updateAppConfig } = await import("@/lib/config");
            updateAppConfig({ timeZone: "UTC" });
            const tmp = vi.mocked(fs.writeFileSync).mock.calls[0][0] as string;
            expect(tmp).toMatch(/app-config\.json\.\d+\.tmp$/);
            expect(fs.renameSync).toHaveBeenCalledWith(tmp, expect.stringMatching(/app-config\.json$/));
        });

        it("保存并规范化 WebDAV 更新源配置，拒绝无效通道或地址", async () => {
            mockNoConfigFile();
            const { updateAppConfig } = await import("@/lib/config");
            const result = updateAppConfig({
                desktopUpdater: {
                    channel: "webdav",
                    webdav: {
                        url: "https://dav.jianguoyun.com/dav/MathlibUpdate",
                        username: "user@example.com",
                        password: "secret",
                    },
                },
            });

            expect(result.desktopUpdater).toEqual({
                channel: "webdav",
                webdav: {
                    url: "https://dav.jianguoyun.com/dav/MathlibUpdate/",
                    username: "user@example.com",
                    password: "secret",
                },
            });

            expect(() => updateAppConfig({
                desktopUpdater: { channel: "webdav", webdav: { url: "" } },
            })).toThrow("INVALID_WEBDAV_URL");

            expect(() => updateAppConfig({
                desktopUpdater: { channel: "unknown" as "github" },
            })).toThrow("INVALID_UPDATER_CHANNEL");
        });
    });
});
