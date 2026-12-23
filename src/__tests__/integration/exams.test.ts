import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    user: { findFirst: vi.fn(), create: vi.fn() },
    subject: { findMany: vi.fn() },
    errorItem: { findMany: vi.fn() },
    examPaper: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
    prisma: {
        user: mocks.user,
        subject: mocks.subject,
        errorItem: mocks.errorItem,
        examPaper: mocks.examPaper,
    },
}));
vi.mock("@/lib/config", () => ({ getAppTimeZone: vi.fn(() => "Asia/Shanghai") }));

import { POST as CREATE, GET as LIST } from "@/app/api/exams/route";
import { GET as DETAIL, DELETE } from "@/app/api/exams/[id]/route";
import { GET as POOL_STATS } from "@/app/api/exams/pool-stats/route";

const json = (url: string, method: string, body: object) => new Request(url, {
    method,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
});
const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("/api/exams", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.user.findFirst.mockResolvedValue({ id: "local-1" });
    });

    it("创建纯本地原题试卷", async () => {
        mocks.subject.findMany.mockResolvedValue([{ id: "s1", name: "数学" }]);
        mocks.errorItem.findMany.mockResolvedValue([
            { id: "e1", shortId: "AAAAAA", questionType: "choice", questionText: "A. 1", tags: [], knowledgePoints: "[]" },
            { id: "e2", shortId: "BBBBBB", questionType: "fill_in", questionText: "___", tags: [], knowledgePoints: "[]" },
        ]);
        mocks.examPaper.create.mockResolvedValue({ id: "p1", title: "数学", requestedCount: 2, _count: { questions: 2 } });

        const res = await CREATE(json("http://localhost/api/exams", "POST", {
            subjectIds: ["s1"],
            count: 2,
            difficulty: "medium",
        }));
        expect(res.status).toBe(201);
        const created = mocks.examPaper.create.mock.calls[0][0].data;
        expect(created.questions.create).toHaveLength(2);
    });

    it("题库为空时返回 NO_SOURCE_ITEMS", async () => {
        mocks.subject.findMany.mockResolvedValue([{ id: "s1", name: "数学" }]);
        mocks.errorItem.findMany.mockResolvedValue([]);
        const res = await CREATE(json("http://localhost/api/exams", "POST", { subjectIds: ["s1"], count: 2 }));
        expect(res.status).toBe(400);
        expect((await res.json()).message).toBe("NO_SOURCE_ITEMS");
    });

    it("GET /api/exams/pool-stats 返回题型与知识点储备", async () => {
        mocks.errorItem.findMany.mockResolvedValue([
            { id: "e1", questionType: "choice", questionText: "A. 1", answerText: "A", tags: [{ name: "勾股定理" }], knowledgePoints: '["勾股定理"]' },
        ]);
        const res = await POOL_STATS(new Request("http://localhost/api/exams/pool-stats?subjectIds=s1"));
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.counts.choice).toBe(1);
        expect(data.tagCounts.choice["勾股定理"]).toBe(1);
    });

    it("GET 列表 / 详情 / DELETE", async () => {
        mocks.examPaper.findMany.mockResolvedValue([{ id: "p1", title: "测试", questions: [{ status: "ready" }] }]);
        const list = await (await LIST()).json();
        expect(list[0]).toMatchObject({ questionCount: 1, readyCount: 1 });

        mocks.examPaper.findUnique.mockResolvedValue({ id: "p1", userId: "local-1", title: "测试", questions: [] });
        expect((await DETAIL(new Request("http://localhost"), params("p1"))).status).toBe(200);
        expect((await DELETE(new Request("http://localhost"), params("p1"))).status).toBe(200);
        expect(mocks.examPaper.delete).toHaveBeenCalledWith({ where: { id: "p1" } });
    });
});
