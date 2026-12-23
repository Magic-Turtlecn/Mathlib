import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    user: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: { user: mocks.user } }));

import { GET, PATCH } from "@/app/api/user/route";

describe("/api/user (纯本地配置)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.user.findFirst.mockResolvedValue({
            id: "local-1",
            email: "local@mathlib",
            name: "本地用户",
            educationStage: "junior_high",
            enrollmentYear: 2025,
            questionDuplicateThreshold: 90,
        });
    });

    it("获取并更新本地配置", async () => {
        expect((await (await GET()).json()).questionDuplicateThreshold).toBe(90);
        mocks.user.update.mockResolvedValue({
            id: "local-1",
            email: "local@mathlib",
            name: "张三",
            educationStage: "junior_high",
            enrollmentYear: 2025,
            questionDuplicateThreshold: 85,
        });
        const res = await PATCH(new Request("http://localhost/api/user", {
            method: "PATCH",
            body: JSON.stringify({ name: "张三", questionDuplicateThreshold: 85 }),
        }));
        expect(res.status).toBe(200);
        expect((await res.json()).questionDuplicateThreshold).toBe(85);
    });

    it("拒绝越界查重阈值", async () => {
        const res = await PATCH(new Request("http://localhost/api/user", {
            method: "PATCH",
            body: JSON.stringify({ questionDuplicateThreshold: 120 }),
        }));
        expect(res.status).toBe(400);
    });
});
