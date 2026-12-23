"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, Shapes, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";
import {
    GeogebraFigureEditor,
    type GeogebraFigureEditorHandle,
    type GeogebraGenerateResult,
} from "./geogebra-figure-editor";

interface FigureEditorDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialGgb?: string | null;
    initialSvg?: string | null;
    initialCommands?: string | null;
    onGenerateCommands?: () => Promise<GeogebraGenerateResult>;
    onSave: (result: { figureSvg: string | null; figureGgb: string | null }) => void | Promise<void>;
}

/**
 * 全屏工作台式 GeoGebra Classic 编辑器弹窗。
 * 使用 createPortal 直接挂载（z-50），不使用会锁焦点的 modal FocusScope，
 * 以便 GeoGebra 原生的右键菜单、下拉菜单（z-index 101/200）及旋转角度/属性弹窗（z-index 501）正常交互与输入。
 */
export function FigureEditorDialog({
    open,
    onOpenChange,
    initialGgb,
    initialSvg,
    initialCommands,
    onGenerateCommands,
    onSave,
}: FigureEditorDialogProps) {
    const { t } = useLanguage();
    const editorRef = useRef<GeogebraFigureEditorHandle>(null);
    const [ready, setReady] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open || typeof document === "undefined") return;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, [open]);

    if (!open || typeof document === "undefined") return null;

    const handleSave = async () => {
        if (!editorRef.current || saving) return;
        setSaving(true);
        try {
            const result = await editorRef.current.exportFigure();
            if (result.unsupported3d) {
                toast.error(t.geogebraEditor.unsupported3d);
                return;
            }
            await onSave({
                figureSvg: result.figureSvg,
                figureGgb: result.figureGgb,
            });
            onOpenChange(false);
        } catch {
            toast.error(t.geogebraEditor.saveFailed);
        } finally {
            setSaving(false);
        }
    };

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t.geogebraEditor.dialogTitle}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-3 pointer-events-auto"
        >
            <div className="w-full h-full max-w-[1680px] flex flex-col rounded-2xl border bg-card shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b bg-muted/20 shrink-0">
                    <div className="min-w-0">
                        <h2 className="text-sm sm:text-base font-bold flex items-center gap-2 truncate">
                            <Shapes className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 shrink-0" />
                            <span>{t.geogebraEditor.dialogTitle}</span>
                        </h2>
                        <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                            {t.geogebraEditor.dialogDesc}
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenChange(false)}
                        disabled={saving}
                        aria-label={t.common.cancel}
                        className="h-8 w-8 p-0 shrink-0"
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                <div className="flex-1 min-h-0 flex flex-col p-2 sm:p-3">
                    <GeogebraFigureEditor
                        ref={editorRef}
                        initialGgb={initialGgb}
                        initialSvg={initialSvg}
                        initialCommands={initialCommands}
                        onGenerateCommands={onGenerateCommands}
                        onReadyChange={setReady}
                        fillHeight
                    />
                </div>

                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t bg-muted/20 shrink-0">
                    <span className="text-[11px] text-muted-foreground hidden sm:inline">
                        {t.geogebraEditor.attribution}
                    </span>
                    <div className="flex items-center gap-2 ml-auto">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenChange(false)}
                            disabled={saving}
                        >
                            {t.common.cancel}
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleSave}
                            disabled={saving || !ready}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                        >
                            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            {saving ? t.geogebraEditor.saving : t.geogebraEditor.save}
                        </Button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}
