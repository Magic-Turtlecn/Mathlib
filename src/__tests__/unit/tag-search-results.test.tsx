import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TagSearchResults } from "@/components/tags/tag-search-results";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => {
        root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
});

describe("TagSearchResults", () => {
    it("点击标准知识点卡片触发 onTagClick", async () => {
        const onTagClick = vi.fn();
        const onClearQuery = vi.fn();

        await act(async () => {
            root.render(
                <TagSearchResults
                    query="勾股"
                    standardMatches={[
                        {
                            id: "t1",
                            name: "勾股定理",
                            path: ["数学", "八年级上", "勾股定理"],
                            pathString: "数学 > 八年级上 > 勾股定理",
                            isSystem: true,
                            count: 5,
                        },
                    ]}
                    customMatches={[]}
                    onClearQuery={onClearQuery}
                    onTagClick={onTagClick}
                />
            );
        });

        expect(container.textContent).toContain("勾股定理");
        expect(container.textContent).toContain("5 题");

        const tagCard = container.querySelector(".cursor-pointer") as HTMLElement;
        expect(tagCard).not.toBeNull();
        await act(async () => {
            tagCard.click();
        });

        expect(onTagClick).toHaveBeenCalledWith("勾股定理");
    });

    it("点击自定义知识点文本触发 onTagClick", async () => {
        const onTagClick = vi.fn();
        const onClearQuery = vi.fn();

        await act(async () => {
            root.render(
                <TagSearchResults
                    query="自定义"
                    standardMatches={[]}
                    customMatches={[
                        {
                            id: "c1",
                            name: "易错三角恒等变换",
                            path: ["自定义", "高一"],
                            pathString: "自定义 > 高一",
                            isSystem: false,
                            count: 2,
                        },
                    ]}
                    onClearQuery={onClearQuery}
                    onTagClick={onTagClick}
                />
            );
        });

        expect(container.textContent).toContain("易错三角恒等变换");
        expect(container.textContent).toContain("(2)");

        const customTagText = Array.from(container.querySelectorAll("span")).find(
            (el) => el.textContent === "易错三角恒等变换"
        );
        expect(customTagText).toBeDefined();

        await act(async () => {
            customTagText?.click();
        });

        expect(onTagClick).toHaveBeenCalledWith("易错三角恒等变换");
    });
});
