"use client";

import { ZoomIn, ZoomOut } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { figureSvgToDataUri, getSvgDisplayInfo, scaleFigureSvg } from "@/lib/figure-svg";
import { cn } from "@/lib/utils";

interface QuestionFigureProps {
    svg: string | null | undefined;
    className?: string;
    onEnlarge?: (src: string) => void;
    /** 若提供，则在配图下方展示整体缩放控件（用于题干与配图比例调节） */
    onScaleSvg?: (nextSvg: string) => void | Promise<void>;
}

/**
 * 为 <img> 加载 SVG data URI 补齐命名空间、显式宽高（优先读取显式 width/height，其次 viewBox）并转义孤立的 &，
 * 避免部分浏览器因缺少固有尺寸或 XML 实体错误把矢量配图渲染为空白。
 */
export function prepareSvgForImg(rawSvg: string): {
    svg: string;
    width?: number;
    height?: number;
} {
    let svg = rawSvg.replace(
        /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g,
        "&amp;"
    );

    const openTagMatch = svg.match(/<svg\b([^>]*)>/i);
    if (!openTagMatch) return { svg };

    let attrs = openTagMatch[1];
    if (!/\bxmlns\s*=/i.test(attrs)) {
        attrs = ` xmlns="http://www.w3.org/2000/svg"${attrs}`;
    }

    const parsePositiveAttr = (name: string): number | undefined => {
        const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']\\s*(\\d*\\.?\\d+)\\s*(?:px)?["']`, "i"));
        if (!m) return undefined;
        const n = Number(m[1]);
        return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : undefined;
    };

    const attrW = parsePositiveAttr("width");
    const attrH = parsePositiveAttr("height");
    let width: number | undefined = attrW;
    let height: number | undefined = attrH;

    const vbMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch) {
        const nums = vbMatch[1]
            .trim()
            .split(/[\s,]+/)
            .map(Number);
        if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
            const vbW = Math.round(nums[2] * 10) / 10;
            const vbH = Math.round(nums[3] * 10) / 10;
            if (width === undefined) {
                width = vbW;
                attrs += ` width="${width}"`;
            }
            if (height === undefined) {
                height = vbH;
                attrs += ` height="${height}"`;
            }
        }
    }

    svg = svg.replace(/<svg\b[^>]*>/i, `<svg${attrs}>`);
    return { svg, width, height };
}

/**
 * 题目的 SVG 配图。用 <img> 加载 data URI，SVG 中即使有脚本也不会执行；
 * 固定白色背景，深色模式和打印时黑色线条都清晰可见。
 */
export function QuestionFigure({ svg, className, onEnlarge, onScaleSvg }: QuestionFigureProps) {
    const { t } = useLanguage();
    if (!svg) return null;

    const prepared = prepareSvgForImg(svg);
    const dataUri = figureSvgToDataUri(prepared.svg);
    const displayInfo = onScaleSvg ? getSvgDisplayInfo(svg) : null;
    const currentScale = displayInfo?.scale ?? 1;

    const applyScale = (targetScale: number) => {
        if (!onScaleSvg) return;
        const nextSvg = scaleFigureSvg(svg, targetScale);
        if (nextSvg && nextSvg !== svg) {
            onScaleSvg(nextSvg);
        }
    };

    return (
        <figure className={cn("question-figure my-3", className)}>
            <img
                src={dataUri}
                alt={t.figure.alt}
                width={prepared.width}
                height={prepared.height}
                onClick={onEnlarge ? () => onEnlarge(dataUri) : undefined}
                className={cn(
                    "mx-auto block h-auto max-w-full rounded border bg-white p-2",
                    onEnlarge && "cursor-pointer hover:opacity-90 transition-opacity"
                )}
                style={{ maxHeight: Math.min(640, Math.max(360, prepared.height ?? 360)) }}
            />
            {onScaleSvg && displayInfo && (
                <div className="print:hidden mt-1.5 flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                    <span className="mr-0.5">配图缩放</span>
                    <button
                        type="button"
                        onClick={() => applyScale(Math.max(0.5, Math.round((currentScale - 0.15) * 100) / 100))}
                        disabled={currentScale <= 0.5}
                        className="inline-flex h-5 w-5 items-center justify-center rounded border bg-background hover:bg-muted disabled:opacity-40"
                        aria-label="缩小配图"
                        title="缩小配图比例"
                    >
                        <ZoomOut className="h-3 w-3" />
                    </button>
                    <button
                        type="button"
                        onClick={() => applyScale(1)}
                        disabled={Math.abs(currentScale - 1) < 0.01}
                        className="h-5 min-w-[44px] rounded border bg-background px-1.5 font-mono text-[10px] hover:bg-muted disabled:opacity-70"
                        aria-label="重置配图比例"
                        title="点击恢复 100% 原始比例"
                    >
                        {Math.round(currentScale * 100)}%
                    </button>
                    <button
                        type="button"
                        onClick={() => applyScale(Math.min(2.5, Math.round((currentScale + 0.15) * 100) / 100))}
                        disabled={currentScale >= 2.5}
                        className="inline-flex h-5 w-5 items-center justify-center rounded border bg-background hover:bg-muted disabled:opacity-40"
                        aria-label="放大配图"
                        title="放大配图比例（相对题干更大）"
                    >
                        <ZoomIn className="h-3 w-3" />
                    </button>
                </div>
            )}
        </figure>
    );
}
