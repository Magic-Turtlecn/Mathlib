import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
    const existing = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
    if (existing) {
        console.log(`本地用户已存在: ${existing.email}`);
        return;
    }

    const user = await prisma.user.create({
        data: {
            email: "local@mathlib",
            name: "本地用户",
            educationStage: "junior_high",
            enrollmentYear: 2025,
        },
    });
    console.log(`已创建默认本地用户: ${user.email}`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
