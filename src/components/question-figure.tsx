"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { figureSvgToDataUri } from "@/lib/figure-svg";
import { cn } from "@/lib/utils";

interface QuestionFigureProps {
    svg: string | null | undefined;
    className?: string;
    onEnlarge?: (src: string) => void;
}

/**
 * 为 <img> 加载 SVG data URI 补齐命名空间、显式宽高（来自 viewBox）并转义孤立的 &，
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

    let width: number | undefined;
    let height: number | undefined;

    const vbMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch) {
        const nums = vbMatch[1]
            .trim()
            .split(/[\s,]+/)
            .map(Number);
        if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
            width = Math.round(nums[2] * 10) / 10;
            height = Math.round(nums[3] * 10) / 10;
            if (!/\bwidth\s*=/i.test(attrs)) {
                attrs += ` width="${width}"`;
            }
            if (!/\bheight\s*=/i.test(attrs)) {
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
export function QuestionFigure({ svg, className, onEnlarge }: QuestionFigureProps) {
    const { t } = useLanguage();
    if (!svg) return null;

    const prepared = prepareSvgForImg(svg);
    const dataUri = figureSvgToDataUri(prepared.svg);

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
                style={{ maxHeight: 360 }}
            />
        </figure>
    );
}
