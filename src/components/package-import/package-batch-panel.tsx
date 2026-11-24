"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Layers,
    ArrowRight,
    Loader2,
    ListCollapse,
    CheckSquare,
    Square,
    RotateCcw,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { PackageItemCard } from "./package-item-card";
import type { ParsedQuestionPackage } from "@/lib/question-package-parser";

interface PackageBatchPanelProps {
    packages: ParsedQuestionPackage[];
    selectedIndices: Set<number>;
    onToggleSelect: (index: number) => void;
    onSelectAll: () => void;
    onInvertSelection: () => void;
    onDeselectAll: () => void;
    onClickPreview: (index: number) => void;
    onRemovePackage: (index: number) => void;
    onClear: () => void;
    onDirectImportBatch: () => void;
    isSavingDirect: boolean;
    savingProgress: { current: number; total: number } | null;
}

export function PackageBatchPanel({
    packages,
    selectedIndices,
    onToggleSelect,
    onSelectAll,
    onInvertSelection,
    onDeselectAll,
    onClickPreview,
    onRemovePackage,
    onClear,
    onDirectImportBatch,
    isSavingDirect,
    savingProgress,
}: PackageBatchPanelProps) {
    const { t } = useLanguage();
    const [showAllItems, setShowAllItems] = useState(false);

    const totalCount = packages.length;
    const selectedCount = packages.filter((_, idx) => selectedIndices.has(idx)).length;
    const isAllSelected = selectedCount === totalCount && totalCount > 0;
    const isNoneSelected = selectedCount === 0;

    const visibleItems = showAllItems ? packages : packages.slice(0, 3);

    return (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3">
            {/* 顶栏提示与清空 */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold text-sm">
                    <Layers className="h-4 w-4" />
                    <span>
                        {t.packageImport?.recognizedMulti?.replace("{count}", String(totalCount)) ||
                            `成功解析多题数据包（共 ${totalCount} 题，免 API 批量录入）`}
                    </span>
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

            {/* 批量选择控制栏：全选、反选、已选计数 */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-1 text-xs border-y border-emerald-500/20 bg-emerald-500/5 rounded-lg">
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={isAllSelected ? onDeselectAll : onSelectAll}
                        disabled={isSavingDirect}
                        className="h-7 px-2 text-xs flex items-center gap-1.5 text-foreground hover:bg-emerald-500/15"
                    >
                        {isAllSelected ? (
                            <>
                                <CheckSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                {t.packageImport?.deselectAll || "全不选"}
                            </>
                        ) : (
                            <>
                                <Square className="h-3.5 w-3.5" />
                                {t.packageImport?.selectAll || "全选"}
                            </>
                        )}
                    </Button>

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={onInvertSelection}
                        disabled={isSavingDirect}
                        className="h-7 px-2 text-xs flex items-center gap-1.5 text-foreground hover:bg-emerald-500/15"
                        title="反选：已勾选的取消，未勾选的选中"
                    >
                        <RotateCcw className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        {t.packageImport?.invertSelection || "反选"}
                    </Button>
                </div>

                <div className="flex items-center gap-2 pr-1">
                    <span className="text-[11px] text-muted-foreground">
                        {t.packageImport?.selectedCount
                            ?.replace("{selected}", String(selectedCount))
                            ?.replace("{total}", String(totalCount)) ||
                            `已选 ${selectedCount} / ${totalCount} 题`}
                    </span>
                    <Badge
                        variant={selectedCount > 0 ? "secondary" : "outline"}
                        className={`text-[10px] px-1.5 py-0 ${
                            selectedCount > 0
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-amber-600 border-amber-300"
                        }`}
                    >
                        {selectedCount > 0 ? `待录入 ${selectedCount} 题` : "未选择任何题目"}
                    </Badge>
                </div>
            </div>

            {/* 题目卡片列表 */}
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {visibleItems.map((pkg, idx) => {
                    const originalIndex = showAllItems ? idx : idx;
                    const isSelected = selectedIndices.has(originalIndex);
                    return (
                        <PackageItemCard
                            key={originalIndex}
                            pkg={pkg}
                            index={originalIndex}
                            isSelected={isSelected}
                            onToggleSelect={onToggleSelect}
                            onClickPreview={onClickPreview}
                            onRemove={onRemovePackage}
                        />
                    );
                })}
            </div>

            {/* 展开/折叠更多题目 */}
            {totalCount > 3 && (
                <div className="text-center pt-0.5">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowAllItems(!showAllItems)}
                        className="h-6 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mx-auto"
                    >
                        <ListCollapse className="h-3 w-3" />
                        {showAllItems
                            ? t.packageImport?.collapse || "收起部分题目"
                            : t.packageImport?.expandAll?.replace("{count}", String(totalCount)) ||
                              `展开查看全部 ${totalCount} 道题目`}
                    </Button>
                </div>
            )}

            {/* 批量录入操作按钮 */}
            <div className="pt-2">
                <Button
                    onClick={onDirectImportBatch}
                    disabled={isSavingDirect || isNoneSelected}
                    className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 font-semibold text-white hover:from-emerald-700 hover:to-teal-700 shadow-md disabled:opacity-50"
                    size="lg"
                >
                    {isSavingDirect ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            {savingProgress
                                ? `正在批量录入题库 (${savingProgress.current}/${savingProgress.total})...`
                                : "正在批量录入题库..."}
                        </>
                    ) : isNoneSelected ? (
                        <span>{t.packageImport?.selectAtLeastOne || "请至少勾选 1 道题目进行录入"}</span>
                    ) : isAllSelected ? (
                        <>
                            <ArrowRight className="mr-2 h-4 w-4" />
                            {t.packageImport?.importAll?.replace("{count}", String(totalCount)) ||
                                `🚀 一键全部录入题库（共 ${totalCount} 道题）`}
                        </>
                    ) : (
                        <>
                            <ArrowRight className="mr-2 h-4 w-4" />
                            {t.packageImport?.importSelected?.replace("{count}", String(selectedCount)) ||
                                `🚀 一键录入选中的 ${selectedCount} 道题目（共 ${totalCount} 题）`}
                        </>
                    )}
                </Button>
            </div>
        </div>
    );
}
