/**
 * 将常见 LaTeX 数学表达式转换为适合标准 SVG <text> 渲染的 Unicode 数学文本，
 * 并提供判断光标是否处于 $...$ 数学模式内的辅助方法。
 */

const SUPERSCRIPT_MAP: Record<string, string> = {
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
    '+': '⁺',
    '-': '⁻',
    '=': '⁼',
    '(': '⁽',
    ')': '⁾',
    n: 'ⁿ',
    i: 'ⁱ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
    '0': '₀',
    '1': '₁',
    '2': '₂',
    '3': '₃',
    '4': '₄',
    '5': '₅',
    '6': '₆',
    '7': '₇',
    '8': '₈',
    '9': '₉',
    '+': '₊',
    '-': '₋',
    '=': '₌',
    '(': '₍',
    ')': '₎',
    a: 'ₐ',
    e: 'ₑ',
    o: 'ₒ',
    x: 'ₓ',
    i: 'ᵢ',
    j: 'ⱼ',
    k: 'ₖ',
    n: 'ₙ',
    m: 'ₘ',
};

const FRACTION_MAP: Record<string, string> = {
    '1/2': '½',
    '1/3': '⅓',
    '2/3': '⅔',
    '1/4': '¼',
    '3/4': '¾',
    '1/5': '⅕',
    '2/5': '⅖',
    '3/5': '⅗',
    '4/5': '⅘',
    '1/6': '⅙',
    '5/6': '⅚',
    '1/8': '⅛',
    '3/8': '⅜',
    '5/8': '⅝',
    '7/8': '⅞',
};

const LATEX_SYMBOL_REPLACEMENTS: Array<[RegExp, string]> = [
    [/\\triangle/g, '△'],
    [/\\angle/g, '∠'],
    [/\\perp/g, '⊥'],
    [/\\parallel/g, '∥'],
    [/\\cong/g, '≅'],
    [/\\sim/g, '∽'],
    [/\\odot/g, '⊙'],
    [/\\circ/g, '°'],
    [/\\degree/g, '°'],
    [/\\times/g, '×'],
    [/\\div/g, '÷'],
    [/\\pm/g, '±'],
    [/\\mp/g, '∓'],
    [/\\cdot/g, '·'],
    [/\\le(?:q)?/g, '≤'],
    [/\\ge(?:q)?/g, '≥'],
    [/\\ne(?:q)?/g, '≠'],
    [/\\approx/g, '≈'],
    [/\\infty/g, '∞'],
    [/\\alpha/g, 'α'],
    [/\\beta/g, 'β'],
    [/\\gamma/g, 'γ'],
    [/\\theta/g, 'θ'],
    [/\\phi/g, 'φ'],
    [/\\lambda/g, 'λ'],
    [/\\mu/g, 'μ'],
    [/\\Delta/g, 'Δ'],
    [/\\pi/g, 'π'],
    [/\\prime/g, '′'],
    [/\\because/g, '∵'],
    [/\\therefore/g, '∴'],
    [/\\in/g, '∈'],
    [/\\notin/g, '∉'],
    [/\\cup/g, '∪'],
    [/\\cap/g, '∩'],
    [/\\emptyset/g, '∅'],
];

function mapChars(str: string, table: Record<string, string>): string | null {
    let out = '';
    for (const ch of str) {
        if (!table[ch]) return null;
        out += table[ch];
    }
    return out;
}

/**
 * 将简单的 LaTeX 公式（如 \frac{1}{2}、\sqrt{3}、x^2、A_1、30^\circ）转为 Unicode 文本，
 * 以便直接放在标准 SVG <text> 中清晰展示。
 */
export function latexToSvgText(raw: string): string {
    let text = raw.trim();
    if (!text) return '';

    // 去掉包裹的 $...$ / $$...$$
    text = text.replace(/^\$\$?([\s\S]*?)\$\$?$/, '$1').trim();

    // 处理度数：^\circ 或 ^{\circ}
    text = text.replace(/\^\s*\{\s*\\circ\s*\}|\^\s*\\circ/g, '°');

    // 处理分式 \frac{a}{b} 或 \dfrac{a}{b}
    text = text.replace(/\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_m, num: string, den: string) => {
        const key = `${num.trim()}/${den.trim()}`;
        return FRACTION_MAP[key] ?? `${num.trim()}/${den.trim()}`;
    });

    // 处理根式 \sqrt[n]{x} 与 \sqrt{x}
    text = text.replace(/\\sqrt\s*\[([^\]]+)\]\s*\{([^{}]+)\}/g, (_m, n: string, inner: string) => {
        const sup = mapChars(n.trim(), SUPERSCRIPT_MAP);
        return `${sup ?? n.trim()}√(${inner.trim()})`;
    });
    text = text.replace(/\\sqrt\s*\{([^{}]+)\}/g, (_m, inner: string) => {
        const clean = inner.trim();
        return clean.length <= 2 && /^[a-zA-Z0-9]+$/.test(clean) ? `√${clean}` : `√(${clean})`;
    });

    // 处理 \text{...}
    text = text.replace(/\\text\s*\{([^{}]*)\}/g, '$1');

    // 替换常见 LaTeX 符号命令
    for (const [pattern, replacement] of LATEX_SYMBOL_REPLACEMENTS) {
        text = text.replace(pattern, replacement);
    }

    // 处理上标 ^{...} 与 ^x
    text = text.replace(/\^\{([^{}]+)\}/g, (_m, inner: string) => mapChars(inner.trim(), SUPERSCRIPT_MAP) ?? `^(${inner.trim()})`);
    text = text.replace(/\^([a-zA-Z0-9])/g, (_m, ch: string) => SUPERSCRIPT_MAP[ch] ?? `^${ch}`);

    // 处理下标 _{...} 与 _x
    text = text.replace(/_\{([^{}]+)\}/g, (_m, inner: string) => mapChars(inner.trim(), SUBSCRIPT_MAP) ?? `_${inner.trim()}`);
    text = text.replace(/_([a-zA-Z0-9])/g, (_m, ch: string) => SUBSCRIPT_MAP[ch] ?? `_${ch}`);

    // 清理多余大括号和多余空格
    text = text.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    return text;
}

/**
 * 判断文本框的光标位置是否已经处在配对的 $...$ 或 $$...$$ 数学环境中
 */
export function isCursorInsideMath(text: string, cursorPos: number): boolean {
    const before = text.slice(0, Math.max(0, cursorPos));
    let count = 0;
    for (let i = 0; i < before.length; i++) {
        if (before[i] === '\\') {
            i++;
            continue;
        }
        if (before[i] === '$') {
            if (before[i + 1] === '$') {
                i++;
            }
            count++;
        }
    }
    return count % 2 === 1;
}
