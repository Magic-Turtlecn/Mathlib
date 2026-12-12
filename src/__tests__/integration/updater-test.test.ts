/**
 * /api/settings/updater-test API 集成测试
 * 测试桌面端更新源连接探测（GitHub 与 WebDAV Basic Auth）
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    mockGetServerSession: vi.fn(),
    mockGetAppConfig: vi.fn(() => ({
        aiProvider: 'minimax',
        desktopUpdater: {
            channel: 'webdav',
            webdav: {
                url: 'https://dav.jianguoyun.com/dav/MathlibUpdate/',
                username: 'parent@example.com',
                password: 'saved-app-password',
            },
        },
    })),
}));

vi.mock('next-auth', () => ({ getServerSession: mocks.mockGetServerSession }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/config', () => ({ getAppConfig: mocks.mockGetAppConfig }));

import { POST } from '@/app/api/settings/updater-test/route';

const adminSession = { user: { id: 'admin-1', email: 'admin@localhost', role: 'admin' }, expires: '2099-01-01' };
const userSession = { user: { id: 'user-1', email: 'user@localhost', role: 'user' }, expires: '2099-01-01' };

describe('/api/settings/updater-test', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.mockGetServerSession.mockResolvedValue(adminSession);
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('未登录或非管理员返回 401 / 403', async () => {
        mocks.mockGetServerSession.mockResolvedValueOnce(null);
        const unauth = await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'github' }),
        }));
        expect(unauth.status).toBe(401);

        mocks.mockGetServerSession.mockResolvedValueOnce(userSession);
        const forbiddenRes = await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'github' }),
        }));
        expect(forbiddenRes.status).toBe(403);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('拒绝非法通道或非法 WebDAV 地址', async () => {
        const badChannel = await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'ftp' }),
        }));
        expect(badChannel.status).toBe(400);

        const badUrl = await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'webdav', webdav: { url: 'invalid' } }),
        }));
        expect(badUrl.status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('WebDAV 携带 Basic Auth 请求 latest.yml 并解析版本号，支持掩码密码回退', async () => {
        fetchMock.mockResolvedValueOnce(new Response('version: 1.2.3\npath: Mathlib-Win-Setup-1.2.3-x64.exe\n', { status: 200 }));

        const response = await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({
                channel: 'webdav',
                webdav: {
                    url: 'https://dav.jianguoyun.com/dav/MathlibUpdate',
                    username: 'parent@example.com',
                    password: '********',
                },
            }),
        }));
        const data = await response.json();

        expect(response.status).toBe(200);
        expect(data).toEqual({
            ok: true,
            channel: 'webdav',
            version: '1.2.3',
            status: 200,
        });
        expect(fetchMock).toHaveBeenCalledWith(
            'https://dav.jianguoyun.com/dav/MathlibUpdate/latest.yml',
            expect.objectContaining({
                method: 'GET',
                headers: expect.objectContaining({
                    Authorization: `Basic ${Buffer.from('parent@example.com:saved-app-password').toString('base64')}`,
                }),
            })
        );
    });

    it('正确区分 401 认证失败、404 缺少清单、HTML 页面与网络错误', async () => {
        fetchMock.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));
        const authFail = await (await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'webdav', webdav: { url: 'https://dav.jianguoyun.com/dav/MathlibUpdate/' } }),
        }))).json();
        expect(authFail).toMatchObject({ ok: false, code: 'AUTH_FAILED', status: 401 });

        fetchMock.mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
        const notFound = await (await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'webdav', webdav: { url: 'https://dav.jianguoyun.com/dav/MathlibUpdate/' } }),
        }))).json();
        expect(notFound).toMatchObject({ ok: false, code: 'MANIFEST_NOT_FOUND', status: 404 });

        fetchMock.mockResolvedValueOnce(new Response('<html><body>Login</body></html>', { status: 200 }));
        const htmlRes = await (await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'github' }),
        }))).json();
        expect(htmlRes).toMatchObject({ ok: false, code: 'INVALID_MANIFEST' });

        fetchMock.mockRejectedValueOnce(new Error('ETIMEDOUT'));
        const netErr = await (await POST(new Request('http://localhost/api/settings/updater-test', {
            method: 'POST',
            body: JSON.stringify({ channel: 'github' }),
        }))).json();
        expect(netErr).toMatchObject({ ok: false, code: 'NETWORK_ERROR', message: 'ETIMEDOUT' });
    });
});
