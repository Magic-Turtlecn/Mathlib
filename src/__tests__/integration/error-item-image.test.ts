import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
    errorItem: { findUnique: vi.fn(), update: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: { errorItem: mocks.errorItem } }));

import { PUT, DELETE } from "@/app/api/error-items/[id]/image/route";

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const validImage = "data:image/png;base64,iVBORw0KGgo=";

describe("/api/error-items/:id/image", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.errorItem.findUnique.mockResolvedValue({ id: "e1" });
        mocks.errorItem.update.mockImplementation(async ({ data }) => data);
    });

    it("PUT 替换成功，非法格式返回 400，不存在返回 404", async () => {
        const ok = await PUT(new Request("http://localhost/api/error-items/e1/image", {
            method: "PUT",
            body: JSON.stringify({ imageDataUrl: validImage }),
            headers: { "Content-Type": "application/json" },
        }), params("e1"));
        expect(ok.status).toBe(200);
        expect(await ok.json()).toEqual({ originalImageUrl: validImage });

        const bad = await PUT(new Request("http://localhost/api/error-items/e1/image", {
            method: "PUT",
            body: JSON.stringify({ imageDataUrl: "https://example.com/a.png" }),
            headers: { "Content-Type": "application/json" },
        }), params("e1"));
        expect(bad.status).toBe(400);

        mocks.errorItem.findUnique.mockResolvedValueOnce(null);
        const missing = await PUT(new Request("http://localhost/api/error-items/e1/image", {
            method: "PUT",
            body: JSON.stringify({ imageDataUrl: validImage }),
            headers: { "Content-Type": "application/json" },
        }), params("e1"));
        expect(missing.status).toBe(404);
    });

    it("DELETE 清空图片，不存在返回 404，异常返回 500", async () => {
        const ok = await DELETE(new Request("http://localhost/api/error-items/e1/image", { method: "DELETE" }), params("e1"));
        expect(ok.status).toBe(200);
        expect(await ok.json()).toEqual({ originalImageUrl: "" });

        mocks.errorItem.findUnique.mockResolvedValueOnce(null);
        expect((await DELETE(new Request("http://localhost/api/error-items/e1/image", { method: "DELETE" }), params("e1"))).status).toBe(404);

        mocks.errorItem.update.mockRejectedValueOnce(new Error("DB failed"));
        expect((await DELETE(new Request("http://localhost/api/error-items/e1/image", { method: "DELETE" }), params("e1"))).status).toBe(500);
    });
});
