import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    user: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    errorItem: { create: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), delete: vi.fn(), count: vi.fn() },
    knowledgeTag: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    subject: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
    prisma: {
        user: mocks.user,
        errorItem: mocks.errorItem,
        knowledgeTag: mocks.knowledgeTag,
        subject: mocks.subject,
        $transaction: vi.fn(async (cb: (client: unknown) => Promise<unknown>) => cb({
            user: mocks.user,
            errorItem: mocks.errorItem,
            knowledgeTag: mocks.knowledgeTag,
            subject: mocks.subject,
        })),
    },
}));

vi.mock("@/lib/grade-calculator", () => ({ calculateGrade: vi.fn(() => "七年级上") }));

import { POST } from "@/app/api/error-items/route";
import { GET as GET_ITEM, PUT } from "@/app/api/error-items/[id]/route";
import { GET as GET_LIST } from "@/app/api/error-items/list/route";
import { PATCH as PATCH_NOTES } from "@/app/api/error-items/[id]/notes/route";
import { DELETE as DELETE_ITEM } from "@/app/api/error-items/[id]/delete/route";

describe("/api/error-items (纯本地单用户)", () => {
    const localUser = {
        id: "local-1",
        email: "local@mathlib",
        name: "本地用户",
        educationStage: "junior_high",
        enrollmentYear: 2025,
        questionDuplicateThreshold: 90,
    };

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.user.findFirst.mockResolvedValue(localUser);
        mocks.user.findUnique.mockResolvedValue(localUser);
        mocks.subject.findUnique.mockResolvedValue(null);
        mocks.subject.findMany.mockResolvedValue([]);
        mocks.knowledgeTag.findFirst.mockResolvedValue(null);
        mocks.knowledgeTag.findMany.mockResolvedValue([]);
        mocks.knowledgeTag.create.mockImplementation(async (args: { data: Record<string, unknown> }) => ({ id: "tag-1", ...args.data }));
        mocks.errorItem.findMany.mockResolvedValue([]);
        mocks.errorItem.findUnique.mockResolvedValue(null);
    });

    it("创建题目并生成 6 位短 ID 与净化配图", async () => {
        mocks.errorItem.create.mockImplementation(async (args: { data: Record<string, unknown> }) => ({ id: "e1", ...args.data }));
        const res = await POST(new Request("http://localhost/api/error-items", {
            method: "POST",
            body: JSON.stringify({
                questionText: "求解 x + 2 = 5",
                answerText: "x = 3",
                analysis: "移项",
                knowledgePoints: ["一元一次方程"],
                difficultyStars: 4,
                figureSvg: '<svg viewBox="0 0 10 10" onload="alert(1)"><circle cx="5" cy="5" r="3"/></svg>',
            }),
            headers: { "Content-Type": "application/json" },
        }));
        expect(res.status).toBe(201);
        const data = mocks.errorItem.create.mock.calls[0][0].data;
        expect(data.shortId).toMatch(/^[1-9A-HJ-NP-Za-km-z]{6}$/);
        expect(data.paperLevel).toBe("b");
        expect(data.hasFigure).toBe(true);
        expect(data.figureSvg).not.toContain("onload");
    });

    it("列表、搜索、详情、更新、笔记、删除正常", async () => {
        mocks.errorItem.count.mockResolvedValue(1);
        mocks.errorItem.findMany.mockResolvedValue([{ id: "e1", questionText: "方程题", questionType: "solution" }]);
        const listRes = await GET_LIST(new Request("http://localhost/api/error-items/list?query=方程"));
        expect(listRes.status).toBe(200);
        expect((await listRes.json()).items).toHaveLength(1);

        mocks.errorItem.findUnique.mockResolvedValue({ id: "e1", questionText: "方程题", paperLevel: null });
        expect((await GET_ITEM(new Request("http://localhost/api/error-items/e1"), { params: Promise.resolve({ id: "e1" }) })).status).toBe(200);

        mocks.errorItem.update.mockResolvedValue({ id: "e1", difficultyStars: 5, paperLevel: "b" });
        expect((await PUT(new Request("http://localhost/api/error-items/e1", { method: "PUT", body: JSON.stringify({ difficultyStars: 5 }) }), { params: Promise.resolve({ id: "e1" }) })).status).toBe(200);

        mocks.errorItem.update.mockResolvedValue({ id: "e1", userNotes: "好题" });
        expect((await PATCH_NOTES(new Request("http://localhost/api/error-items/e1/notes", { method: "PATCH", body: JSON.stringify({ userNotes: "好题" }) }), { params: Promise.resolve({ id: "e1" }) })).status).toBe(200);

        expect((await DELETE_ITEM(new Request("http://localhost/api/error-items/e1/delete", { method: "DELETE" }), { params: Promise.resolve({ id: "e1" }) })).status).toBe(200);
    });
});
