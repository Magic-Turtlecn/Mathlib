import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarkdownEditor } from '@/components/markdown-editor';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { isCursorInsideMath, latexToSvgText } from '@/lib/latex-to-svg-text';

describe('latex-to-svg-text 工具', () => {
    it('能够将常见 LaTeX 公式转为矢量图可读 Unicode 数学符号', () => {
        expect(latexToSvgText('\\frac{1}{2}')).toBe('½');
        expect(latexToSvgText('\\sqrt{3}')).toBe('√3');
        expect(latexToSvgText('x^2 + y^2')).toBe('x² + y²');
        expect(latexToSvgText('A_1')).toBe('A₁');
        expect(latexToSvgText('30^\\circ')).toBe('30°');
        expect(latexToSvgText('\\angle ABC = 60^\\circ')).toBe('∠ ABC = 60°');
        expect(latexToSvgText('$\\triangle ABC \\cong \\triangle DEF$')).toBe('△ ABC ≅ △ DEF');
    });

    it('isCursorInsideMath 准确识别光标是否在数学定界符内', () => {
        expect(isCursorInsideMath('已知 $x + 1$，求值', 5)).toBe(true);
        expect(isCursorInsideMath('已知 $x + 1$，求值', 12)).toBe(false);
        expect(isCursorInsideMath('金额 \\$5 与 $a$', 6)).toBe(false);
        expect(isCursorInsideMath('$$x^2 + 1$$', 4)).toBe(true);
    });
});

describe('MarkdownEditor 集成公式编辑器', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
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

    it('打开公式编辑器点击快捷符号时，自动包裹 $...$ 并插入文本框', async () => {
        function Harness() {
            const [val, setVal] = useState('已知 ');
            return <MarkdownEditor value={val} onChange={setVal} />;
        }

        await act(async () => {
            root.render(
                <LanguageProvider>
                    <Harness />
                </LanguageProvider>
            );
        });

        const toggleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('公式编辑器')
        );
        expect(toggleBtn).toBeTruthy();
        await act(async () => {
            toggleBtn?.click();
        });

        const fracBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('a/b 分式')
        );
        expect(fracBtn).toBeTruthy();
        await act(async () => {
            fracBtn?.click();
        });

        const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
        expect(textarea.value).toBe('已知 $\\frac{a}{b}$');
    });
});
