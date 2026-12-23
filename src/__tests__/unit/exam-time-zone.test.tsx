import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExamDetailPage from "@/app/exams/[id]/page";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { TimeZoneProvider, useTimeZone } from "@/contexts/TimeZoneContext";
import { apiClient } from "@/lib/api-client";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "paper-1" }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/components/ui/back-button", () => ({ BackButton: () => null }));
vi.mock("@/components/exam/exam-question-card", () => ({ ExamQuestionCard: () => <div>题目卡片</div> }));
vi.mock("@/lib/api-client", () => ({ apiClient: { get: vi.fn(), delete: vi.fn() } }));

let root: Root;
let container: HTMLDivElement;
const recordedAt = "2026-10-19T03:27:00Z";

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.mocked(apiClient.get).mockResolvedValue({
        id: "paper-1",
        title: "数学练习",
        createdAt: recordedAt,
        status: "ready",
        requestedCount: 1,
        questions: [{ id: "q1", order: 1, status: "ready", errorItemId: "e1", sourceShortId: "AAA111" }],
    });
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

function ChangeTimeZone() {
    const { setTimeZone } = useTimeZone();
    return <button onClick={() => setTimeZone("UTC")}>切换时区</button>;
}

async function renderPage(timeZone: string) {
    await act(async () => root.render(<LanguageProvider><TimeZoneProvider initialTimeZone={timeZone}><ExamDetailPage /><ChangeTimeZone /></TimeZoneProvider></LanguageProvider>));
}

describe("试卷详情页时区显示", () => {
    it("按应用时区格式化创建时间，并在切换后立即更新", async () => {
        await renderPage("Asia/Shanghai");
        expect(container.textContent).toContain("2026-10-19 11:27");
        await act(async () => Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "切换时区")!.click());
        expect(container.textContent).toContain("2026-10-19 03:27");
        expect(container.textContent).not.toContain("2026-10-19 11:27");
    });
});
