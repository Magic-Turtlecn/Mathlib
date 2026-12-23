"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { DifficultyStars } from "@/components/difficulty-stars";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { formatDateTime } from "@/lib/date-time";
import { getItemTags } from "@/lib/item-tags";
import type { ErrorItem } from "@/types/api";

interface TagQuestionCardProps {
    item: ErrorItem;
    currentTag?: string | null;
    onTagClick?: (tag: string) => void;
}

export function TagQuestionCard({ item, currentTag, onTagClick }: TagQuestionCardProps) {
    const { t } = useLanguage();
    const { timeZone } = useTimeZone();
    const tags = getItemTags(item);

    return (
        <Card className="hover:border-primary/40 transition-colors shadow-none border bg-card">
            <CardContent className="p-3 sm:p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[11px] font-normal px-2 py-0">
                            {item.subject?.name || t.tags?.questionsDialog?.unknownSubject || "数学"}
                        </Badge>
                        {item.shortId && (
                            <Badge variant="outline" className="font-mono text-[11px] px-1.5 py-0">
                                #{item.shortId}
                            </Badge>
                        )}
                        {item.paperLevel && item.paperLevel !== "all" && (
                            <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                                {item.paperLevel} 卷
                            </Badge>
                        )}
                        {item.questionType && (
                            <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                                {item.questionType === "choice"
                                    ? (t.editor?.questionTypeChoice || "选择题")
                                    : item.questionType === "fill_in"
                                        ? (t.editor?.questionTypeFillIn || "填空题")
                                        : (t.editor?.questionTypeSolution || "解答题")}
                            </Badge>
                        )}
                        <DifficultyStars value={item.difficultyStars} showUnrated={false} />
                    </div>
                    <span className="text-[11px]">{formatDateTime(item.createdAt, "yyyy/MM/dd", timeZone)}</span>
                </div>

                <div className="text-sm line-clamp-3 leading-relaxed">
                    <MarkdownRenderer content={item.questionText || `[${t.tags?.questionsDialog?.questionSummary || "题目"}]`} />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {tags.map((tag) => {
                            const isCurrent = tag === currentTag;
                            return (
                                <Badge
                                    key={tag}
                                    variant={isCurrent ? "default" : "outline"}
                                    className={`text-[11px] px-2 py-0.5 ${!isCurrent ? "cursor-pointer hover:bg-accent transition-colors" : ""}`}
                                    onClick={() => !isCurrent && onTagClick?.(tag)}
                                    title={!isCurrent ? (t.tags?.viewQuestions || "查看题目") : undefined}
                                >
                                    {tag}
                                </Badge>
                            );
                        })}
                    </div>

                    <Link
                        href={`/error-items/${item.id}`}
                        className="inline-flex items-center text-xs font-medium text-primary hover:underline shrink-0 ml-auto"
                    >
                        <span>{t.tags?.questionsDialog?.viewDetail || "查看详情"}</span>
                        <ExternalLink className="h-3 w-3 ml-1" />
                    </Link>
                </div>
            </CardContent>
        </Card>
    );
}
