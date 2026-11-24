import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    saveErrorListSnapshot,
    getAndConsumeErrorListSnapshot,
    clearErrorListSnapshot,
    clearAllErrorListSnapshots,
    type ErrorListSnapshot,
} from '@/lib/error-list-scroll-memory';

describe('error-list-scroll-memory', () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.restoreAllMocks();
    });

    const mockSnapshot: Omit<ErrorListSnapshot, 'timestamp'> = {
        page: 2,
        search: '二次函数',
        timeFilter: 'week',
        gradeFilter: '初三上',
        chapterFilter: '第一章',
        paperLevelFilter: 'a',
        questionTypeFilter: 'solution',
        selectedTag: '抛物线焦点',
        scrollY: 850,
        clickedItemId: 'item-123',
    };

    it('保存快照后应能正确获取，并自动消费待恢复标志', () => {
        saveErrorListSnapshot(undefined, mockSnapshot);

        const restored = getAndConsumeErrorListSnapshot(undefined);
        expect(restored).not.toBeNull();
        expect(restored?.page).toBe(2);
        expect(restored?.search).toBe('二次函数');
        expect(restored?.timeFilter).toBe('week');
        expect(restored?.gradeFilter).toBe('初三上');
        expect(restored?.paperLevelFilter).toBe('a');
        expect(restored?.questionTypeFilter).toBe('solution');
        expect(restored?.selectedTag).toBe('抛物线焦点');
        expect(restored?.scrollY).toBe(850);
        expect(restored?.clickedItemId).toBe('item-123');

        // 第二次获取应该返回 null（已被消费）
        const secondTime = getAndConsumeErrorListSnapshot(undefined);
        expect(secondTime).toBeNull();
    });

    it('区分不同的 subjectId 快照', () => {
        saveErrorListSnapshot('subject-a', {
            ...mockSnapshot,
            page: 3,
            scrollY: 1200,
        });
        saveErrorListSnapshot('subject-b', {
            ...mockSnapshot,
            page: 1,
            scrollY: 300,
        });

        const restoredA = getAndConsumeErrorListSnapshot('subject-a');
        expect(restoredA?.page).toBe(3);
        expect(restoredA?.scrollY).toBe(1200);

        const restoredB = getAndConsumeErrorListSnapshot('subject-b');
        expect(restoredB?.page).toBe(1);
        expect(restoredB?.scrollY).toBe(300);

        // 未保存的 subject 返回 null
        expect(getAndConsumeErrorListSnapshot('subject-c')).toBeNull();
    });

    it('clearErrorListSnapshot 清除单个快照', () => {
        saveErrorListSnapshot('subject-x', mockSnapshot);
        clearErrorListSnapshot('subject-x');

        expect(getAndConsumeErrorListSnapshot('subject-x')).toBeNull();
    });

    it('clearAllErrorListSnapshots 清除所有题库快照与标记', () => {
        saveErrorListSnapshot(undefined, mockSnapshot);
        saveErrorListSnapshot('subject-1', mockSnapshot);
        sessionStorage.setItem('other_app_key', 'keep_me');

        clearAllErrorListSnapshots();

        expect(getAndConsumeErrorListSnapshot(undefined)).toBeNull();
        expect(getAndConsumeErrorListSnapshot('subject-1')).toBeNull();
        expect(sessionStorage.getItem('other_app_key')).toBe('keep_me');
    });

    it('在 sessionStorage 异常时不抛出错误', () => {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });

        expect(() => {
            saveErrorListSnapshot(undefined, mockSnapshot);
        }).not.toThrow();
    });
});
