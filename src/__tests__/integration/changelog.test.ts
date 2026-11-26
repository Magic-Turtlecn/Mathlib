import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    currentUser: { id: 'user-1', email: 'u@example.com', name: 'Tester', role: 'admin', isActive: true } as {
        id: string;
        email: string;
        name: string;
        role: string;
        isActive: boolean;
    } | null,
}));

vi.mock('@/lib/current-user', () => ({
    getCurrentUser: vi.fn(async () => mocks.currentUser),
}));

import { GET, POST } from '@/app/api/changelog/route';

let tempConfigDir: string;
let origConfigDir: string | undefined;
let origAppVersion: string | undefined;

beforeEach(() => {
    origConfigDir = process.env.CONFIG_DIR;
    origAppVersion = process.env.APP_VERSION;
    tempConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-api-cfg-'));
    process.env.CONFIG_DIR = tempConfigDir;
    process.env.APP_VERSION = '1.0.0';
    mocks.currentUser = { id: 'user-1', email: 'u@example.com', name: 'Tester', role: 'admin', isActive: true };
});

afterEach(() => {
    if (origConfigDir === undefined) delete process.env.CONFIG_DIR;
    else process.env.CONFIG_DIR = origConfigDir;
    if (origAppVersion === undefined) delete process.env.APP_VERSION;
    else process.env.APP_VERSION = origAppVersion;
    fs.rmSync(tempConfigDir, { recursive: true, force: true });
    vi.clearAllMocks();
});

describe('/api/changelog', () => {
    it('未登录返回 401', async () => {
        mocks.currentUser = null;
        expect((await GET()).status).toBe(401);
        expect((await POST(new Request('http://localhost/api/changelog', { method: 'POST' }))).status).toBe(401);
    });

    it('GET 返回更新日志与未读弹窗标记，POST 记录已读后不再触发弹窗', async () => {
        const res1 = await GET();
        expect(res1.status).toBe(200);
        const body1 = await res1.json();
        expect(body1.version).toBeTruthy();
        expect(body1.shouldShowPopup).toBe(true);
        expect(Array.isArray(body1.releases)).toBe(true);

        const postRes = await POST(
            new Request('http://localhost/api/changelog', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ version: body1.version }),
            }),
        );
        expect(postRes.status).toBe(200);
        expect(await postRes.json()).toEqual({ ok: true, seenVersion: body1.version });

        const res2 = await GET();
        const body2 = await res2.json();
        expect(body2.shouldShowPopup).toBe(false);
        expect(body2.seenVersion).toBe(body1.version);
    });

    it('POST 校验非法版本字符串', async () => {
        const badRes = await POST(
            new Request('http://localhost/api/changelog', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ version: '' }),
            }),
        );
        expect(badRes.status).toBe(400);
    });
});
