/**
 * 题目录入保存与全屏校对流程单元测试（纯本地，无 API 调用）
 */
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { useQuestionImport } from '@/lib/use-question-import';
import type { ReviewedQuestion } from '@/lib/use-question-import';

const mocks = vi.hoisted(() => ({
    post: vi.fn(),
    push: vi.fn(),
    toastError: vi.fn(),
    toastSuccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: mocks.post } }));
vi.mock('@/lib/feedback', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }));
vi.mock('@/lib/frontend-logger', () => ({ frontendLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const sample: ReviewedQuestion = {
    questionText: '1 + 1 = ?',
    questionType: 'solution',
    answerText: '2',
    analysis: '加法',
    knowledgePoints: ['加法'],
    subject: '数学',
    requiresImage: false,
};

type Flow = ReturnType<typeof useQuestionImport>;
type Options = Parameters<typeof useQuestionImport>[0];

let root: Root;
let container: HTMLDivElement;
let flow: Flow;

function Probe({ options, onRender }: { options: Options; onRender: (value: Flow) => void }) {
    const value = useQuestionImport(options);
    useEffect(() => onRender(value));
    return null;
}

async function render(options: Partial<Options> = {}) {
    await act(async () => {
        root.render(<LanguageProvider><Probe options={{ logPrefix: '[Test]', ...options }} onRender={(value) => { flow = value; }} /></LanguageProvider>);
    });
}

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

describe('useQuestionImport 本地录入流程', () => {
    it('载入题包进入全屏校对，保存至固定题库后返回录入页并跳转', async () => {
        await render({ fixedSubjectId: 'nb-2' });

        await act(async () => flow.loadParsedData(sample));
        expect(flow.step).toBe('review');
        expect(flow.parsedData).toEqual(sample);

        mocks.post.mockResolvedValueOnce({ id: 'item-1', duplicate: false });
        await act(async () => { await flow.saveReviewed({ ...sample, subjectId: 'other' }); });

        expect(mocks.post).toHaveBeenCalledWith('/api/error-items', expect.objectContaining({
            subjectId: 'nb-2',
            originalImageUrl: '',
            questionText: '1 + 1 = ?',
        }));
        expect(mocks.push).toHaveBeenCalledWith('/notebooks/nb-2');
        expect(flow.step).toBe('upload');
    });

    it('保存时识别为重复题则跳到原题详情', async () => {
        await render();
        mocks.post.mockResolvedValueOnce({ id: 'existing', duplicate: true });
        await act(async () => { await flow.saveQuestion({ questionText: 'q', subjectId: 'nb-1' }); });
        expect(mocks.push).toHaveBeenCalledWith('/error-items/existing');
    });

    it('保存失败时提示错误并返回 false', async () => {
        await render();
        mocks.post.mockRejectedValueOnce(new Error('db down'));
        let saved = true;
        await act(async () => { saved = await flow.saveQuestion({ questionText: 'q' }); });
        expect(saved).toBe(false);
        expect(mocks.toastError).toHaveBeenCalled();
    });
});
