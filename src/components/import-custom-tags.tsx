"use client";

import { Tag } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { TagInput } from "@/components/tag-input";
import { useLanguage } from "@/contexts/LanguageContext";
import { inferSubjectFromName } from "@/lib/knowledge-tags";

interface ImportCustomTagsProps {
    value: string[];
    onChange: (tags: string[]) => void;
    notebookName?: string | null;
    compact?: boolean;
}

/**
 * 题目录入阶段附加自定义标签的共用输入区（支持选择已有标签或直接输入新标签）
 */
export function ImportCustomTags({ value, onChange, notebookName, compact = false }: ImportCustomTagsProps) {
    const { t } = useLanguage();
    const subject = inferSubjectFromName(notebookName || null) || "math";

    const content = (
        <div className="space-y-2">
            <Label className="text-xs font-medium flex items-center gap-1.5 text-muted-foreground">
                <Tag className="h-3.5 w-3.5" />
                <span>{t.importFlow?.customTagsLabel || "录入附加自定义标签（可选）"}</span>
            </Label>
            <TagInput
                value={value}
                onChange={onChange}
                placeholder={t.importFlow?.customTagsPlaceholder || "输入自定义标签（如：期中压轴、专题训练），回车或点击添加..."}
                enterHint={t.editor?.createTagHint}
                addButtonLabel={t.importFlow?.addCustomTag || "添加"}
                subject={subject}
            />
            <p className="text-[11px] text-muted-foreground">
                {t.importFlow?.customTagsHint || "在此添加的自定义标签会在题目录入题库时自动合并保存，并同步到标签库。"}
            </p>
        </div>
    );

    if (compact) {
        return <div className="pt-1">{content}</div>;
    }

    return (
        <Card className="rounded-2xl">
            <CardContent className="p-4 sm:p-5">{content}</CardContent>
        </Card>
    );
}
