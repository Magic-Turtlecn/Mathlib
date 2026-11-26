import { act } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CorrectionEditor } from '@/components/correction-editor';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import { translations } from '@/lib/translations';

vi.mock('@/lib/api-client', () => ({ apiClient: { get: vi.fn(async (url: string) => url === '/api/notebooks' ? [] : {}), post: vi.fn() } }));
vi.mock('@/lib/frontend-logger', () => ({ frontendLogger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/notebook-selector', () => ({ NotebookSelector: () => null }));
vi.mock('@/components/tag-input', () => ({ TagInput: () => null }));
vi.mock('@/components/markdown-renderer', () => ({ MarkdownRenderer: ({ content }: { content: string }) => <span>{content}</span> }));
vi.mock('@/components/geogebra-demo', () => ({ GeogebraDemo: () => null }));
vi.mock('@/components/ui/select', () => ({
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) => <select value={value} onChange={(event) => onValueChange(event.target.value)}>{children}</select>,
    SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
    SelectTrigger: () => null,
    SelectValue: () => null,
}));

let container: HTMLDivElement;
let root: Root;
const onSave = vi.fn(async () => undefined);

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('alert', vi.fn());
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

async function renderEditor(extra: Partial<ComponentProps<typeof CorrectionEditor>['initialData']> = {}) {
    await act(async () => root.render(
        <LanguageProvider><CorrectionEditor initialData={{
            questionText: '求和', questionType: 'solution', answerText: '4', analysis: '解析', subject: '数学', knowledgePoints: [], requiresImage: false,
            wrongAnswerText: '', mistakeAnalysis: '', mistakeStatus: 'unknown', ...extra,
        }} initialSubjectId="math" onSave={onSave} onCancel={() => undefined} /></LanguageProvider>,
    ));
}
const paperSelect = () => Array.from(container.querySelectorAll('select')).find((select) => select.querySelector('option[value="other"]'))!;
const clickStar = (stars: number) => act(async () => container.querySelector<HTMLButtonElement>(`button[aria-label="设为 ${stars} 星"]`)!.click());
const clickButton = (text: string) => act(async () => Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes(text))!.click());
const selectPaper = (value: string) => act(async () => {
    const select = paperSelect();
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
});

describe('校对页的默认卷别与手工覆盖', () => {
    it.each([[1, 'a'], [2, 'a'], [3, 'a'], [4, 'b'], [5, 'b']] as const)('%i 星校对题默认显示并保存为 %s 卷', async (difficultyStars, paperLevel) => {
        await renderEditor({ difficultyStars });
        expect(paperSelect().value).toBe(paperLevel);
        await clickButton(translations.zh.editor.save);
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ paperLevel, difficultyStars }));
    });

    it('未手工选卷时，修改星级会更新默认卷别', async () => {
        await renderEditor({ difficultyStars: 3 });
        await clickStar(4);
        expect(paperSelect().value).toBe('b');
        await clickStar(2);
        expect(paperSelect().value).toBe('a');
    });

    it('手工改为 A 卷后，再修改星级仍保留手工选择', async () => {
        await renderEditor({ difficultyStars: 4 });
        await selectPaper('a');
        await clickStar(5);
        expect(paperSelect().value).toBe('a');
        await clickButton(translations.zh.editor.save);
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ paperLevel: 'a', difficultyStars: 5 }));
    });

    it('重新解题补评星级会更新默认卷别，手工选择「其他」后保留', async () => {
        vi.mocked(apiClient.post).mockResolvedValue({ answerText: '4', analysis: '解析', knowledgePoints: [], mistakeStatus: 'unknown', difficultyStars: 5 });
        await renderEditor();
        await clickButton(translations.zh.editor.reanswer);
        expect(paperSelect().value).toBe('b');
        await selectPaper('other');
        await clickButton(translations.zh.editor.reanswer);
        expect(paperSelect().value).toBe('other');
    });
    it('右侧预览区正确渲染题干 SVG 配图与图形选项，并支持单独移除配图', async () => {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="20"/></svg>';
        await act(async () => root.render(
            <LanguageProvider><CorrectionEditor
                initialData={{
                    questionText: '如图所示选择题',
                    questionType: 'choice',
                    answerText: 'A',
                    analysis: '解析',
                    subject: '数学',
                    knowledgePoints: [],
                    requiresImage: true,
                    hasFigure: true,
                    figureSvg: svg,
                    options: [{ label: 'A', text: '选项甲', figureSvg: null }],
                    wrongAnswerText: '',
                    mistakeAnalysis: '',
                    mistakeStatus: 'unknown',
                }}
                initialSubjectId="math"
                imagePreview="data:image/png;base64,QUJD"
                onSave={onSave}
                onCancel={() => undefined}
            /></LanguageProvider>,
        ));

        expect(container.querySelector('img[alt="题目配图"]')).not.toBeNull();
        expect(container.textContent).toContain('选项甲');

        await clickButton(translations.zh.figure.remove);
        expect(container.querySelector('img[alt="题目配图"]')).toBeNull();
    });
});
