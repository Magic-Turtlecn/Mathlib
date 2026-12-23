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

import { GET as EXPORT } from "@/app/api/export/route";
import { POST as IMPORT } from "@/app/api/import/route";
import { sanitizeFigureSvg } from "@/lib/figure-svg";

let database: PrismaClient;
let directory: string;
const figure = sanitizeFigureSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>')!;

async function exportBackup() {
    const response = await EXPORT();
    expect(response.status).toBe(200);
    return response.json();
}

async function importBackup(body: object) {
    const response = await IMPORT(new Request("http://localhost/api/import", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
    }));
    expect(response.status).toBe(200);
    return response.json();
}

async function clearData() {
    await database.examPaper.deleteMany();
    await database.subject.deleteMany();
    await database.knowledgeTag.deleteMany();
    await database.errorItem.deleteMany();
}

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), "mathlib-backup-test-"));
    const url = `file:${join(directory, "test.db")}`;
    execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "db", "push", "--skip-generate"], {
        env: { ...process.env, DATABASE_URL: url },
        stdio: "pipe",
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.prisma = database;
}, 120000);

beforeEach(async () => {
    await clearData();
    await database.user.deleteMany();
    await database.user.create({ data: { id: "local-1", email: "local@mathlib", name: "本地用户", questionDuplicateThreshold: 88 } });
    await database.subject.create({ data: { id: "math", name: "数学", stage: "junior_high", subjectKey: "math", userId: "local-1" } });
    await database.knowledgeTag.create({ data: { id: "tag-1", name: "自定义标签", subject: "math", userId: "local-1" } });
    await database.errorItem.create({
        data: {
            id: "item-1",
            shortId: "AbC234",
            userId: "local-1",
            subjectId: "math",
            originalImageUrl: "data:image/png;base64,dGVzdA==",
            questionText: "求解 x + 2 = 5",
            answerText: "x = 3",
            analysis: "移项",
            userNotes: "注意符号",
            gradeSemester: "七年级上",
            paperLevel: "b",
            difficultyStars: 3,
            questionType: "solution",
            hasFigure: true,
            figureSvg: figure,
            figureGgb: "UEsDBAoAAAAA",
            geogebraCommands: "A=(0,0)\nB=(1,1)",
            options: JSON.stringify([{ label: "A", text: "x=1", figureSvg: null }]),
            createdAt: new Date("2026-10-01T00:00:00Z"),
            updatedAt: new Date("2026-10-21T00:00:00Z"),
            tags: { connect: [{ id: "tag-1" }] },
        },
    });
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

describe("数据导出与导入（纯本地单用户 SQLite）", () => {
    it("导出使用第 3 版格式并完整保留题目、配图、GeoGebra 与试卷", async () => {
        await database.examPaper.create({
            data: {
                id: "paper-1",
                userId: "local-1",
                title: "周测",
                status: "ready",
                difficulty: "hard",
                requestedCount: 1,
                subjectIds: JSON.stringify(["math"]),
                createdAt: new Date("2026-10-21T00:00:00Z"),
                questions: {
                    create: [{
                        order: 1,
                        errorItemId: "item-1",
                        sourceShortId: "AbC234",
                        questionType: "solution",
                        status: "ready",
                        questionText: "求解 x + 2 = 5",
                        answerText: "x = 3",
                        analysis: "移项",
                        figureSvg: figure,
                    }],
                },
            },
        });

        const backup = await exportBackup();
        expect(backup.version).toBe(3);

        await clearData();
        const { stats } = await importBackup(backup);
        expect(stats).toMatchObject({ errorItemsCreated: 1, examPapersCreated: 1, tagsLinked: 1, subjectsCreated: 1, tagsCreated: 1 });

        const item = await database.errorItem.findFirstOrThrow({ include: { tags: true, subject: true } });
        expect(item).toMatchObject({
            shortId: "AbC234",
            questionText: "求解 x + 2 = 5",
            difficultyStars: 3,
            hasFigure: true,
            figureSvg: figure,
            figureGgb: "UEsDBAoAAAAA",
            geogebraCommands: "A=(0,0)\nB=(1,1)",
        });
        expect(item.subject?.name).toBe("数学");
        expect(item.tags.map((t) => t.name)).toEqual(["自定义标签"]);

        const again = await importBackup(backup);
        expect(again.stats.duplicateErrorItems).toBe(1);
        expect(again.stats.examPapersCreated).toBe(0);
    });

    it("还原判重阈值并忽略非法值", async () => {
        const backup = await exportBackup();
        await database.user.update({ where: { id: "local-1" }, data: { questionDuplicateThreshold: 90 } });
        backup.user.questionDuplicateThreshold = 500;
        const { stats } = await importBackup(backup);
        expect(stats.preferencesRestored).toBe(false);
        expect((await database.user.findUniqueOrThrow({ where: { id: "local-1" } })).questionDuplicateThreshold).toBe(90);
    });
});
