"use client";

import { useState } from "react";
import Link from "next/link";
import { DifficultyStars } from "@/components/difficulty-stars";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { formatDateTime } from "@/lib/date-time";
import { getItemTags } from "@/lib/item-tags";
import { cleanMarkdown } from "@/lib/markdown-utils";
import type { ErrorItem } from "@/types/api";

/** 卡片默认显示的知识点个数，其余折叠 */
const VISIBLE_TAGS = 3;
/** 题干摘要的最大字数 */
const SUMMARY_LENGTH = 80;

interface ErrorItemCardProps {
    item: ErrorItem;
    selectMode: boolean;
    selected: boolean;
    onToggleSelect: () => void;
    selectedTag: string | null;
    onTagClick: (tag: string) => void;
    onItemClick?: (item: ErrorItem) => void;
}

/** 题干第一段去掉 Markdown/LaTeX 格式后的摘要 */
function summarize(questionText: string | null | undefined): string {
    const text = cleanMarkdown((questionText || "").split('\n\n')[0]);
    return text.length > SUMMARY_LENGTH ? text.substring(0, SUMMARY_LENGTH) + "..." : text;
}

/** 题目列表卡片：编号、摘要、星级和知识点 */
export function ErrorItemCard({ item, selectMode, selected, onToggleSelect, selectedTag, onTagClick, onItemClick }: ErrorItemCardProps) {
    const { t } = useLanguage();
    const { timeZone } = useTimeZone();
    const [tagsExpanded, setTagsExpanded] = useState(false);
    const tags = getItemTags(item);
    const hiddenCount = tags.length - VISIBLE_TAGS;

    return (
        <div id={`error-item-${item.id}`} className="relative animate-in fade-in duration-300">
            {/* 选择模式下的复选框 */}
            {selectMode && (
                <div
                    className="absolute top-2 left-2 z-10"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleSelect(); }}
                >
                    <Checkbox
                        checked={selected}
                        aria-label={t.questionSimilarity.selectQuestion.replace("{id}", item.shortId || item.id)}
                        className="h-5 w-5 border-2 bg-background shadow-sm"
                    />
                </div>
            )}
            <Link
                href={selectMode ? "#" : `/error-items/${item.id}`}
                onClick={(e) => {
                    if (selectMode) {
                        e.preventDefault();
                    } else {
                        onItemClick?.(item);
                    }
                }}
            >
                <Card className={`h-full cursor-pointer gap-2 rounded-2xl border pt-4 transition-all hover:-translate-y-0.5 hover:shadow-md ${selectMode && selected ? "ring-2 ring-primary" : "hover:border-primary/40"}`}>
                    <CardHeader className="pb-0">
                        <div className={`flex justify-between items-center ${selectMode ? "pl-7" : ""}`}>
                            <div className="flex items-center gap-2">
                                {item.shortId ? (
                                    <Badge variant="outline" className="font-mono text-xs">
                                        ID: {item.shortId}
                                    </Badge>
                                ) : (
                                    <Badge variant="outline" className="text-xs">
                                        题目
                                    </Badge>
                                )}
                                {item.questionType && (
                                    <Badge variant="secondary" className="text-xs font-normal">
                                        {item.questionType === "choice"
                                            ? (t.editor?.questionTypeChoice || "选择题")
                                            : item.questionType === "fill_in"
                                            ? (t.editor?.questionTypeFillIn || "填空题")
                                            : (t.editor?.questionTypeSolution || "解答题")}
                                    </Badge>
                                )}
                                <DifficultyStars value={item.difficultyStars} showUnrated={false} />
                            </div>
                            <span className="text-xs text-muted-foreground">
                                {formatDateTime(item.createdAt, "MM/dd", timeZone)}
                            </span>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="text-sm line-clamp-3 mt-1">{summarize(item.questionText)}</div>
                        <div className="flex flex-wrap gap-2 mt-4">
                            {(tagsExpanded ? tags : tags.slice(0, VISIBLE_TAGS)).map((tag) => (
                                <Badge
                                    key={tag}
                                    variant={selectedTag === tag ? "default" : "outline"}
                                    className="text-xs cursor-pointer hover:bg-primary/10 transition-colors"
                                    onClick={(e) => { e.preventDefault(); onTagClick(tag); }}
                                >
                                    {tag}
                                </Badge>
                            ))}
                            {hiddenCount > 0 && (
                                <Badge
                                    variant="secondary"
                                    className="text-xs cursor-pointer hover:bg-secondary/80 transition-colors"
                                    title={tagsExpanded
                                        ? (t.notebooks?.collapseTagsTooltip || "Click to collapse")
                                        : (t.notebooks?.expandTagsTooltip || "Click to expand {count} tags").replace("{count}", hiddenCount.toString())}
                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setTagsExpanded(!tagsExpanded); }}
                                >
                                    {tagsExpanded
                                        ? (t.notebooks?.collapseTags || "Collapse")
                                        : (t.notebooks?.expandTags || "+{count} more").replace("{count}", hiddenCount.toString())}
                                </Badge>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </Link>
        </div>
    );
}
