import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockFindFirst, mockFindUnique, mockCompare } = vi.hoisted(() => ({
    mockFindFirst: vi.fn(),
    mockFindUnique: vi.fn(),
    mockCompare: vi.fn(),
}));

vi.mock('@next-auth/prisma-adapter', () => ({
    PrismaAdapter: vi.fn(() => ({})),
}));

vi.mock('@/lib/prisma', () => ({
    prisma: {
        user: {
            findFirst: mockFindFirst,
            findUnique: mockFindUnique,
        },
    },
}));

vi.mock('bcryptjs', () => ({
    compare: mockCompare,
}));

vi.mock('@/lib/logger', () => ({
    createLogger: vi.fn(() => ({
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    })),
}));

import { authOptions } from '@/lib/auth';

type CredentialsProviderLike = {
    options?: {
        authorize?: (credentials: Record<string, string> | undefined) => Promise<unknown>;
    };
    authorize?: (credentials: Record<string, string> | undefined) => Promise<unknown>;
};

function getAuthorize() {
    const provider = authOptions.providers[0] as unknown as CredentialsProviderLike;
    const fn = provider.options?.authorize ?? provider.authorize;
    if (!fn) {
        throw new Error('CredentialsProvider authorize handler not found');
    }
    return fn;
}

describe('authOptions CredentialsProvider', () => {
    const originalSingleUserMode = process.env.SINGLE_USER_MODE;

    beforeEach(() => {
        vi.clearAllMocks();
        process.env.SINGLE_USER_MODE = 'false';
    });

    afterEach(() => {
        process.env.SINGLE_USER_MODE = originalSingleUserMode;
    });

    it('多用户模式下拒绝 autoLogin 免密登录管理员', async () => {
        const authorize = getAuthorize();
        mockFindFirst.mockResolvedValue({
            id: 'admin-1',
            email: 'admin@localhost',
            name: 'Admin',
            role: 'admin',
            isActive: true,
        });

        const result = await authorize({ autoLogin: 'true' });

        expect(result).toBeNull();
        expect(mockFindFirst).not.toHaveBeenCalled();
    });

    it('未设置 SINGLE_USER_MODE 时同样拒绝 autoLogin 免密登录', async () => {
        delete process.env.SINGLE_USER_MODE;
        const authorize = getAuthorize();

        const result = await authorize({ autoLogin: 'true' });

        expect(result).toBeNull();
        expect(mockFindFirst).not.toHaveBeenCalled();
    });

    it('单用户模式下允许 autoLogin 自动登录默认管理员', async () => {
        process.env.SINGLE_USER_MODE = 'true';
        const authorize = getAuthorize();
        mockFindFirst.mockResolvedValueOnce({
            id: 'admin-1',
            email: 'admin@localhost',
            name: 'Admin',
            role: 'admin',
            isActive: true,
        });

        const result = await authorize({ autoLogin: 'true' });

        expect(result).toEqual({
            id: 'admin-1',
            email: 'admin@localhost',
            name: 'Admin',
            role: 'admin',
        });
    });

    it('常规邮箱密码校验通过时返回用户信息', async () => {
        const authorize = getAuthorize();
        mockFindUnique.mockResolvedValue({
            id: 'user-1',
            email: 'user@example.com',
            name: 'User',
            role: 'user',
            isActive: true,
            password: 'hashed-password',
        });
        mockCompare.mockResolvedValue(true);

        const result = await authorize({
            email: 'user@example.com',
            password: 'correct-password',
        });

        expect(result).toEqual({
            id: 'user-1',
            email: 'user@example.com',
            name: 'User',
            role: 'user',
        });
    });
});
