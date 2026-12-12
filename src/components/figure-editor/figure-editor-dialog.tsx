"use client";

import { useState } from "react";
import { Check, Shapes } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    createEmptyFigureSpec,
    normalizeFigureSpecBounds,
    parseSvgToFigureSpec,
    serializeFigureSpecToSvg,
    type FigureSpec,
} from "@/lib/figure-spec";
import { FigureSpecEditor } from "./figure-spec-editor";

interface FigureEditorDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialSpec?: FigureSpec | null;
    initialSvg?: string | null;
    onSave: (result: { figureSpec: FigureSpec | null; figureSvg: string | null }) => void | Promise<void>;
}

/**
 * 弹窗式 2D 图结构编辑器：用于校对页与题目详情页，
 * 修改完成后前端直接序列化为干净的标准 SVG 保存。
 */
export function FigureEditorDialog({
    open,
    onOpenChange,
    initialSpec,
    initialSvg,
    onSave,
}: FigureEditorDialogProps) {
    const [isNewDrawing] = useState<boolean>(() => !initialSpec && !initialSvg);
    const [hasManualScale, setHasManualScale] = useState(false);
    const [draftSpec, setDraftSpec] = useState<FigureSpec>(() => {
        if (initialSpec) return initialSpec;
        if (initialSvg) {
            const parsed = parseSvgToFigureSpec(initialSvg);
            if (parsed) return parsed;
        }
        return createEmptyFigureSpec();
    });
    const [saving, setSaving] = useState(false);

    const handleSave = async () => {
        setSaving(true);
        try {
            const normalizedSpec = normalizeFigureSpecBounds(draftSpec, {
                tight: isNewDrawing && !hasManualScale,
                rescale: !hasManualScale,
            });
            const serialized = serializeFigureSpecToSvg(normalizedSpec);
            const hasAnyElement =
                Boolean(normalizedSpec.axes) ||
                normalizedSpec.points.length > 0 ||
                normalizedSpec.segments.length > 0 ||
                normalizedSpec.circles.length > 0 ||
                normalizedSpec.arcs.length > 0 ||
                (normalizedSpec.curves?.length ?? 0) > 0 ||
                normalizedSpec.labels.length > 0;
            await onSave({
                figureSpec: hasAnyElement ? normalizedSpec : null,
                figureSvg: serialized,
            });
            onOpenChange(false);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[96vw] max-w-7xl h-[92vh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl">
                <DialogHeader className="px-6 py-3.5 border-b bg-muted/20 flex-shrink-0">
                    <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                        <Shapes className="h-5 w-5 text-emerald-600" />
                        编辑平面图结构
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        可见白色区域均可自由绘制点、线、圆/弧、曲线、坐标系与文本标注；保存时自动适配图形边界生成标准 SVG。
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-4">
                    <FigureSpecEditor
                        value={draftSpec}
                        onChange={setDraftSpec}
                        onScaleApplied={() => setHasManualScale(true)}
                        fillHeight
                    />
                </div>

                <DialogFooter className="px-6 py-3 border-t bg-muted/20 flex-shrink-0">
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={saving}>
                        取消
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={handleSave}
                        disabled={saving}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                    >
                        <Check className="h-4 w-4" />
                        {saving ? "保存中..." : "保存并生成 SVG"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
