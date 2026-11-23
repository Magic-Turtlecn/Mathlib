"use client";

import type { ReactNode } from "react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import type { CorrectionDraft } from "./types";

interface PreviewPanelProps {
    data: CorrectionDraft;
    children?: ReactNode;
}

function PreviewCard({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
    return (
        <Card>
            <CardHeader>
                <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent className={className}>{children}</CardContent>
        </Card>
    );
}

/** 校对页右侧：题目、答案与解析的渲染预览 */
export function PreviewPanel({ data, children }: PreviewPanelProps) {
    const { t } = useLanguage();

    return (
        <div className="space-y-6">
            <PreviewCard title={t.editor.preview?.question || "Question Preview"}>
                <MarkdownRenderer content={data.questionText} />
            </PreviewCard>

            {children}

            <PreviewCard title={t.editor.preview?.answer || "Answer Preview"}>
                <MarkdownRenderer content={data.answerText} />
            </PreviewCard>

            <PreviewCard title={t.editor.preview?.analysis || "Analysis Preview"}>
                <MarkdownRenderer content={data.analysis} />
            </PreviewCard>
        </div>
    );
}
