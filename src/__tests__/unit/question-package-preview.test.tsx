import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { PackageBatchPanel } from '@/components/package-import/package-batch-panel';
import { QuestionPackagePreviewDialog } from '@/components/package-import/question-package-preview-dialog';
import type { ParsedQuestionPackage } from '@/lib/question-package-parser';

const samplePackages: ParsedQuestionPackage[] = [
    {
        questionText: '已知 $x + y = 3$，求 $x^2 + y^2$ 的值。',
        answerText: '$x^2 + y^2 = 5$',
        analysis: '利用完全平方公式展开。',
        questionType: 'solution',
        gradeSemester: '八年级上',
        paperLevel: 'b',
        difficultyStars: 3,
        knowledgePoints: ['完全平方公式', '代数求值'],
        subject: '数学',
        hasFigure: false,
    },
    {
        questionText: '选择题：下列哪个是无理数？',
        answerText: 'B',
        analysis: '$\\sqrt{2}$ 是无理数。',
        questionType: 'choice',
        gradeSemester: '七年级下',
        paperLevel: 'a',
        difficultyStars: 2,
        knowledgePoints: ['无理数的认识'],
        subject: '数学',
        hasFigure: false,
        options: [
            { label: 'A', text: '1/3' },
            { label: 'B', text: '$\\sqrt{2}$' },
            { label: 'C', text: '0' },
            { label: 'D', text: '-5' },
        ],
    },
];

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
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
});

describe('多题批量录入与反选面板 (PackageBatchPanel)', () => {
    it('正常渲染题包列表，支持全选、反选与勾选状态', async () => {
        const onToggleSelect = vi.fn();
        const onSelectAll = vi.fn();
        const onInvertSelection = vi.fn();
        const onDeselectAll = vi.fn();
        const onClickPreview = vi.fn();
        const onRemovePackage = vi.fn();
        const onClear = vi.fn();
        const onDirectImportBatch = vi.fn();

        const selectedIndices = new Set([0, 1]);

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <PackageBatchPanel
                        packages={samplePackages}
                        selectedIndices={selectedIndices}
                        onToggleSelect={onToggleSelect}
                        onSelectAll={onSelectAll}
                        onInvertSelection={onInvertSelection}
                        onDeselectAll={onDeselectAll}
                        onClickPreview={onClickPreview}
                        onRemovePackage={onRemovePackage}
                        onClear={onClear}
                        onDirectImportBatch={onDirectImportBatch}
                        isSavingDirect={false}
                        savingProgress={null}
                    />
                </LanguageProvider>
            );
        });

        // 验证标题与数量
        expect(container.textContent).toContain('成功解析多题数据包');
        expect(container.textContent).toContain('第 1 题');
        expect(container.textContent).toContain('第 2 题');
        expect(container.textContent).toContain('已选 2 / 2 题');

        // 测试反选按钮点击
        const invertBtn = Array.from(container.querySelectorAll('button')).find(
            (b) => b.textContent?.includes('反选')
        );
        expect(invertBtn).toBeTruthy();
        act(() => {
            invertBtn?.click();
        });
        expect(onInvertSelection).toHaveBeenCalledTimes(1);

        // 测试全不选按钮点击
        const deselectBtn = Array.from(container.querySelectorAll('button')).find(
            (b) => b.textContent?.includes('全不选')
        );
        expect(deselectBtn).toBeTruthy();
        act(() => {
            deselectBtn?.click();
        });
        expect(onDeselectAll).toHaveBeenCalledTimes(1);

        // 点击录入按钮
        const importBtn = Array.from(container.querySelectorAll('button')).find(
            (b) => b.textContent?.includes('一键全部录入题库')
        );
        expect(importBtn).toBeTruthy();
        act(() => {
            importBtn?.click();
        });
        expect(onDirectImportBatch).toHaveBeenCalledTimes(1);
    });

    it('部分反选时，录入按钮正确显示选中的题目数量', async () => {
        // 只选中第 1 题 (index 0)
        const selectedIndices = new Set([0]);

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <PackageBatchPanel
                        packages={samplePackages}
                        selectedIndices={selectedIndices}
                        onToggleSelect={vi.fn()}
                        onSelectAll={vi.fn()}
                        onInvertSelection={vi.fn()}
                        onDeselectAll={vi.fn()}
                        onClickPreview={vi.fn()}
                        onRemovePackage={vi.fn()}
                        onClear={vi.fn()}
                        onDirectImportBatch={vi.fn()}
                        isSavingDirect={false}
                        savingProgress={null}
                    />
                </LanguageProvider>
            );
        });

        expect(container.textContent).toContain('已选 1 / 2 题');
        expect(container.textContent).toContain('一键录入选中的 1 道题目');
        expect(container.textContent).toContain('不录入 (已反选)');
    });
});

describe('题目高保真预览与编辑弹窗 (QuestionPackagePreviewDialog)', () => {
    it('正确展示进入题库效果预览与编辑保存', async () => {
        const onSave = vi.fn();
        const onClose = vi.fn();
        const onNavigate = vi.fn();
        const onToggleSelect = vi.fn();

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <QuestionPackagePreviewDialog
                        isOpen={true}
                        onClose={onClose}
                        packageData={samplePackages[0]}
                        currentIndex={0}
                        totalCount={2}
                        onSave={onSave}
                        onNavigate={onNavigate}
                        isSelected={true}
                        onToggleSelect={onToggleSelect}
                    />
                </LanguageProvider>
            );
        });

        // 默认处于题库效果预览 Tab
        expect(document.body.textContent).toContain('题目预览与编辑');
        expect(document.body.textContent).toContain('标准答案');
        expect(document.body.textContent).toContain('思路解析');
        expect(document.body.textContent).toContain('完全平方公式');

        // 切换到编辑 Tab
        const editTabBtn = Array.from(document.body.querySelectorAll('[role="tab"]')).find(
            (el) => el.textContent?.includes('编辑')
        );
        expect(editTabBtn).toBeTruthy();
        await act(async () => {
            (editTabBtn as HTMLElement).click();
        });

        // 修改题干内容
        const textarea = document.body.querySelector('textarea#edit-question-text') as HTMLTextAreaElement;
        expect(textarea).toBeTruthy();
        act(() => {
            const nativeSetter = Object.getOwnPropertyDescriptor(
                window.HTMLTextAreaElement.prototype,
                'value'
            )?.set;
            nativeSetter?.call(textarea, '修改后的题干测试内容');
            textarea.dispatchEvent(new Event('change', { bubbles: true }));
        });

        // 点击保存修改按钮
        const saveBtn = Array.from(document.body.querySelectorAll('button')).find(
            (b) => b.textContent?.includes('保存修改')
        );
        expect(saveBtn).toBeTruthy();
        act(() => {
            saveBtn?.click();
        });

        expect(onSave).toHaveBeenCalledWith(
            0,
            expect.objectContaining({
                questionText: '修改后的题干测试内容',
            })
        );
    });
});
