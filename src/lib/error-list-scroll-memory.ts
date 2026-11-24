import type { PaperLevelFilter, QuestionTypeFilter, TimeFilter } from "@/lib/error-list-filters";

export interface ErrorListSnapshot {
    page: number;
    search: string;
    timeFilter: TimeFilter;
    gradeFilter: string;
    chapterFilter: string;
    paperLevelFilter: PaperLevelFilter;
    questionTypeFilter: QuestionTypeFilter;
    selectedTag: string | null;
    scrollY: number;
    clickedItemId?: string;
    timestamp: number;
}

const SNAPSHOT_KEY_PREFIX = "mathlib_error_list_snapshot_";
const RESTORE_FLAG_PREFIX = "mathlib_error_list_should_restore_";

function getStorageKey(subjectId: string | undefined): string {
    return `${SNAPSHOT_KEY_PREFIX}${subjectId || "all"}`;
}

function getRestoreFlagKey(subjectId: string | undefined): string {
    return `${RESTORE_FLAG_PREFIX}${subjectId || "all"}`;
}

/**
 * 保存题库列表的当前状态与滚动位置快照，并标记需要恢复
 */
export function saveErrorListSnapshot(
    subjectId: string | undefined,
    snapshot: Omit<ErrorListSnapshot, "timestamp">
): void {
    if (typeof window === "undefined") return;
    try {
        const key = getStorageKey(subjectId);
        const flagKey = getRestoreFlagKey(subjectId);
        const data: ErrorListSnapshot = {
            ...snapshot,
            timestamp: Date.now(),
        };
        sessionStorage.setItem(key, JSON.stringify(data));
        sessionStorage.setItem(flagKey, "true");
    } catch {
        // 忽略私密浏览或配额限制等异常
    }
}

/**
 * 获取并消费恢复标记。若标记存在，返回保存的快照并清除标记；否则返回 null
 */
export function getAndConsumeErrorListSnapshot(
    subjectId: string | undefined
): ErrorListSnapshot | null {
    if (typeof window === "undefined") return null;
    try {
        const key = getStorageKey(subjectId);
        const flagKey = getRestoreFlagKey(subjectId);
        const shouldRestore = sessionStorage.getItem(flagKey);

        if (!shouldRestore) return null;

        // 消费恢复标记，避免后续主动导航误用
        sessionStorage.removeItem(flagKey);

        const raw = sessionStorage.getItem(key);
        if (!raw) return null;

        const snapshot = JSON.parse(raw) as ErrorListSnapshot;
        return snapshot;
    } catch {
        return null;
    }
}

/**
 * 清除指定笔记本或题库的快照与恢复标记
 */
export function clearErrorListSnapshot(subjectId?: string): void {
    if (typeof window === "undefined") return;
    try {
        const key = getStorageKey(subjectId);
        const flagKey = getRestoreFlagKey(subjectId);
        sessionStorage.removeItem(key);
        sessionStorage.removeItem(flagKey);
    } catch {
        // 忽略异常
    }
}

/**
 * 清除所有题库列表的快照与恢复标记（例如在全局导航中主动点击题库首页时）
 */
export function clearAllErrorListSnapshots(): void {
    if (typeof window === "undefined") return;
    try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
            const key = sessionStorage.key(i);
            if (key && (key.startsWith(SNAPSHOT_KEY_PREFIX) || key.startsWith(RESTORE_FLAG_PREFIX))) {
                keysToRemove.push(key);
            }
        }
        for (const key of keysToRemove) {
            sessionStorage.removeItem(key);
        }
    } catch {
        // 忽略异常
    }
}
