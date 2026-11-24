import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuestionOptions } from '@/components/question-options';
import { LanguageProvider } from '@/contexts/LanguageContext';

const render = (props: React.ComponentProps<typeof QuestionOptions>) =>
    renderToStaticMarkup(
        <LanguageProvider>
            <QuestionOptions {...props} />
        </LanguageProvider>
    );

describe('试题选项组件 QuestionOptions', () => {
    it('当 options 为空或无效时返回空字符串', () => {
        expect(render({ options: null })).toBe('');
        expect(render({ options: undefined })).toBe('');
        expect(render({ options: '' })).toBe('');
        expect(render({ options: '[]' })).toBe('');
        expect(render({ options: 'invalid json' })).toBe('');
    });

    it('正确渲染纯文本选项与标签', () => {
        const options = [
            { label: 'A', text: 'x = 1', figureSvg: null },
            { label: 'B', text: 'x = 2', figureSvg: null },
        ];
        const markup = render({ options });
        expect(markup).toContain('A.');
        expect(markup).toContain('x = 1');
        expect(markup).toContain('B.');
        expect(markup).toContain('x = 2');
        expect(markup).not.toContain('<img');
    });

    it('正确渲染纯图形 SVG 选项（如几何三视图/小正方形拼图）', () => {
        const svgA = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>';
        const options = [
            { label: 'A', text: null, figureSvg: svgA },
            { label: 'B', text: null, figureSvg: null },
        ];
        const markup = render({ options });
        expect(markup).toContain('A.');
        expect(markup).toContain('<img');
        expect(markup).toContain('src="data:image/svg+xml;charset=utf-8,');
        expect(markup).toContain('alt="选项 A"');
    });

    it('支持 JSON 字符串格式的 options 参数', () => {
        const jsonStr = JSON.stringify([
            { label: 'C', text: '选项 C 内容', figureSvg: null },
            { label: 'D', text: '选项 D 内容', figureSvg: null },
        ]);
        const markup = render({ options: jsonStr });
        expect(markup).toContain('C.');
        expect(markup).toContain('选项 C 内容');
        expect(markup).toContain('D.');
        expect(markup).toContain('选项 D 内容');
    });

    it('支持高亮选中选项', () => {
        const options = [
            { label: 'A', text: '甲', figureSvg: null },
            { label: 'B', text: '乙', figureSvg: null },
        ];
        const markup = render({ options, selectedLabel: 'A', showRadio: true });
        expect(markup).toContain('●');
        expect(markup).toContain('border-primary');
    });
});
