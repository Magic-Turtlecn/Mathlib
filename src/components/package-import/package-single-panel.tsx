"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Sparkles, ArrowRight, Edit3, Eye, Loader2 } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { DifficultyStars } from "@/components/difficulty-stars";
import { useLanguage } from "@/contexts/LanguageContext";
import type { ParsedQuestionPackage } from "@/lib/question-package-parser";

interface PackageSinglePanelProps {
    pkg: ParsedQuestionPackage;
    isSelected: boolean;
    onToggleSelect: () => void;
    onClickPreview: () => void;
    onClear: () => void;
    onDirectImportSingle: () => void;
    onReviewPackage?: (pkg: ParsedQuestionPackage) => void;
    isSavingDirect: boolean;
}

export function PackageSinglePanel({
    pkg,
    isSelected,
    onToggleSelect,
    onClickPreview,
    onClear,
    onDirectImportSingle,
    onReviewPackage,
    isSavingDirect,
}: PackageSinglePanelProps) {
    const { t } = useLanguage();

    return (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold text-sm">
                    <Sparkles className="h-4 w-4" />
                    <span>{t.packageImport?.recognizedSingle || "成功解析单题数据包（无需调用 AI API）"}</span>
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={onClear}
                    disabled={isSavingDirect}
                    className="h-7 text-xs text-muted-foreground hover:text-foreground"
                >
                    {t.packageImport?.clear || "清空"}
                </Button>
            </div>

            {/* 数据摘要 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-background/60 p-2 border">
                    <span className="text-muted-foreground block mb-0.5">年级学期</span>
                    <span className="font-semibold text-foreground">
                        {pkg.gradeSemester || "未指定"}
                    </span>
                </div>
                <div className="rounded-lg bg-background/60 p-2 border">
                    <span className="text-muted-foreground block mb-0.5">卷别定位</span>
                    <span className="font-semibold text-foreground">
                        {pkg.paperLevel === "b"
                            ? "B卷 (拔高/压轴)"
                            : pkg.paperLevel === "other"
                            ? "其他 (拓展/竞赛)"
                            : "A卷 (基础/中考)"}
                    </span>
                </div>
                <div className="rounded-lg bg-background/60 p-2 border">
                    <span className="text-muted-foreground block mb-0.5">难度星级</span>
                    <div className="pt-0.5">
                        <DifficultyStars value={pkg.difficultyStars} showUnrated={false} />
                    </div>
                </div>
            </div>

            {/* 题目卡片：点击预览题库效果 */}
            <div
                onClick={onClickPreview}
                className="rounded-lg bg-background/80 p-3 border hover:border-emerald-500/70 hover:shadow-sm cursor-pointer transition-all space-y-2"
            >
                <div className="flex items-center justify-between">
                    <label
                        className="flex items-center gap-2 cursor-pointer text-xs"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <Checkbox
                            checked={isSelected}
                            onCheckedChange={onToggleSelect}
                            className="data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                        />
                        <span className="font-medium text-emerald-700 dark:text-emerald-300">
                            录入此题
                        </span>
                    </label>

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={onClickPreview}
                        className="h-6 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                    >
                        <Eye className="h-3 w-3" />
                        {t.packageImport?.previewAndEdit || "预览题库效果与编辑"}
                    </Button>
                </div>

                <div className="line-clamp-2 text-xs leading-relaxed text-foreground font-normal">
                    <MarkdownRenderer content={pkg.questionText} />
                </div>

                {pkg.knowledgePoints && pkg.knowledgePoints.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 border-t">
                        {pkg.knowledgePoints.map((tag, idx) => (
                            <Badge key={idx} variant="secondary" className="text-[10px] px-1.5 py-0">
                                {tag}
                            </Badge>
                        ))}
                    </div>
                )}
            </div>

            {/* 操作按钮组 */}
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <Button
                    onClick={onDirectImportSingle}
                    disabled={isSavingDirect || !isSelected}
                    className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-600 font-semibold text-white hover:from-emerald-700 hover:to-teal-700 shadow-md"
                    size="lg"
                >
                    {isSavingDirect ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            正在录入题库...
                        </>
                    ) : (
                        <>
                            <ArrowRight className="mr-2 h-4 w-4" />
                            直接一键录入题库（免 API）
                        </>
                    )}
                </Button>

                <Button
                    onClick={onClickPreview}
                    variant="outline"
                    disabled={isSavingDirect}
                    size="lg"
                    className="border-emerald-500/50 hover:bg-emerald-500/10 flex items-center gap-1.5"
                >
                    <Eye className="h-4 w-4" />
                    预览并编辑
                </Button>

                {onReviewPackage && (
                    <Button
                        onClick={() => onReviewPackage(pkg)}
                        variant="outline"
                        disabled={isSavingDirect}
                        size="lg"
                        className="border-muted hover:bg-muted/50 flex items-center gap-1.5"
                    >
                        <Edit3 className="h-4 w-4" />
                        载入全屏校对
                    </Button>
                )}
            </div>
        </div>
    );
}
