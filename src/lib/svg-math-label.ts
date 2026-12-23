/**
 * 将包含根号（如 √3、√(x+1)、2√3、ⁿ√(x) 或 \sqrt{...}）的图注文本
 * 解析为标准 SVG <path> + <text> 图元，使根号上方横线（vinculum）能够完整包裹根号内元素。
 * 纯函数实现，前后端共用，不依赖任何 DOM API。
 */

export interface SvgMathTextPrimitive {
    text: string;
    x: number;
    y: number;
    fontSize: number;
}

export interface SvgMathPathPrimitive {
    d: string;
    strokeWidth: number;
}

export interface SvgMathLabelPrimitives {
    texts: SvgMathTextPrimitive[];
    paths: SvgMathPathPrimitive[];
    bounds: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
}

type LabelToken =
    | { kind: "text"; text: string }
    | { kind: "radical"; index: string; body: string };

const SUPERSCRIPT_CHAR_TO_PLAIN: Record<string, string> = {
    "⁰": "0",
    "¹": "1",
    "²": "2",
    "³": "3",
    "⁴": "4",
    "⁵": "5",
    "⁶": "6",
    "⁷": "7",
    "⁸": "8",
    "⁹": "9",
    "⁺": "+",
    "⁻": "-",
    "⁼": "=",
    "⁽": "(",
    "⁾": ")",
    "ⁿ": "n",
    "ⁱ": "i",
};

const SUPERSCRIPT_SET = new Set(Object.keys(SUPERSCRIPT_CHAR_TO_PLAIN));
const SUBSCRIPT_RE = /[₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓᵢⱼₖₙₘ]/;
const SUPERSCRIPT_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]/;

function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

function estimateCharWidthFactor(ch: string): number {
    if (ch === " ") return 0.3;
    if (".,:;!'′|".includes(ch)) return 0.32;
    if ("()[]{}".includes(ch)) return 0.38;
    if (SUPERSCRIPT_SET.has(ch) || SUBSCRIPT_RE.test(ch)) return 0.42;
    if ("ijltfI".includes(ch)) return 0.36;
    if ("MW".includes(ch)) return 0.82;
    if ("mw".includes(ch)) return 0.78;
    if (ch >= "A" && ch <= "Z") return 0.66;
    if (ch >= "0" && ch <= "9") return 0.56;
    if (ch >= "a" && ch <= "z") return 0.54;
    if ("+-=×÷±·<>≤≥≠≈°/".includes(ch)) return 0.58;
    if ("αβγθφλμΔπ△∠⊥∥≅∽⊙√".includes(ch)) return 0.68;
    if (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch)) return 1.0;
    return 0.6;
}

/**
 * 估算单段文本在 sans-serif 字体下的渲染宽度（像素）。
 */
export function estimateSvgTextWidth(text: string, fontSize: number): number {
    let factorSum = 0;
    for (const ch of text) {
        factorSum += estimateCharWidthFactor(ch);
    }
    return factorSum * fontSize;
}

