"use client";

import { useId, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { Code2, Eye } from "lucide-react";
import { FormulaEditor, type FormulaInsertOptions } from "@/components/formula-editor";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/LanguageContext";
import { isCursorInsideMath } from "@/lib/latex-to-svg-text";
import { cn } from "@/lib/utils";

type EditorMode = "source" | "preview";

interface MarkdownEditorProps extends Omit<ComponentProps<"textarea">, "value" | "onChange"> {
    value: string;
    onChange: (value: string) => void;
}

/**
 * 支持 Markdown 与 LaTeX 的编辑框：可在「源代码」和「预览」之间切换，
 * 并内置公式与数学符号编辑器；预览与题目页面使用同一个渲染器，所见即最终显示效果。
 */
export function MarkdownEditor({ value, onChange, className, ...textareaProps }: MarkdownEditorProps) {
    const { t } = useLanguage();
    const [mode, setMode] = useState<EditorMode>("source");
    const panelId = useId();
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const lastSelectionRef = useRef<{ start: number; end: number } | null>(null);
    const pendingSelectionRafRef = useRef<number | null>(null);

    const tabs: { mode: EditorMode; label: string; icon: typeof Code2 }[] = [
        { mode: "source", label: t.markdownEditor.source, icon: Code2 },
        { mode: "preview", label: t.markdownEditor.preview, icon: Eye },
    ];

    const cancelPendingSelectionRaf = () => {
        if (pendingSelectionRafRef.current !== null) {
            cancelAnimationFrame(pendingSelectionRafRef.current);
            pendingSelectionRafRef.current = null;
        }
    };

    const recordSelection = () => {
        cancelPendingSelectionRaf();
        const el = textareaRef.current;
        if (!el || typeof el.selectionStart !== "number") return;
        lastSelectionRef.current = {
            start: el.selectionStart,
            end: typeof el.selectionEnd === "number" ? el.selectionEnd : el.selectionStart,
        };
    };

    const handleInsertFormula = (snippet: string, options?: FormulaInsertOptions) => {
        const el = textareaRef.current;
        const isFocused = typeof document !== "undefined" && el && document.activeElement === el;
        const start = isFocused && typeof el.selectionStart === "number"
            ? el.selectionStart
            : lastSelectionRef.current
            ? lastSelectionRef.current.start
            : value.length;
        const end = isFocused && typeof el.selectionEnd === "number"
            ? el.selectionEnd
            : lastSelectionRef.current
            ? lastSelectionRef.current.end
            : value.length;

        const selected = start < end ? value.slice(start, end) : "";
        let inserted: string;

        if (selected.trim() && options?.wrapSelected) {
            const inlineMathMatch = selected.trim().match(/^\$([^$]+)\$$/);
            if (inlineMathMatch) {
                inserted = `$${options.wrapSelected(inlineMathMatch[1])}$`;
            } else {
                const insideMath = isCursorInsideMath(value, start);
                const rawWrapped = options.wrapSelected(selected);
                inserted = insideMath ? rawWrapped : `$${rawWrapped}$`;
            }
        } else {
            const alreadyWrapped = snippet.startsWith("$");
            const insideMath = isCursorInsideMath(value, start);
            inserted = alreadyWrapped || insideMath ? snippet : `$${snippet.trim()}$`;
        }

        const nextValue = value.slice(0, start) + inserted + value.slice(end);
        const nextCursor = start + inserted.length;
        lastSelectionRef.current = { start: nextCursor, end: nextCursor };
        onChange(nextValue);

        cancelPendingSelectionRaf();
        pendingSelectionRafRef.current = requestAnimationFrame(() => {
            pendingSelectionRafRef.current = null;
            if (!textareaRef.current) return;
            textareaRef.current.focus();
            textareaRef.current.setSelectionRange(nextCursor, nextCursor);
        });
    };

    return (
        <div className="space-y-1.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
                {mode === "source" ? (
                    <div className="flex-1 min-w-[200px]">
                        <FormulaEditor mode="latex" onInsert={handleInsertFormula} />
                    </div>
                ) : (
                    <div />
                )}
                <div role="tablist" aria-label={t.markdownEditor.modeLabel} className="flex justify-end shrink-0">
                    <div className="inline-flex rounded-md border bg-muted/40 p-0.5">
                        {tabs.map(({ mode: tabMode, label, icon: Icon }) => (
                            <button
                                key={tabMode}
                                type="button"
                                role="tab"
                                aria-selected={mode === tabMode}
                                aria-controls={panelId}
                                onClick={() => setMode(tabMode)}
                                className={cn(
                                    "flex items-center gap-1 rounded px-2.5 py-1 text-xs transition-colors",
                                    mode === tabMode ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground"
                                )}
                            >
                                <Icon className="h-3.5 w-3.5" />
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
            <div id={panelId} role="tabpanel">
                {mode === "source" ? (
                    <Textarea
                        ref={textareaRef}
                        value={value}
                        onChange={(e) => {
                            recordSelection();
                            onChange(e.target.value);
                        }}
                        onClick={recordSelection}
                        onMouseUp={recordSelection}
                        onKeyUp={recordSelection}
                        onSelect={recordSelection}
                        onBlur={recordSelection}
                        className={className}
                        {...textareaProps}
                    />
                ) : (
                    <div
                        className="min-h-24 cursor-text rounded-md border bg-muted/20 px-3 py-2"
                        onDoubleClick={() => setMode("source")}
                        title={t.markdownEditor.doubleClickToEdit}
                    >
                        {value.trim()
                            ? <MarkdownRenderer content={value} />
                            : <p className="text-sm italic text-muted-foreground">{t.markdownEditor.empty}</p>}
                    </div>
                )}
            </div>
        </div>
    );
}
