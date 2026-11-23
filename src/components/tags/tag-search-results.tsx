"use client";

import { Copy, Trash2, BookOpen, User, Check, X } from "lucide-react";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/feedback";
import type { FlattenedTag } from "@/lib/tag-search";

interface TagSearchResultsProps {
    query: string;
    standardMatches: FlattenedTag[];
    customMatches: FlattenedTag[];
    onDeleteCustomTag?: (tagId: string, tagName: string) => void;
    onClearQuery: () => void;
    onTagClick?: (tagName: string) => void;
}

export function TagSearchResults({
    query,
    standardMatches,
    customMatches,
    onDeleteCustomTag,
    onClearQuery,
    onTagClick,
}: TagSearchResultsProps) {
    const [copiedTag, setCopiedTag] = useState<string | null>(null);
    const totalCount = standardMatches.length + customMatches.length;

    const handleCopy = async (tagName: string) => {
        try {
            await navigator.clipboard.writeText(tagName);
            setCopiedTag(tagName);
            toast.success(`已复制标签: "${tagName}"`);
            setTimeout(() => setCopiedTag(null), 1800);
        } catch {
            toast.error("复制失败");
        }
    };

    if (totalCount === 0) {
        return (
            <Card className="border-dashed">
                <CardContent className="py-12 text-center space-y-3">
                    <p className="text-muted-foreground text-sm">
                        未找到与 “<strong className="text-foreground">{query}</strong>” 匹配的知识点
                    </p>
                    <p className="text-xs text-muted-foreground">
                        尝试更换关键词，或切换至「自定义标签」选项卡手动添加新知识点。
                    </p>
                    <Button variant="outline" size="sm" onClick={onClearQuery}>
                        <X className="h-3.5 w-3.5 mr-1" />
                        清空搜索词
                    </Button>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className="border-primary/20 bg-card/60 backdrop-blur-sm shadow-sm space-y-4">
            <CardHeader className="py-3.5 px-5 border-b flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <span>搜索结果</span>
                    <Badge variant="secondary" className="text-xs font-normal">
                        共 {totalCount} 个匹配（标准 {standardMatches.length} / 自定义 {customMatches.length}）
                    </Badge>
                </CardTitle>
                <Button variant="ghost" size="sm" onClick={onClearQuery} className="h-7 text-xs text-muted-foreground hover:text-foreground">
                    <X className="h-3.5 w-3.5 mr-1" />
                    清除搜索
                </Button>
            </CardHeader>

            <CardContent className="px-5 pb-5 pt-1 space-y-6">
                {/* 1. 标准知识点匹配项 */}
                {standardMatches.length > 0 && (
                    <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                            <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
                            <span>标准教材知识点 ({standardMatches.length})</span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {standardMatches.map(tag => (
                                <div
                                    key={tag.id}
                                    onClick={() => onTagClick?.(tag.name)}
                                    className={`flex items-start justify-between gap-3 p-2.5 rounded-lg border bg-background/80 hover:bg-accent/40 transition-colors group ${
                                        onTagClick ? "cursor-pointer" : ""
                                    }`}
                                    title={onTagClick ? "点击查看相关题目" : undefined}
                                >
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="font-medium text-sm text-foreground break-all group-hover:text-primary transition-colors">
                                                {tag.name}
                                            </span>
                                            {tag.count !== undefined && tag.count > 0 && (
                                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 text-muted-foreground">
                                                    {tag.count} 题
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-xs text-muted-foreground truncate" title={tag.pathString}>
                                            {tag.pathString}
                                        </p>
                                    </div>

                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleCopy(tag.name);
                                        }}
                                        className="h-7 w-7 p-0 opacity-60 group-hover:opacity-100 transition-opacity shrink-0"
                                        title="复制标签名"
                                    >
                                        {copiedTag === tag.name ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                                    </Button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* 2. 自定义知识点匹配项 */}
                {customMatches.length > 0 && (
                    <div className="space-y-3 pt-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                            <User className="h-3.5 w-3.5 text-amber-500" />
                            <span>自定义知识点 ({customMatches.length})</span>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            {customMatches.map(tag => (
                                <Badge key={tag.id} variant="secondary" className="px-3 py-1.5 text-sm flex items-center gap-1.5">
                                    <span
                                        className={onTagClick ? "cursor-pointer hover:underline" : ""}
                                        onClick={() => onTagClick?.(tag.name)}
                                        title={onTagClick ? "点击查看相关题目" : undefined}
                                    >
                                        {tag.name}
                                    </span>
                                    {tag.count !== undefined && tag.count > 0 && (
                                        <span className="text-xs text-muted-foreground">({tag.count})</span>
                                    )}
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleCopy(tag.name);
                                        }}
                                        className="ml-1 text-muted-foreground hover:text-foreground transition-colors"
                                        title="复制标签名"
                                    >
                                        {copiedTag === tag.name ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                                    </button>
                                    {onDeleteCustomTag && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onDeleteCustomTag(tag.id, tag.name);
                                            }}
                                            className="ml-0.5 text-muted-foreground hover:text-destructive transition-colors"
                                            title="删除标签"
                                        >
                                            <Trash2 className="h-3 w-3" />
                                        </button>
                                    )}
                                </Badge>
                            ))}
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
