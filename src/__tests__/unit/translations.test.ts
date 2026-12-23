import { describe, expect, it } from "vitest";
import { translations } from "@/lib/translations";

function leafPaths(value: unknown, prefix = ""): string[] {
    if (typeof value !== "object" || value === null) return [prefix];
    return Object.entries(value).flatMap(([key, child]) => leafPaths(child, prefix ? `${prefix}.${key}` : key));
}

describe("界面文案", () => {
    it("所有中文文案均非空", () => {
        const empty = leafPaths(translations.zh).filter((path) => {
            const text = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], translations.zh);
            return typeof text !== "string" || text.trim() === "";
        });
        expect(empty).toEqual([]);
    });
});
