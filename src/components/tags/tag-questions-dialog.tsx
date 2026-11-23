"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { BookOpen, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { TagQuestionCard } from "@/components/tags/tag-question-card";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";
import { getErrorMessage } from "@/lib/error-message";
import type { ErrorItem, PaginatedResponse } from "@/types/api";

const PAGE_SIZE = 6;

interface TagQuestionsDialogProps {
    tagName: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSelectTag?: (tagName: string) => void;
}

export function TagQuestionsDialog({
    tagName,
    open,
    onOpenChange,
    onSelectTag,
}: TagQuestionsDialogProps) {
    const { t } = useLanguage();
    const [items, setItems] = useState<ErrorItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [selectedQuestionType, setSelectedQuestionType] = useState<string>("all");
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    const fetchQuestions = useCallback(async (tag: string, targetPage: number, qType: string = "all") => {
        setLoading(true);
        try {
            const params = new URLSearchParams({
                tag,
                page: targetPage.toString(),
                pageSize: PAGE_SIZE.toString(),
            });
            if (qType !== "all") {
                params.set("questionType", qType);
            }
            const response = await apiClient.get<PaginatedResponse<ErrorItem>>(
                `/api/error-items/list?${params.toString()}`
            );
            setItems(response.items);
            setTotal(response.total);
            setTotalPages(response.totalPages);
        } catch (error) {
            frontendLogger.error("[TagQuestionsDialog]", "Failed to fetch questions for tag", {
                tag,
                error: getErrorMessage(error),
            });
            setItems([]);
            setTotal(0);
            setTotalPages(0);
        } finally {
            setLoading(false);
        }
    }, []);

    // 标签改变、筛选题型或打开时重置并加载
    useEffect(() => {
        if (open && tagName) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- 打开弹窗或更换标签时重置页码并加载
            setPage(1);
            fetchQuestions(tagName, 1, selectedQuestionType);
        } else if (!open) {
            setItems([]);
            setTotal(0);
            setTotalPages(0);
            setSelectedQuestionType("all");
        }
    }, [open, tagName, selectedQuestionType, fetchQuestions]);

    const handlePageChange = (newPage: number) => {
        setPage(newPage);
        if (tagName) {
            fetchQuestions(tagName, newPage, selectedQuestionType);
        }
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTo({ top: 0, behavior: "smooth" });
        }
    };

    const handleTagClick = (nextTag: string) => {
        if (onSelectTag) {
            onSelectTag(nextTag);
        }
    };

    const dialogTitle = (t.tags?.questionsDialog?.title || "Questions with tag: \"{tag}\"").replace(
        "{tag}",
        tagName || ""
    );

    const dialogSubtitle = (t.tags?.questionsDialog?.subtitle || "Total {count} question(s) found").replace(
        "{count}",
        total.toString()
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-3xl max-h-[85vh] flex flex-col p-4 sm:p-6 overflow-hidden">
                <DialogHeader className="border-b pb-3 text-left">
                    <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                        <BookOpen className="h-5 w-5 text-primary shrink-0" />
                        <span className="truncate">{dialogTitle}</span>
                        {!loading && (
                            <Badge variant="secondary" className="text-xs font-normal shrink-0">
                                {total} 题
                            </Badge>
                        )}
                    </DialogTitle>
                    <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
                        {loading ? (t.tags?.questionsDialog?.loading || "Loading questions...") : dialogSubtitle}
                    </DialogDescription>
                    <div className="flex flex-wrap items-center gap-1.5 pt-2">
                        {[
                            { value: "all", label: t.filter?.all || "全部" },
                            { value: "choice", label: t.editor?.questionTypeChoice || "选择题" },
                            { value: "fill_in", label: t.editor?.questionTypeFillIn || "填空题" },
                            { value: "solution", label: t.editor?.questionTypeSolution || "解答题" },
                        ].map((tab) => (
                            <Button
                                key={tab.value}
                                variant={selectedQuestionType === tab.value ? "secondary" : "ghost"}
                                size="sm"
                                className="h-7 text-xs px-2.5 rounded-full"
                                onClick={() => setSelectedQuestionType(tab.value)}
                            >
                                {tab.label}
                            </Button>
                        ))}
                    </div>
                </DialogHeader>

                {/* 滚动内容区域 */}
                <div
                    ref={scrollContainerRef}
                    className="flex-1 overflow-y-auto py-2 space-y-3 min-h-[220px] max-h-[calc(85vh-180px)] pr-1"
                >
                    {loading && (
                        <div className="space-y-3 py-2">
                            <div className="flex items-center justify-center py-8 text-muted-foreground gap-2">
                                <Loader2 className="h-5 w-5 animate-spin" />
                                <span className="text-sm">
                                    {t.tags?.questionsDialog?.loading || "Loading questions..."}
                                </span>
                            </div>
                            {Array.from({ length: 3 }).map((_, i) => (
                                <div key={i} className="h-28 rounded-xl bg-muted/60 animate-pulse" />
                            ))}
                        </div>
                    )}

                    {!loading && items.length === 0 && (
                        <div className="py-8">
                            <EmptyState
                                icon={Inbox}
                                title={t.tags?.questionsDialog?.emptyTitle || "No questions found"}
                                description={(
                                    t.tags?.questionsDialog?.emptyDescription ||
                                    "No questions have been tagged with \"{tag}\" yet."
                                ).replace("{tag}", tagName || "")}
                            />
                        </div>
                    )}

                    {!loading && items.length > 0 && (
                        <div className="space-y-2.5">
                            {items.map((item) => (
                                <TagQuestionCard
                                    key={item.id}
                                    item={item}
                                    currentTag={tagName}
                                    onTagClick={handleTagClick}
                                />
                            ))}
                        </div>
                    )}
                </div>

                {/* 底部：分页与关闭按钮 */}
                <DialogFooter className="border-t pt-3 flex flex-row items-center justify-between gap-2">
                    <div className="flex-1">
                        {!loading && totalPages > 1 && (
                            <Pagination
                                page={page}
                                totalPages={totalPages}
                                total={total}
                                pageSize={PAGE_SIZE}
                                onPageChange={handlePageChange}
                            />
                        )}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        {t.common?.close || "Close"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
