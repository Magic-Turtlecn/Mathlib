import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TagQuestionsDialog } from "@/components/tags/tag-questions-dialog";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";

vi.mock("@/lib/api-client", () => ({
    apiClient: {
        get: vi.fn(),
    },
}));

vi.mock("@/lib/frontend-logger", () => ({
    frontendLogger: {
        info: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock("@/components/markdown-renderer", () => ({
    MarkdownRenderer: ({ content }: { content?: string }) => <div data-testid="markdown">{content}</div>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.clearAllMocks();
});

afterEach(async () => {
    await act(async () => {
        root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
});

function renderDialog(props: {
    tagName: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSelectTag?: (tagName: string) => void;
}) {
    return act(async () => {
        root.render(
            <LanguageProvider>
                <TagQuestionsDialog {...props} />
            </LanguageProvider>
        );
    });
}

describe("TagQuestionsDialog", () => {
    it("未打开时不请求接口", async () => {
        const onOpenChange = vi.fn();
        await renderDialog({
            tagName: "勾股定理",
            open: false,
            onOpenChange,
        });

        expect(apiClient.get).not.toHaveBeenCalled();
    });

    it("打开且有标签时发起请求，并正确渲染题目列表", async () => {
        const mockQuestions = {
            items: [
                {
                    id: "item-1",
                    shortId: "abc123",
                    questionText: "已知直角三角形两边长为3和4，求斜边长",
                    createdAt: "2026-10-24T10:00:00Z",
                    masteryStatus: "mastered",
                    difficultyStars: 3,
                    paperLevel: "A",
                    subject: { name: "初二数学" },
                    tags: [{ id: "t1", name: "勾股定理" }, { id: "t2", name: "直角三角形" }],
                },
            ],
            total: 1,
            page: 1,
            pageSize: 6,
            totalPages: 1,
        };

        (apiClient.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(mockQuestions);

        const onOpenChange = vi.fn();
        const onSelectTag = vi.fn();

        await renderDialog({
            tagName: "勾股定理",
            open: true,
            onOpenChange,
            onSelectTag,
        });

        // 验证调用的 API 参数
        expect(apiClient.get).toHaveBeenCalledWith(
            expect.stringContaining("/api/error-items/list?tag=%E5%8B%BE%E8%82%A1%E5%AE%9A%E7%90%86")
        );

        // 弹窗内容挂载在 document.body
        expect(document.body.textContent).toContain("勾股定理");
        expect(document.body.textContent).toContain("已知直角三角形两边长为3和4");
        expect(document.body.textContent).toContain("#abc123");
        expect(document.body.textContent).toContain("初二数学");
        expect(document.body.textContent).toContain("A 卷");

        // 点击其他标签
        const otherTag = Array.from(document.body.querySelectorAll("span")).find(
            (el) => el.textContent === "直角三角形"
        );
        expect(otherTag).toBeDefined();
        if (otherTag) {
            await act(async () => {
                otherTag.click();
            });
            expect(onSelectTag).toHaveBeenCalledWith("直角三角形");
        }
    });

    it("无题目时展示空状态提示", async () => {
        (apiClient.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            items: [],
            total: 0,
            page: 1,
            pageSize: 6,
            totalPages: 0,
        });

        await renderDialog({
            tagName: "未使用的知识点",
            open: true,
            onOpenChange: vi.fn(),
        });

        expect(document.body.textContent).toContain("暂无相关题目");
        expect(document.body.textContent).toContain("未使用的知识点");
    });

    it("API 请求失败时优雅降级并展示空结果", async () => {
        (apiClient.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            new Error("Network Error")
        );

        await renderDialog({
            tagName: "测试报错",
            open: true,
            onOpenChange: vi.fn(),
        });

        expect(document.body.textContent).toContain("暂无相关题目");
    });
});
