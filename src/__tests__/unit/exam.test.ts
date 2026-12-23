import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        errorItem: {
            findMany: vi.fn(),
        },
    },
}));

import fs from "node:fs";
import path from "node:path";
import { buildSourceWhere, inferQuestionType, normalizeQuestionType, sampleItems, selectSourceItemsByBlueprint, summarizePaperStatus } from "@/lib/exam";
import { prisma } from "@/lib/prisma";
import { buildExamHtmlDocument, examFileName, KATEX_OFFLINE_CSS_PATH } from "@/lib/exam-print";
import { regionFromPoints } from "@/lib/image-crop";

describe("buildSourceWhere", () => {
    it("按题库与可选知识点构造筛选条件", () => {
        const where = buildSourceWhere("u1", { subjectIds: ["s1", "s2"], count: 5, tagNames: ["函数"] });
        expect(where).toMatchObject({
            userId: "u1",
            subjectId: { in: ["s1", "s2"] },
            shortId: { not: null },
            tags: { some: { name: { in: ["函数"] } } },
        });
    });

    it("不传知识点时不限制 tags", () => {
        const where = buildSourceWhere("u1", { subjectIds: ["s1"], count: 5 });
        expect(where).not.toHaveProperty("tags");
    });
});

describe("sampleItems", () => {
    it("不足题量时返回全部且不重复", () => {
        expect([...sampleItems([1, 2, 3], 10)].sort()).toEqual([1, 2, 3]);
    });

    it("按题量截取", () => {
        expect(sampleItems([1, 2, 3, 4, 5], 2)).toHaveLength(2);
    });
});

describe("summarizePaperStatus", () => {
    it("全部成功、部分失败、全部失败", () => {
        expect(summarizePaperStatus(["ready", "ready"])).toBe("ready");
        expect(summarizePaperStatus(["ready", "failed"])).toBe("partial");
        expect(summarizePaperStatus(["failed", "failed"])).toBe("failed");
    });
});

