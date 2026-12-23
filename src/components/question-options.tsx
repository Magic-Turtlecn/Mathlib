"use client";

import { useMemo } from "react";
import { figureSvgToDataUri } from "@/lib/figure-svg";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { cn } from "@/lib/utils";
import type { QuestionOption } from "@/lib/question-schema";

export interface QuestionOptionsProps {
    options?: QuestionOption[] | string | null;
    selectedLabel?: string | null;
    onSelect?: (label: string) => void;
    className?: string;
    showRadio?: boolean;
    isPrint?: boolean;
}

/**
 * 试题选项组件（支持纯文本、纯 SVG 矢量图与图文混合选项）
 * 适用于：选择题展示、错题详情、练习做题互动、A4 试卷打印等场景
 */
export function QuestionOptions({
    options,
    selectedLabel,
    onSelect,
    className,
    showRadio = false,
    isPrint = false,
}: QuestionOptionsProps) {
    const parsedOptions = useMemo<QuestionOption[]>(() => {
        if (!options) return [];
        let list: unknown = options;
        if (typeof options === "string") {
            try {
                list = JSON.parse(options);
            } catch {
                return [];
            }
        }
        if (!Array.isArray(list)) return [];
        return list.filter((item): item is QuestionOption => Boolean(item && typeof item === "object" && item.label));
    }, [options]);

    if (parsedOptions.length === 0) return null;

    const hasAnyFigure = parsedOptions.some((opt) => Boolean(opt.figureSvg));
    const longestTextLength = Math.max(
        ...parsedOptions.map((opt) => (opt.text ? opt.text.length : 0)),
        0
    );

    // 栅格列数决策：
    // 1. 图形选项：手机端 2 列，PC / 打印 4 列
    // 2. 短文本选项 (<= 15 字)：手机端 2 列，PC / 打印 4 列
    // 3. 中长文本选项：手机端 1 列，PC 2 列
    const gridColsClass = hasAnyFigure || longestTextLength <= 15
        ? "grid-cols-2 md:grid-cols-4 print:grid-cols-4"
        : longestTextLength <= 35
        ? "grid-cols-1 md:grid-cols-2 print:grid-cols-2"
        : "grid-cols-1 print:grid-cols-1";

    return (
        <div className={cn("question-options my-3", className)}>
            <div className={cn("grid gap-2.5", gridColsClass)}>
                {parsedOptions.map((opt) => {
                    const isSelected = selectedLabel?.trim().toUpperCase() === opt.label.trim().toUpperCase();
                    const isInteractive = Boolean(onSelect);

                    return (
                        <div
                            key={opt.label}
                            role={isInteractive ? "button" : undefined}
                            tabIndex={isInteractive ? 0 : undefined}
                            onClick={() => onSelect?.(opt.label)}
                            onKeyDown={(e) => {
                                if (isInteractive && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    onSelect?.(opt.label);
                                }
                            }}
                            className={cn(
                                "group relative flex rounded-lg border p-2.5 transition-all break-inside-avoid",
                                hasAnyFigure ? "flex-col items-center justify-between min-h-[140px]" : "items-start gap-2",
                                isInteractive && "cursor-pointer hover:border-primary hover:bg-accent/40 active:scale-[0.99]",
                                isSelected
                                    ? "border-primary bg-primary/5 font-medium shadow-sm ring-1 ring-primary/30"
                                    : "border-border bg-card",
                                isPrint && "border-neutral-300 bg-white text-black shadow-none ring-0 p-1.5"
                            )}
                        >
                            {/* 选项序号与单选指示器 */}
                            <div className={cn("flex items-center gap-1.5", hasAnyFigure && "w-full justify-start")}>
                                {showRadio && (
                                    <span
                                        className={cn(
                                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px]",
                                            isSelected ? "border-primary bg-primary text-white" : "border-muted-foreground/40"
                                        )}
                                    >
                                        {isSelected ? "●" : ""}
                                    </span>
                                )}
                                <span className="font-semibold text-foreground/90 select-none">
                                    {opt.label}.
                                </span>
                            </div>

                            {/* 矢量图形展示 (如有) */}
                            {opt.figureSvg && (
                                <div className="my-1.5 flex w-full flex-1 items-center justify-center overflow-hidden">
                                    <img
                                        src={figureSvgToDataUri(opt.figureSvg)}
                                        alt={`选项 ${opt.label}`}
                                        className={cn(
                                            "max-h-28 w-auto max-w-full rounded bg-white object-contain p-1",
                                            isPrint ? "border border-neutral-200" : "border shadow-xs"
                                        )}
                                        loading="lazy"
                                    />
                                </div>
                            )}

                            {/* 文字内容 (如有) */}
                            {opt.text && (
                                <div className={cn("flex-1 text-sm leading-relaxed", hasAnyFigure ? "text-center w-full mt-1" : "text-left")}>
                                    <MarkdownRenderer content={opt.text} className="inline-block" />
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
