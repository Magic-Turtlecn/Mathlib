import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionCard } from '@/components/error-detail/question-card';
import type { ErrorItemDetail } from '@/components/error-detail/types';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import { confirmDialog, toast } from '@/lib/feedback';

vi.mock('@/lib/api-client', () => ({
    apiClient: {
        put: vi.fn(),
        post: vi.fn(),
        delete: vi.fn(),
    },
}));
vi.mock('@/lib/feedback', () => ({
    confirmDialog: vi.fn(),
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/frontend-logger', () => ({
    frontendLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/components/markdown-renderer', () => ({
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock('@/components/error-detail/question-tags', () => ({
    QuestionTags: () => null,
}));
vi.mock('@/components/error-detail/question-metadata', () => ({
    QuestionMetadata: () => null,
}));

let container: HTMLDivElement;
let root: Root;

const baseItem: ErrorItemDetail = {
    id: 'item-1',
    shortId: 'AbC123',
    questionText: '已知三角形 ABC，求面积。',
    answerText: '12',
    analysis: '解析',
    knowledgePoints: '[]',
    tags: [],
    masteryLevel: 0,
    originalImageUrl: 'data:image/png;base64,QUJD',
    userNotes: null,
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

async function renderCard(
    item: ErrorItemDetail,
    onUpdate = vi.fn(),
    saveFields = vi.fn(async () => undefined),
) {
    await act(async () => root.render(
        <LanguageProvider>
            <QuestionCard
                item={item}
                saveFields={saveFields}
                onUpdate={onUpdate}
                reload={vi.fn(async () => undefined)}
                onEnlarge={vi.fn()}
            />
        </LanguageProvider>,
    ));
    return { onUpdate, saveFields };
}

describe('QuestionCard 原题图片与配图移除操作', () => {
    it('没有原题图片时不显示移除原题图片按钮', async () => {
        await renderCard({ ...baseItem, originalImageUrl: '' });
        const buttons = Array.from(container.querySelectorAll('button')).map((b) => b.textContent || '');
        expect(buttons.some((text) => text.includes('上传原题图片'))).toBe(true);
        expect(buttons.some((text) => text.includes('移除原题图片'))).toBe(false);
    });

    it('取消确认时不发起删除请求', async () => {
        vi.mocked(confirmDialog).mockResolvedValue(false);
        const { onUpdate } = await renderCard(baseItem);

        const removeBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('移除原题图片'));
        expect(removeBtn).toBeTruthy();

        await act(async () => removeBtn!.click());

        expect(confirmDialog).toHaveBeenCalledTimes(1);
        expect(apiClient.delete).not.toHaveBeenCalled();
        expect(onUpdate).not.toHaveBeenCalled();
    });

    it('确认移除后调用 DELETE 接口并清空原题图片状态', async () => {
        vi.mocked(confirmDialog).mockResolvedValue(true);
        vi.mocked(apiClient.delete).mockResolvedValue({ originalImageUrl: '' });
        const { onUpdate } = await renderCard(baseItem);

        const removeBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('移除原题图片'));
        await act(async () => removeBtn!.click());

        expect(apiClient.delete).toHaveBeenCalledWith('/api/error-items/item-1/image');
        expect(onUpdate).toHaveBeenCalledWith({ originalImageUrl: '' });
        expect(toast.success).toHaveBeenCalled();
    });

    it('手动录入含 SVG 配图但无原图时，支持一键移除配图', async () => {
        vi.mocked(confirmDialog).mockResolvedValue(true);
        const saveFields = vi.fn(async () => undefined);
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="5"/></svg>';
        await renderCard({ ...baseItem, originalImageUrl: '', hasFigure: true, figureSvg: svg }, vi.fn(), saveFields);

        const removeFigureBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('移除配图'));
        expect(removeFigureBtn).toBeTruthy();

        await act(async () => removeFigureBtn!.click());

        expect(confirmDialog).toHaveBeenCalledTimes(1);
        expect(saveFields).toHaveBeenCalledWith({ figureSvg: null, hasFigure: false });
        expect(toast.success).toHaveBeenCalled();
    });

    it('题目详情卡片默认直接展示原题图片，也可手动折叠隐藏', async () => {
        await renderCard(baseItem);
        const origImg = container.querySelector('img[src="data:image/png;base64,QUJD"]') as HTMLImageElement;
        expect(origImg).toBeTruthy();

        const hideBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('隐藏原题图片')
        );
        expect(hideBtn).toBeTruthy();

        await act(async () => hideBtn!.click());
        expect(container.querySelector('img[src="data:image/png;base64,QUJD"]')).toBeNull();
    });
});