describe("exam-print", () => {
    it("导出文档内联 KaTeX 样式、不含外链 CDN，并正确转义标题与闭合标签", () => {
        const fakeKatexCss = '.katex{color:red}</style><script>alert(1)</script>';
        const html = buildExamHtmlDocument("<数学> & 物理", '<div class="exam-sheet">内容</div>', "zh-CN", fakeKatexCss);
        expect(html.startsWith("<!doctype html>")).toBe(true);
        expect(html).not.toContain("cdn.jsdelivr.net");
        expect(html).not.toContain("<link rel=\"stylesheet\"");
        expect(html).toContain(".katex{color:red}<\\/style>");
        expect(html).toContain("<title>&lt;数学&gt; &amp; 物理</title>");
        expect(html).toContain('<div class="exam-sheet">内容</div>');
    });

    it("public/katex-offline.css 完整内联全部 woff2 字体且不包含外部或相对字体路径", () => {
        const cssPath = path.resolve("public", KATEX_OFFLINE_CSS_PATH.replace(/^\/+/, ""));
        const css = fs.readFileSync(cssPath, "utf8");
        expect(css).not.toMatch(/https?:\/\//i);
        expect(css).not.toMatch(/url\(["']?fonts\//i);
        expect(css.match(/data:font\/woff2;base64,/g)?.length).toBe(20);
    });

    it("文件名去掉非法字符", () => {
        expect(examFileName("数学 2026/10/18 测试")).toBe("数学_2026_10_18_测试.html");
        expect(examFileName("")).toBe("exam.html");
    });
});

describe("inferQuestionType & normalizeQuestionType", () => {
    it("正确推断选择题", () => {
        expect(inferQuestionType("下列说法正确的是：\nA. 1>2\nB. 2>1\nC. 3=4\nD. 0=1", "B")).toBe("choice");
        expect(inferQuestionType("计算结果为（ ）", "A")).toBe("choice");
        expect(inferQuestionType("计算 $2x^3 \\cdot x^2$ 的结果是（　　）\n\nA. $2x^5$\nB. $2x$\nC. $2x^6$\nD. $x^5$", "A")).toBe("choice");
    });

    it("正确推断填空题", () => {
        expect(inferQuestionType("已知 x+1=3，则 x = ____。", "2")).toBe("fill_in");
        expect(inferQuestionType("已知 f(1)=2，求常数 a 的值为（   ）", "3")).toBe("fill_in");
    });

    it("长篇解答证明与几何大题归为解答题", () => {
        expect(inferQuestionType("求证：三角形内角和为 180 度。", "证明如下：\n延长BC到D...")).toBe("solution");
    });

    it("normalizeQuestionType 自动纠偏旧默认值为 solution 的选择题", () => {
        const choiceQ = "计算 $2x^3 \\cdot x^2$ 的结果是（　　）\n\nA. $2x^5$\nB. $2x$\nC. $2x^6$\nD. $x^5$";
        expect(normalizeQuestionType("solution", choiceQ, "A")).toBe("choice");
        expect(normalizeQuestionType("solution", "求证三角形相似", "证明略")).toBe("solution");
        expect(normalizeQuestionType("fill_in", "x = ___", "2")).toBe("fill_in");
    });
});

describe("regionFromPoints", () => {
    it("任意方向拖动都得到正向矩形并限制在图片内", () => {
        expect(regionFromPoints(0.8, 0.9, 0.2, 0.1)).toEqual({ x: 0.2, y: 0.1, width: expect.closeTo(0.6), height: expect.closeTo(0.8) });
        expect(regionFromPoints(-0.5, 0.5, 1.5, 0.6)).toMatchObject({ x: 0, width: 1 });
    });
});

describe("selectSourceItemsByBlueprint", () => {
    const mockItems = [
        { id: "c1", shortId: "1001", questionType: "choice", questionText: "选择题1\nA. 1 B. 2", answerText: "A", analysis: "解析1", figureSvg: null, tags: [{ name: "勾股定理" }], knowledgePoints: '["勾股定理"]' },
        { id: "c2", shortId: "1002", questionType: "choice", questionText: "选择题2\nA. 3 B. 4", answerText: "B", analysis: "解析2", figureSvg: null, tags: [{ name: "二次函数" }], knowledgePoints: '["二次函数"]' },
        { id: "f1", shortId: "2001", questionType: "fill_in", questionText: "填空题1 ____", answerText: "5", analysis: "解析3", figureSvg: null, tags: [{ name: "勾股定理" }], knowledgePoints: '["勾股定理"]' },
        { id: "s1", shortId: "3001", questionType: null, questionText: "解答题1 解方程：\n求 x 的值并写出完整解答过程。", answerText: "解：\n移项得 2x = 4\nx = 2", analysis: "解析4", figureSvg: null, tags: [{ name: "方程" }], knowledgePoints: '["方程"]' },
    ];

    it("按题型与知识点配额准确抽取", async () => {
        vi.mocked(prisma.errorItem.findMany).mockResolvedValueOnce(mockItems as unknown as Awaited<ReturnType<typeof prisma.errorItem.findMany>>);
        const result = await selectSourceItemsByBlueprint("u1", {
            subjectIds: ["sub1"],
            sections: [
                { type: "choice", totalCount: 2, tagQuotas: [{ tagName: "勾股定理", count: 1 }] },
                { type: "fill_in", totalCount: 1, tagQuotas: [] },
                { type: "solution", totalCount: 1, tagQuotas: [{ tagName: "方程", count: 1 }] },
            ],
        });
        expect(result).toHaveLength(4);
        expect(new Set(result.map((r) => r.id))).toEqual(new Set(["c1", "c2", "f1", "s1"]));
        expect(result.find((r) => r.id === "c1")?.questionType).toBe("choice");
        expect(result.find((r) => r.id === "s1")?.questionType).toBe("solution");
    });

    it("知识点题目不足时抛出精准异常", async () => {
        vi.mocked(prisma.errorItem.findMany).mockResolvedValueOnce(mockItems as unknown as Awaited<ReturnType<typeof prisma.errorItem.findMany>>);
        await expect(selectSourceItemsByBlueprint("u1", {
            subjectIds: ["sub1"],
            sections: [{ type: "choice", totalCount: 2, tagQuotas: [{ tagName: "勾股定理", count: 2 }] }],
        })).rejects.toThrow("INSUFFICIENT_TAG_QUESTIONS:选择题:勾股定理:1:2");
    });

    it("题型总数不足时抛出精准异常", async () => {
        vi.mocked(prisma.errorItem.findMany).mockResolvedValueOnce(mockItems as unknown as Awaited<ReturnType<typeof prisma.errorItem.findMany>>);
        await expect(selectSourceItemsByBlueprint("u1", {
            subjectIds: ["sub1"],
            sections: [{ type: "fill_in", totalCount: 3, tagQuotas: [] }],
        })).rejects.toThrow("INSUFFICIENT_TYPE_QUESTIONS:填空题:1:3");
    });
});
