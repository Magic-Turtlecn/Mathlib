import { prisma } from "@/lib/prisma";

export const DEFAULT_LOCAL_USER_EMAIL = "local@mathlib";

/**
 * 纯本地单用户模式：获取唯一本地用户，若数据库为空则自动初始化一条默认记录。
 * 这样无需账号、登录、密码或会话 Cookie，同时兼容已有数据库中的关联数据。
 */
export async function getLocalUser() {
    const existing = await prisma.user.findFirst({
        orderBy: { createdAt: "asc" },
    });
    if (existing) return existing;

    return prisma.user.create({
        data: {
            email: DEFAULT_LOCAL_USER_EMAIL,
            name: "本地用户",
            educationStage: "junior_high",
            enrollmentYear: 2025,
        },
    });
}
