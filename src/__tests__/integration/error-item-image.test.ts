/**
 * /api/error-items/:id/image API 集成测试：替换与移除题目原图
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    user: { findUnique: vi.fn() },
    errorItem: { findUnique: vi.fn(), update: vi.fn() },
    session: { user: { email: 'user@example.com' }, expires: '2099-01-01' } as { user: { email: string }; expires: string } | null,
}));

vi.mock('@/lib/prisma', () => ({ prisma: { user: mocks.user, errorItem: mocks.errorItem } }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(() => Promise.resolve(mocks.session)) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));

import { PUT, DELETE } from '@/app/api/error-items/[id]/image/route';

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const validImage = 'data:image/png;base64,iVBORw0KGgo=';

describe('/api/error-items/:id/image', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
        mocks.user.findUnique.mockResolvedValue({ id: 'user-1' });
        mocks.errorItem.findUnique.mockResolvedValue({ userId: 'user-1' });
        mocks.errorItem.update.mockImplementation(async ({ data }) => data);
    });

    describe('PUT 替换原题图片', () => {
        const callPut = (body: unknown) => PUT(new Request('http://localhost/api/error-items/e1/image', {
            method: 'PUT',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
        }), params('e1'));

        it('合法图片数据替换成功', async () => {
            const response = await callPut({ imageDataUrl: validImage });
            expect(response.status).toBe(200);
            expect(await response.json()).toEqual({ originalImageUrl: validImage });
            expect(mocks.errorItem.update).toHaveBeenCalledWith({
                where: { id: 'e1' },
                data: { originalImageUrl: validImage },
            });
        });

        it('非法图片格式返回 400', async () => {
            const response = await callPut({ imageDataUrl: 'https://example.com/a.png' });
            expect(response.status).toBe(400);
            expect((await response.json()).message).toBe('INVALID_IMAGE');
            expect(mocks.errorItem.update).not.toHaveBeenCalled();
        });

        it('未登录返回 401，他人题目或不存在返回 404', async () => {
            mocks.session = null;
            expect((await callPut({ imageDataUrl: validImage })).status).toBe(401);

            mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
            mocks.errorItem.findUnique.mockResolvedValueOnce({ userId: 'other-user' });
            expect((await callPut({ imageDataUrl: validImage })).status).toBe(404);

            mocks.errorItem.findUnique.mockResolvedValueOnce(null);
            expect((await callPut({ imageDataUrl: validImage })).status).toBe(404);
        });
    });

    describe('DELETE 移除原题图片', () => {
        const callDelete = () => DELETE(new Request('http://localhost/api/error-items/e1/image', {
            method: 'DELETE',
        }), params('e1'));

        it('成功清空原题图片为空字符串', async () => {
            const response = await callDelete();
            expect(response.status).toBe(200);
            expect(await response.json()).toEqual({ originalImageUrl: '' });
            expect(mocks.errorItem.update).toHaveBeenCalledWith({
                where: { id: 'e1' },
                data: { originalImageUrl: '' },
            });
        });

        it('未登录返回 401，他人题目或不存在返回 404', async () => {
            mocks.session = null;
            expect((await callDelete()).status).toBe(401);

            mocks.session = { user: { email: 'user@example.com' }, expires: '2099-01-01' };
            mocks.errorItem.findUnique.mockResolvedValueOnce({ userId: 'other-user' });
            expect((await callDelete()).status).toBe(404);

            mocks.errorItem.findUnique.mockResolvedValueOnce(null);
            expect((await callDelete()).status).toBe(404);
            expect(mocks.errorItem.update).not.toHaveBeenCalled();
        });

        it('数据库异常时返回 500', async () => {
            mocks.errorItem.update.mockRejectedValueOnce(new Error('DB failed'));
            const response = await callDelete();
            expect(response.status).toBe(500);
            expect((await response.json()).message).toBe('Failed to remove image');
        });
    });
});
