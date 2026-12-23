/**
 * 题目配图（AI 生成的 SVG）的净化与显示。前后端共用，不要引入服务端模块。
 *
 * 显示时始终通过 <img src="data:image/svg+xml,..."> 渲染，浏览器不会执行其中的脚本；
 * 保存前仍做净化，防止导出的 HTML 或其他用途中出现脚本和外部资源。
 */

/** 单个配图的最大长度（字符，放宽至 500KB 以兼容 GeoGebra 导出的复杂矢量曲线与文字路径） */
export const MAX_FIGURE_SVG_LENGTH = 500_000;

/** 单个 GeoGebra 工程（.ggb Base64）的最大长度（字符，约 10MB） */
export const MAX_FIGURE_GGB_LENGTH = 10 * 1024 * 1024;

/** 简单校验 GeoGebra .ggb Base64 数据格式与长度上限 */
export function sanitizeFigureGgb(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > MAX_FIGURE_GGB_LENGTH) return null;
    if (!/^[A-Za-z0-9+/=]+$/.test(trimmed)) return null;
    return trimmed;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// 可执行或可嵌入外部内容的元素，连同内容一起删除
const DANGEROUS_ELEMENTS = /<(script|foreignObject|iframe|object|embed|audio|video|image)\b[\s\S]*?(<\/\1\s*>|\/>)/gi;
const DANGEROUS_OPEN_TAGS = /<\/?(script|foreignObject|iframe|object|embed|audio|video|image)\b[^>]*>/gi;

const MAX_SANITIZE_PASSES = 10;

/**
 * 从 AI 回复中取出 <svg>…</svg> 并净化；没有有效 SVG、超长或净化后为空时返回 null
 */
export function sanitizeFigureSvg(raw: unknown, maxLength: number = MAX_FIGURE_SVG_LENGTH): string | null {
    if (typeof raw !== 'string') return null;
    const start = raw.search(/<svg[\s>]/i);
    const end = raw.toLowerCase().lastIndexOf('</svg>');
    if (start === -1 || end === -1 || end < start) return null;

    let svg = raw.slice(start, end + '</svg>'.length);
    if (svg.length > maxLength) return null;

    // 删除一处可能拼出新的危险片段（如 <scr<script>ipt>），反复净化直到结果不再变化
    let previous: string;
    let pass = 0;
    do {
        if (pass++ > MAX_SANITIZE_PASSES) return null;
        previous = svg;
        svg = svg.replace(/<!--[\s\S]*?-->/g, '');
        svg = svg.replace(/<!DOCTYPE[^>]*>/gi, '');
        svg = svg.replace(/<\?[\s\S]*?\?>/g, '');
        svg = svg.replace(DANGEROUS_ELEMENTS, '');
        svg = svg.replace(DANGEROUS_OPEN_TAGS, '');
        // 事件属性（onload 等）
        svg = svg.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
        // 只允许指向本文档内部的链接（#id），去掉外部和 javascript: 链接
        svg = svg.replace(/\s+(?:xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*'|(?!["'#])[^\s>"']+)/gi, '');
        // 样式中的外部资源与脚本
        svg = svg.replace(/@import[^;]*;?/gi, '');
        svg = svg.replace(/url\(\s*(['"]?)(?!#)[^)]*\)/gi, 'none');
        svg = svg.replace(/(?:javascript|vbscript|data)\s*:/gi, '');
    } while (svg !== previous);

    if (!/<svg[^>]*\sxmlns\s*=/i.test(svg)) {
        svg = svg.replace(/<svg/i, `<svg xmlns="${SVG_NS}"`);
    }
    // 至少要有一个可见的图形元素
    if (!/<(line|polyline|polygon|rect|circle|ellipse|path|text)\b/i.test(svg)) return null;
    return svg;
}

/** 用于 <img src> 的 data URI */
export function figureSvgToDataUri(svg: string): string {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface SvgDisplayInfo {
    baseWidth: number;
    baseHeight: number;
    width: number;
    height: number;
    scale: number;
}

function parsePositiveAttr(attrs: string, name: string): number | undefined {
    const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']\\s*(\\d*\\.?\\d+)\\s*(?:px)?["']`, 'i'));
    if (!m) return undefined;
    const n = Number(m[1]);
    return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * 解析 SVG 的基准尺寸（来自 viewBox）与当前显示尺寸（来自 width/height 属性）。
 */
export function getSvgDisplayInfo(rawSvg: string | null | undefined): SvgDisplayInfo | null {
    if (!rawSvg || typeof rawSvg !== 'string') return null;
    const openMatch = rawSvg.match(/<svg\b([^>]*)>/i);
    if (!openMatch) return null;
    const attrs = openMatch[1];

    const attrW = parsePositiveAttr(attrs, 'width');
    const attrH = parsePositiveAttr(attrs, 'height');
    const vbMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
    let baseWidth: number | undefined;
    let baseHeight: number | undefined;
    if (vbMatch) {
        const nums = vbMatch[1].trim().split(/[\s,]+/).map(Number);
        if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
            baseWidth = Math.round(nums[2] * 10) / 10;
            baseHeight = Math.round(nums[3] * 10) / 10;
        }
    }
    if (baseWidth === undefined || baseHeight === undefined) {
        if (attrW && attrH) {
            baseWidth = attrW;
            baseHeight = attrH;
        } else {
            return null;
        }
    }

    const width = attrW ?? baseWidth;
    const height = attrH ?? baseHeight;
    const scale = Math.round((width / baseWidth) * 100) / 100;
    return { baseWidth, baseHeight, width, height, scale };
}

/**
 * 整体缩放任意 SVG 的显示尺寸（保留 viewBox 确保矢量清晰度），返回净化后的 SVG 字符串。
 */
export function scaleFigureSvg(rawSvg: string | null | undefined, targetScale: number): string | null {
    if (!rawSvg || typeof rawSvg !== 'string' || !Number.isFinite(targetScale) || targetScale <= 0) {
        return null;
    }
    const info = getSvgDisplayInfo(rawSvg);
    if (!info) return null;

    const clampedScale = Math.max(0.4, Math.min(3, Math.round(targetScale * 100) / 100));
    const nextW = Math.max(40, Math.round(info.baseWidth * clampedScale));
    const nextH = Math.max(40, Math.round(info.baseHeight * clampedScale));

    const updated = rawSvg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
        let nextAttrs = attrs
            .replace(/\swidth\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
            .replace(/\sheight\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
        if (!/\bviewBox\s*=/i.test(nextAttrs)) {
            nextAttrs += ` viewBox="0 0 ${info.baseWidth} ${info.baseHeight}"`;
        }
        if (Math.abs(clampedScale - 1) >= 0.01) {
            nextAttrs += ` width="${nextW}" height="${nextH}"`;
        }
        return `<svg${nextAttrs}>`;
    });

    return sanitizeFigureSvg(updated);
}
