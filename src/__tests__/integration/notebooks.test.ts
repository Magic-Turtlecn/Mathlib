import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    user: { findFirst: vi.fn(), create: vi.fn() },
    subject: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
    prisma: { user: mocks.user, subject: mocks.subject },
}));

import { GET, POST } from "@/app/api/notebooks/route";
import { GET as GET_ONE, PUT, DELETE } from "@/app/api/notebooks/[id]/route";

describe("/api/notebooks (纯本地单用户)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.user.findFirst.mockResolvedValue({ id: "local-1", educationStage: "junior_high" });
    });

    it("列表为空时自动创建默认数学题库", async () => {
        mocks.subject.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "m1", name: "数学" }]);
        mocks.subject.create.mockResolvedValue({ id: "m1", name: "数学" });
        const res = await GET();
        expect(res.status).toBe(200);
        expect(mocks.subject.create).toHaveBeenCalledTimes(1);
    });

    it("创建、重命名、空题库删除及非空保护", async () => {
        mocks.subject.findUnique.mockResolvedValueOnce(null);
        mocks.subject.create.mockResolvedValue({ id: "m2", name: "八上几何" });
        const createRes = await POST(new Request("http://localhost/api/notebooks", {
            method: "POST",
            body: JSON.stringify({ name: "八上几何", stage: "junior_high", subjectKey: "math" }),
        }));
        expect(createRes.status).toBe(201);

        mocks.subject.findUnique.mockResolvedValue({ id: "m2", _count: { errorItems: 0 } });
        expect((await GET_ONE(new Request("http://localhost"), { params: Promise.resolve({ id: "m2" }) })).status).toBe(200);
        mocks.subject.update.mockResolvedValue({ id: "m2", name: "新名字" });
        expect((await PUT(new Request("http://localhost", { method: "PUT", body: JSON.stringify({ name: "新名字" }) }), { params: Promise.resolve({ id: "m2" }) })).status).toBe(200);
        expect((await DELETE(new Request("http://localhost"), { params: Promise.resolve({ id: "m2" }) })).status).toBe(200);

        mocks.subject.findUnique.mockResolvedValue({ id: "m2", _count: { errorItems: 3 } });
        expect((await DELETE(new Request("http://localhost"), { params: Promise.resolve({ id: "m2" }) })).status).toBe(400);
    });
});
