/**
 * 录入题库自定义标签功能单元测试
 * 覆盖 mergeKnowledgeTags 工具、TagInput 自定义创建交互以及 TextInputZone 题包导入附加标签
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { TagInput } from '@/components/tag-input';
import { TextInputZone } from '@/components/text-input-zone';
import { mergeKnowledgeTags } from '@/lib/item-tags';

const mocks = vi.hoisted(() => ({
    get: vi.fn(),
}));

vi.mock('@/lib/api-client', () => ({
    apiClient: { get: mocks.get },
}));
vi.mock('@/lib/frontend-logger', () => ({
    frontendLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/feedback', () => ({
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => {
        root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
});

describe('mergeKnowledgeTags', () => {
    it('合并并去重基础知识点与自定义标签', () => {
        expect(mergeKnowledgeTags(['数轴的三要素', '绝对值'], [' 期中压轴 ', '绝对值', ''])).toEqual([
            '数轴的三要素',
            '绝对值',
            '期中压轴',
        ]);
    });

    it('无自定义标签时保持原数组不变', () => {
        const base = ['有理数的意义'];
        expect(mergeKnowledgeTags(base, [])).toBe(base);
    });
});

describe('TagInput 自定义标签交互', () => {
    it('存在模糊建议但未用方向键选择时，回车直接添加用户输入的自定义标签', async () => {
        mocks.get.mockResolvedValue({ suggestions: ['二次函数的定义与自变量取值范围'] });
        const onChange = vi.fn();

        await act(async () => {
            root.render(<TagInput value={[]} onChange={onChange} subject="math" addButtonLabel="添加" />);
        });

        const input = container.querySelector('input') as HTMLInputElement;
        expect(input).toBeTruthy();

        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
            setter?.call(input, '二次函数');
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await act(async () => {});

        await act(async () => {
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        });

        expect(onChange).toHaveBeenCalledWith(['二次函数']);
    });

    it('可通过行内添加按钮直接创建自定义标签', async () => {
        mocks.get.mockResolvedValue({ suggestions: [] });
        const onChange = vi.fn();

        await act(async () => {
            root.render(<TagInput value={['已有标签']} onChange={onChange} addButtonLabel="添加" />);
        });

        const input = container.querySelector('input') as HTMLInputElement;
        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
            setter?.call(input, '一诊模拟');
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });

        const addBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('添加'));
        expect(addBtn).toBeTruthy();
        await act(async () => {
            addBtn?.click();
        });

        expect(onChange).toHaveBeenCalledWith(['已有标签', '一诊模拟']);
    });

    it('输入名称精确匹配教材已有标签时，展示教材标记且不提示创建自定义标签', async () => {
        mocks.get.mockResolvedValue({
            suggestions: ['全等三角形的性质'],
            items: [{ name: '全等三角形的性质', isSystem: true, groupName: '4.2 图形的全等与全等三角形' }],
        });

        await act(async () => {
            root.render(<TagInput value={[]} onChange={vi.fn()} subject="math" addButtonLabel="添加" />);
        });

        const input = container.querySelector('input') as HTMLInputElement;
        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
            setter?.call(input, '全等三角形的性质');
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await act(async () => {});

        expect(container.textContent).toContain('教材');
        expect(container.textContent).not.toContain('添加自定义标签');
    });
});

describe('TextInputZone 录入时附加自定义标签', () => {
    it('导入单题数据包时自动合并附加的自定义标签', async () => {
        mocks.get.mockResolvedValue({ suggestions: [] });
        const onDirectImportPackage = vi.fn().mockResolvedValue(undefined);

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <TextInputZone
                        onSubmit={vi.fn()}
                        onDirectImportPackage={onDirectImportPackage}
                        isAnalyzing={false}
                        customTags={['期中压轴']}
                    />
                </LanguageProvider>
            );
        });

        const textarea = container.querySelector('textarea#question-text') as HTMLTextAreaElement;
        const pkgJson = JSON.stringify({
            questionText: '解方程 $x + 1 = 3$',
            answerText: '$x = 2$',
            analysis: '移项得 $x = 2$。',
            knowledgePoints: ['移项法则'],
        });

        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
            setter?.call(textarea, pkgJson);
            textarea.dispatchEvent(new Event('change', { bubbles: true }));
        });

        const importBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('直接一键录入题库')
        );
        expect(importBtn).toBeTruthy();

        await act(async () => {
            importBtn?.click();
        });

        expect(onDirectImportPackage).toHaveBeenCalledWith(
            expect.objectContaining({
                knowledgePoints: ['移项法则', '期中压轴'],
            })
        );
    });
});
