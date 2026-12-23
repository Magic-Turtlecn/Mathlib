import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { DEFAULT_QUESTION_DUPLICATE_THRESHOLD, duplicateQuestionSimilarity } from '@/lib/question-similarity';

export interface ImportedQuestionContent {
    questionText?: string | null;
}

interface DuplicateQuestion {
    id: string;
    similarity: number;
}

/** 分页比较当前用户的完整题库；不同题库分类也参与判重。 */
export async function findDuplicateQuestion(
    client: Prisma.TransactionClient,
    userId: string,
    content: ImportedQuestionContent,
): Promise<DuplicateQuestion | null> {
    const text = content.questionText?.trim();
    if (!text) return null;
    const user = await client.user.findUnique({ where: { id: userId }, select: { questionDuplicateThreshold: true } });
    const threshold = user?.questionDuplicateThreshold ?? DEFAULT_QUESTION_DUPLICATE_THRESHOLD;
    if (threshold >= 100) return null;

    const pageSize = 200;
    let cursor: string | undefined;
    let bestMatch: DuplicateQuestion | null = null;
    while (true) {
        const candidates = await client.errorItem.findMany({
            where: { userId },
            select: { id: true, questionText: true },
            orderBy: { id: 'asc' },
            take: pageSize,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        for (const candidate of candidates) {
            const candidateText = candidate.questionText?.trim();
            if (!candidateText) continue;
            const similarity = duplicateQuestionSimilarity(text, candidateText, threshold);
            if (similarity !== null && (!bestMatch || similarity > bestMatch.similarity)) {
                bestMatch = { id: candidate.id, similarity };
                if (similarity === 1) return bestMatch;
            }
        }
        if (candidates.length < pageSize) return bestMatch;
        cursor = candidates[candidates.length - 1].id;
    }
}

/** 返回命中的原题，不再写入任何做错/练习记录。 */
export async function formatDuplicateQuestion(
    client: Prisma.TransactionClient,
    userId: string,
    duplicate: DuplicateQuestion,
) {
    const existing = await client.errorItem.findFirstOrThrow({
        where: { id: duplicate.id, userId },
        include: { tags: true, subject: { select: { id: true, name: true } } },
    });
    return {
        ...existing,
        duplicate: true as const,
        similarity: duplicate.similarity,
        message: '检测到重复题目，已为你定位到题库中已有题目。',
    };
}

// 进程内导入事务队列：SQLite 同一时刻只允许一个写事务
let importQueue: Promise<unknown> = Promise.resolve();

function isRetryableWriteConflict(error: unknown): boolean {
    const code = (error as { code?: string })?.code;
    const message = error instanceof Error ? error.message : String(error);
    return code === 'P2034' || code === 'P1008' || /database is locked|SQLITE_BUSY/i.test(message);
}

async function runWithRetry<T>(operation: (client: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try {
            return await prisma.$transaction(operation, { maxWait: 10000, timeout: 30000 });
        } catch (error) {
            if (attempt >= 2 || !isRetryableWriteConflict(error)) throw error;
        }
    }
}

/** 判重与写入一起提交，并在进程内串行执行，避免并发导入锁等待。 */
export function runQuestionImportTransaction<T>(operation: (client: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const run = importQueue.then(() => runWithRetry(operation));
    importQueue = run.catch(() => undefined);
    return run;
}
