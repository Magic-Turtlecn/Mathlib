/**
 * 从 node_modules/katex/dist 生成完全自包含的离线样式表 public/katex-offline.css。
 * 仅保留 woff2 字体并内联为 data URI，移除 woff/ttf 回退路径，避免离线打开导出 HTML 时发起外网请求。
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(ROOT, 'node_modules', 'katex', 'dist');
const SRC_CSS = path.join(KATEX_DIST, 'katex.min.css');
const OUT_CSS = path.join(ROOT, 'public', 'katex-offline.css');

const rawCss = fs.readFileSync(SRC_CSS, 'utf8');

// 只保留 woff2 字体源并替换为 base64 data URI
let inlinedCount = 0;
const offlineCss = rawCss.replace(
    /src:([^;}]+)/g,
    (_full, srcValue) => {
        const woff2Match = srcValue.match(/url\((['"]?)(fonts\/[^'")\s]+\.woff2)\1\)\s*format\((['"]?)woff2\3\)/);
        if (!woff2Match) return `src:${srcValue}`;
        const relPath = woff2Match[2];
        const fontFile = path.join(KATEX_DIST, relPath);
        const base64 = fs.readFileSync(fontFile).toString('base64');
        inlinedCount++;
        return `src:url(data:font/woff2;base64,${base64}) format("woff2")`;
    },
);

if (inlinedCount === 0) {
    throw new Error('未能从 katex.min.css 中找到任何 woff2 字体引用');
}

if (/url\(fonts\//.test(offlineCss)) {
    throw new Error('生成结果中仍残留未内联的 fonts/ 相对路径');
}

fs.mkdirSync(path.dirname(OUT_CSS), { recursive: true });
fs.writeFileSync(OUT_CSS, offlineCss, 'utf8');

const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'katex', 'package.json'), 'utf8')).version;
console.log(`Generated ${path.relative(ROOT, OUT_CSS)} (KaTeX v${version}, ${inlinedCount} woff2 fonts, ${Math.round(Buffer.byteLength(offlineCss) / 1024)} KB)`);
