// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ prisma: undefined as PrismaClient | undefined }));
vi.mock("@/lib/prisma", () => ({ get prisma() { return mocks.prisma; } }));
vi.mock("@/lib/logger", () => ({ createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));

import { POST as IMPORT_QUESTION } from "@/app/api/error-items/route";
import { POST as COMPARE_QUESTIONS } from "@/app/api/error-items/similarity/route";
import { GET as GET_PROFILE, PATCH as UPDATE_PROFILE } from "@/app/api/user/route";

let database: PrismaClient;
let directory: string;
const questionText = "求解方程 x + 2 = 5，并写出解题步骤。";
const req = (body: object, path = "/api/error-items") => new Request(`http://localhost${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
});
const save = (body: object = {}) => IMPORT_QUESTION(req({ questionText, originalImageUrl: "", ...body }));

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), "mathlib-duplicate-test-"));
    const url = `file:${join(directory, "test.db")}`;
    execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "db", "push", "--skip-generate"], {
        env: { ...process.env, DATABASE_URL: url },
        stdio: "pipe",
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.prisma = database;
}, 120000);

beforeEach(async () => {
    await database.errorItem.deleteMany();
    await database.subject.deleteMany();
    await database.user.deleteMany();
    await database.user.create({ data: { id: "local-1", email: "local@mathlib", name: "本地用户" } });
    await database.subject.create({ data: { id: "math", name: "数学", userId: "local-1" } });
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

describe("题目判重与相似度比较（纯本地 SQLite）", () => {
    it("导入重复题返回已有题目信息且不重复创建", async () => {
        const first = await save();
        expect(first.status).toBe(201);
        const created = await first.json();

        const second = await save({ questionText: `  ${questionText}\n` });
        expect(second.status).toBe(200);
        const dup = await second.json();
        expect(dup).toMatchObject({ id: created.id, duplicate: true, similarity: 1 });
        expect(await database.errorItem.count()).toBe(1);
    });

    it("判重阈值支持自定义并立即生效", async () => {
        expect((await (await GET_PROFILE()).json()).questionDuplicateThreshold).toBe(90);
        expect((await UPDATE_PROFILE(req({ questionDuplicateThreshold: 95 }, "/api/user"))).status).toBe(200);
        expect((await (await GET_PROFILE()).json()).questionDuplicateThreshold).toBe(95);

        await save({ questionText: "甲".repeat(100) });
        const similar = await save({ questionText: "甲".repeat(92) + "乙".repeat(8) });
        expect(similar.status).toBe(201);
        expect(await database.errorItem.count()).toBe(2);
    });

    it("比较两道题目相似度", async () => {
        await database.errorItem.createMany({
            data: [
                { id: "one", userId: "local-1", subjectId: "math", questionText: "甲乙丙丁", originalImageUrl: "" },
                { id: "two", userId: "local-1", subjectId: "math", questionText: "甲乙戊己", originalImageUrl: "" },
            ],
        });
        const res = await COMPARE_QUESTIONS(req({ ids: ["two", "one"] }, "/api/error-items/similarity"));
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toMatchObject({ similarity: 0.5, threshold: 90, duplicate: false });
        expect(data.items.map((item: { id: string }) => item.id)).toEqual(["two", "one"]);
    });
});