function findMatchingDelimiter(src: string, openIdx: number, openCh: string, closeCh: string): number {
    let depth = 0;
    for (let i = openIdx; i < src.length; i++) {
        if (src[i] === openCh) depth++;
        else if (src[i] === closeCh) {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

/**
 * 若文本中含有 \sqrt{...} / \sqrt[n]{...}（含可选 $...$ 定界符），将其归一化为 √(...) 形式以便绘制根号横线。
 */
function normalizeInlineLatexSqrt(raw: string): string {
    if (!raw.includes("\\sqrt")) return raw;

    let src = raw.trim();
    const mathWrapped = src.match(/^\$\$?([\s\S]*?)\$\$?$/);
    if (mathWrapped) {
        src = mathWrapped[1].trim();
    }

    let out = "";
    let i = 0;
    while (i < src.length) {
        if (src.startsWith("\\sqrt", i)) {
            let cursor = i + 5;
            while (cursor < src.length && src[cursor] === " ") cursor++;

            let index = "";
            if (src[cursor] === "[") {
                const closeBracket = findMatchingDelimiter(src, cursor, "[", "]");
                if (closeBracket !== -1) {
                    index = src.slice(cursor + 1, closeBracket).trim();
                    cursor = closeBracket + 1;
                    while (cursor < src.length && src[cursor] === " ") cursor++;
                }
            }

            if (src[cursor] === "{") {
                const closeBrace = findMatchingDelimiter(src, cursor, "{", "}");
                if (closeBrace !== -1) {
                    const inner = normalizeInlineLatexSqrt(src.slice(cursor + 1, closeBrace).trim());
                    if (inner) {
                        const prefix = index ? `${index}` : "";
                        // 使用私有分隔标记仅在存在普通字符次方根索引时区分普通前置数字（如 2\sqrt{3} vs \sqrt[3]{8}）
                        out += prefix ? `\uE000${prefix}\uE001√(${inner})` : `√(${inner})`;
                        i = closeBrace + 1;
                        continue;
                    }
                }
            }
        }
        out += src[i];
        i++;
    }
    return out;
}

function decodeIndexGlyphs(raw: string): string {
    let out = "";
    for (const ch of raw) {
        out += SUPERSCRIPT_CHAR_TO_PLAIN[ch] ?? ch;
    }
    return out;
}

function tokenizeRadicalLabel(raw: string): LabelToken[] | null {
    const src = normalizeInlineLatexSqrt(raw);
    if (!src.includes("√")) return null;

    const tokens: LabelToken[] = [];
    let textBuf = "";
    let hasRadical = false;
    let i = 0;

    const flushText = () => {
        if (textBuf) {
            tokens.push({ kind: "text", text: textBuf });
            textBuf = "";
        }
    };

    while (i < src.length) {
        // 1. \sqrt[n]{...} 归一化产生的显式次方根索引标记
        if (src[i] === "\uE000") {
            const sepIdx = src.indexOf("\uE001", i + 1);
            if (sepIdx !== -1 && src[sepIdx + 1] === "√" && src[sepIdx + 2] === "(") {
                const closeIdx = findMatchingDelimiter(src, sepIdx + 2, "(", ")");
                if (closeIdx !== -1) {
                    const body = src.slice(sepIdx + 3, closeIdx).trim();
                    if (body) {
                        flushText();
                        tokens.push({
                            kind: "radical",
                            index: src.slice(i + 1, sepIdx),
                            body,
                        });
                        hasRadical = true;
                        i = closeIdx + 1;
                        continue;
                    }
                }
            }
        }

        // 2. Unicode 上标开头的 n 次根式，如 ³√8、ⁿ√(x+1)
        if (SUPERSCRIPT_SET.has(src[i])) {
            let j = i;
            while (j < src.length && SUPERSCRIPT_SET.has(src[j])) j++;
            if (src[j] === "√") {
                const parsed = tryReadRadicand(src, j + 1);
                if (parsed) {
                    flushText();
                    tokens.push({
                        kind: "radical",
                        index: decodeIndexGlyphs(src.slice(i, j)),
                        body: parsed.body,
                    });
                    hasRadical = true;
                    i = parsed.nextIndex;
                    continue;
                }
            }
        }

        // 3. 普通平方根 √...
        if (src[i] === "√") {
            const parsed = tryReadRadicand(src, i + 1);
            if (parsed) {
                flushText();
                tokens.push({
                    kind: "radical",
                    index: "",
                    body: parsed.body,
                });
                hasRadical = true;
                i = parsed.nextIndex;
                continue;
            }
        }

        textBuf += src[i];
        i++;
    }

    if (!hasRadical) return null;
    flushText();
    return tokens;
}

function tryReadRadicand(src: string, start: number): { body: string; nextIndex: number } | null {
    if (start >= src.length) return null;
    const ch = src[start];
    if (ch === "(" || ch === "{") {
        const closeCh = ch === "(" ? ")" : "}";
        const closeIdx = findMatchingDelimiter(src, start, ch, closeCh);
        if (closeIdx === -1) return null;
        const inner = src.slice(start + 1, closeIdx).trim();
        if (!inner) return null;
        return { body: inner, nextIndex: closeIdx + 1 };
    }

    const rest = src.slice(start);
    const match = rest.match(/^[A-Za-z0-9₀-₉⁰-⁹ⁿⁱ′']+(?:\.[0-9]+)?/);
    if (!match) return null;
    return { body: match[0], nextIndex: start + match[0].length };
}

/**
 * 若文本包含需要绘制根号横线的根式，则返回可直接渲染的 SVG 图元；否则返回 null（走普通 <text>）。
 */
export function buildSvgMathLabelPrimitives(lbl: {
    text: string;
    x: number;
    y: number;
    fontSize?: number;
    anchor?: "start" | "middle" | "end";
}): SvgMathLabelPrimitives | null {
    const rawText = lbl.text.trim();
    if (!rawText) return null;

    const tokens = tokenizeRadicalLabel(rawText);
    if (!tokens) return null;

    const fontSize = lbl.fontSize && lbl.fontSize > 0 ? lbl.fontSize : 14;
    const anchor = lbl.anchor || "middle";
    const radLead = fontSize * 0.54;
    const innerPadLeft = fontSize * 0.14;
    const innerPadRight = fontSize * 0.16;
    const strokeWidth = Math.max(1.1, round1(fontSize * 0.085));

    interface MeasuredToken {
        token: LabelToken;
        width: number;
        indexLead: number;
        bodyWidth: number;
    }

    const measured: MeasuredToken[] = tokens.map((token) => {
        if (token.kind === "text") {
            return {
                token,
                width: estimateSvgTextWidth(token.text, fontSize),
                indexLead: 0,
                bodyWidth: 0,
            };
        }
        const indexFontSize = fontSize * 0.56;
        const indexWidth = token.index ? estimateSvgTextWidth(token.index, indexFontSize) : 0;
        const indexLead = token.index ? Math.max(0, indexWidth - fontSize * 0.1) : 0;
        const bodyWidth = Math.max(fontSize * 0.52, estimateSvgTextWidth(token.body, fontSize));
        return {
            token,
            width: indexLead + radLead + innerPadLeft + bodyWidth + innerPadRight,
            indexLead,
            bodyWidth,
        };
    });

    const totalWidth = measured.reduce((sum, item) => sum + item.width, 0);
    const startX =
        anchor === "start"
            ? lbl.x
            : anchor === "end"
            ? lbl.x - totalWidth
            : lbl.x - totalWidth / 2;

    const texts: SvgMathTextPrimitive[] = [];
    const paths: SvgMathPathPrimitive[] = [];
    let cursorX = startX;
    let minTop = lbl.y - fontSize * 0.92;
    let maxBottom = lbl.y + fontSize * 0.22;

    for (const item of measured) {
        if (item.token.kind === "text") {
            texts.push({
                text: item.token.text,
                x: round1(cursorX),
                y: round1(lbl.y),
                fontSize: round1(fontSize),
            });
            cursorX += item.width;
            continue;
        }

        const { index, body } = item.token;
        const hasSup = SUPERSCRIPT_RE.test(body);
        const yTop = lbl.y - fontSize * (hasSup ? 0.98 : 0.9);
        const yBot = lbl.y + fontSize * 0.08;
        const yTickStart = lbl.y - fontSize * 0.36;
        const yTickPeak = lbl.y - fontSize * 0.4;

        minTop = Math.min(minTop, yTop - strokeWidth);
        maxBottom = Math.max(maxBottom, yBot + strokeWidth);

        const xTick = cursorX + item.indexLead;
        const xBarStart = xTick + radLead;
        const xBarEnd = xBarStart + innerPadLeft + item.bodyWidth + innerPadRight;

        if (index) {
            const indexFontSize = round1(fontSize * 0.56);
            texts.push({
                text: index,
                x: round1(cursorX),
                y: round1(lbl.y - fontSize * 0.48),
                fontSize: indexFontSize,
            });
        }

        const d = [
            `M ${round1(xTick)} ${round1(yTickStart)}`,
            `L ${round1(xTick + fontSize * 0.14)} ${round1(yTickPeak)}`,
            `L ${round1(xTick + fontSize * 0.28)} ${round1(yBot)}`,
            `L ${round1(xBarStart)} ${round1(yTop)}`,
            `L ${round1(xBarEnd)} ${round1(yTop)}`,
        ].join(" ");

        paths.push({ d, strokeWidth });
        texts.push({
            text: body,
            x: round1(xBarStart + innerPadLeft),
            y: round1(lbl.y),
            fontSize: round1(fontSize),
        });

        cursorX += item.width;
    }

    return {
        texts,
        paths,
        bounds: {
            x: round1(startX),
            y: round1(minTop),
            width: round1(totalWidth),
            height: round1(maxBottom - minTop),
        },
    };
}
