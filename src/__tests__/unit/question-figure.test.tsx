import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { prepareSvgForImg, QuestionFigure } from '@/components/question-figure';
import { LanguageProvider } from '@/contexts/LanguageContext';

const render = (svg: string | null) => renderToStaticMarkup(<LanguageProvider><QuestionFigure svg={svg} /></LanguageProvider>);

describe('题目配图', () => {
    it('以 <img> 加载 SVG data URI，不把 SVG 直接插入页面', () => {
        const markup = render('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>');
        expect(markup).toContain('<img');
        expect(markup).toContain('src="data:image/svg+xml;charset=utf-8,');
        expect(markup).not.toContain('<svg');
        expect(markup).toContain('alt="题目配图"');
    });

    it('仅含 viewBox 时自动补齐显式宽高并转义孤立的 & 符号以保证 <img> 正常显示', () => {
        const prepared = prepareSvgForImg('<svg viewBox="0 0 320 240"><text>A & B</text></svg>');
        expect(prepared.width).toBe(320);
        expect(prepared.height).toBe(240);
        expect(prepared.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
        expect(prepared.svg).toContain('width="320"');
        expect(prepared.svg).toContain('height="240"');
        expect(prepared.svg).toContain('A &amp; B');

        const markup = render('<svg viewBox="0 0 320 240"><circle cx="10" cy="10" r="5"/></svg>');
        expect(markup).toContain('width="320"');
        expect(markup).toContain('height="240"');
    });

    it('没有配图时不渲染', () => {
        expect(render(null)).toBe('');
    });
});
