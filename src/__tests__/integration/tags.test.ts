import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    errorItem: { findMany: vi.fn() },
    knowledgeTag: { findMany: vi.fn() },
    user: { findFirst: vi.fn(), create: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
    prisma: { errorItem: mocks.errorItem, knowledgeTag: mocks.knowledgeTag, user: mocks.user },
}));

import { GET as GET_STATS } from "@/app/api/tags/stats/route";
import { GET as GET_SUGGESTIONS } from "@/app/api/tags/suggestions/route";

describe("/api/tags (纯本地单用户)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.user.findFirst.mockResolvedValue({ id: "local-1" });
        mocks.errorItem.findMany.mockResolvedValue([]);
        mocks.knowledgeTag.findMany.mockResolvedValue([]);
    });

    it("GET /api/tags/stats 统计标签频率并过滤无效 JSON", async () => {
        mocks.errorItem.findMany.mockResolvedValue([
            { knowledgePoints: '["一元一次方程", "移项"]' },
            { knowledgePoints: '["一元一次方程", "函数"]' },
            { knowledgePoints: "invalid json{" },
            { knowledgePoints: '[123, null, "函数"]' },
        ]);
        const res = await GET_STATS();
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.total).toBe(4);
        expect(data.stats.find((s: { tag: string }) => s.tag === "一元一次方程").count).toBe(2);
        expect(data.stats.find((s: { tag: string }) => s.tag === "函数").count).toBe(2);
    });

    it("GET /api/tags/suggestions 搜索过滤与数量限制", async () => {
        const makeTag = (name: string, hasChildren = false) => ({
            id: `tag-${name}`, name, subject: "math", parentId: null, userId: null, isSystem: true, children: hasChildren ? [{ id: "c" }] : [],
        });
        mocks.knowledgeTag.findMany.mockResolvedValue([makeTag("一元一次方程"), makeTag("二元一次方程"), makeTag("函数"), makeTag("父节点", true)]);

        const all = await (await GET_SUGGESTIONS(new Request("http://localhost/api/tags/suggestions"))).json();
        expect(all.suggestions).toContain("一元一次方程");
        expect(all.suggestions).not.toContain("父节点");

        const filtered = await (await GET_SUGGESTIONS(new Request("http://localhost/api/tags/suggestions?q=方程"))).json();
        expect(filtered.suggestions).toContain("一元一次方程");
        expect(filtered.suggestions).not.toContain("函数");
    });
});
