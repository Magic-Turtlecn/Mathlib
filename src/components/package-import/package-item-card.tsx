"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DifficultyStars } from "@/components/difficulty-stars";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Eye, Trash2, Image as ImageIcon, Wand2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { parseGeogebraCommands } from "@/lib/geogebra-commands";
import type { ParsedQuestionPackage } from "@/lib/question-package-parser";

interface PackageItemCardProps {
    pkg: ParsedQuestionPackage;
    index: number;
    isSelected: boolean;
    onToggleSelect: (index: number) => void;
    onClickPreview: (index: number) => void;
    onRemove?: (index: number) => void;
}

export function PackageItemCard({
    pkg,
    index,
    isSelected,
    onToggleSelect,
    onClickPreview,
    onRemove,
}: PackageItemCardProps) {
    const { t } = useLanguage();
    const ggCommandCount = parseGeogebraCommands(pkg.geogebraCommands).length;

    return (
        <div
            onClick={() => onClickPreview(index)}
            className={`group relative rounded-xl border p-3 text-xs transition-all cursor-pointer ${
                isSelected
                    ? "bg-background/90 hover:border-emerald-500/70 hover:shadow-md border-emerald-500/30"
                    : "bg-muted/30 border-dashed border-muted-foreground/30 opacity-70 hover:opacity-100 hover:border-muted-foreground/50"
            }`}
        >
            <div className="flex items-start gap-3">
                {/* 勾选框：默认全部勾选，允许用户反选 */}
                <div
                    className="pt-0.5 flex-shrink-0"
                    onClick={(e) => {
                        e.stopPropagation();
                    }}
                >
                    <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => onToggleSelect(index)}
                        aria-label={`选择第 ${index + 1} 题录入`}
                        className="h-4 w-4 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                    />
                </div>

                {/* 卡片主体内容 */}
                <div className="flex-1 min-w-0 space-y-1.5">
                    {/* 顶栏信息 */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                            <span
                                className={`font-bold ${
                                    isSelected
                                        ? "text-emerald-700 dark:text-emerald-300"
                                        : "text-muted-foreground line-through"
                                }`}
                            >
                                第 {index + 1} 题
                            </span>

                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">
                                {pkg.gradeSemester || "未指定学段"}
                            </Badge>

                            <Badge
                                variant={pkg.paperLevel === "b" ? "secondary" : "outline"}
                                className="text-[10px] px-1.5 py-0 font-normal"
                            >
                                {pkg.paperLevel === "b"
                                    ? "B卷"
                                    : pkg.paperLevel === "other"
                                    ? "拓展"
                                    : "A卷"}
                            </Badge>

                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
                                {pkg.questionType === "choice"
                                    ? "选择题"
                                    : pkg.questionType === "fill_in"
                                    ? "填空题"
                                    : "解答题"}
                            </Badge>

                            {pkg.figureSvg && (
                                <Badge
                                    variant="outline"
                                    className="text-[10px] px-1.5 py-0 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800 flex items-center gap-0.5"
                                >
                                    <ImageIcon className="h-2.5 w-2.5" />
                                    配图
                                </Badge>
                            )}

                            {ggCommandCount > 0 && (
                                <Badge
                                    variant="outline"
                                    className="text-[10px] px-1.5 py-0 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 flex items-center gap-0.5"
                                    title={`已附带 ${ggCommandCount} 条 GeoGebra 命令，打开编辑器可一键载入绘制`}
                                >
                                    <Wand2 className="h-2.5 w-2.5" />
                                    GG 命令
                                </Badge>
                            )}

                            <DifficultyStars value={pkg.difficultyStars} showUnrated={false} />
                        </div>

                        {/* 录入指示标签 */}
                        {!isSelected && (
                            <Badge variant="outline" className="text-[10px] text-muted-foreground border-dashed">
                                不录入 (已反选)
                            </Badge>
                        )}
                    </div>

                    {/* 题干渲染预览（支持 LaTeX 数学公式） */}
                    <div className="line-clamp-2 text-foreground font-normal leading-relaxed text-xs">
                        <MarkdownRenderer content={pkg.questionText} />
                    </div>

                    {/* 知识点标签 */}
                    {pkg.knowledgePoints && pkg.knowledgePoints.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {pkg.knowledgePoints.map((tag, tagIdx) => (
                                <Badge
                                    key={tagIdx}
                                    variant="secondary"
                                    className="text-[10px] px-1.5 py-0"
                                >
                                    {tag}
                                </Badge>
                            ))}
                        </div>
                    )}
                </div>

                {/* 右侧快捷悬浮操作按钮 */}
                <div
                    className="flex items-center gap-1 flex-shrink-0"
                    onClick={(e) => e.stopPropagation()}
                >
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onClickPreview(index)}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 group-hover:bg-emerald-500/10 group-hover:text-emerald-700 dark:group-hover:text-emerald-300"
                        title={t.packageImport?.previewAndEdit || "点击预览进入题库效果与编辑"}
                    >
                        <Eye className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">预览/编辑</span>
                    </Button>

                    {onRemove && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onRemove(index)}
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                            title={t.packageImport?.removeQuestion || "移除题目"}
                        >
                            <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
