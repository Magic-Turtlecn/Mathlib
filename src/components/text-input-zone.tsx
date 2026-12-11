"use client";

import { useState, useMemo, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
    Loader2,
    PenLine,
    Sparkles,
    Copy,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";
import {
    tryParseQuestionPackages,
    type ParsedQuestionPackage,
} from "@/lib/question-package-parser";
import { UNIVERSAL_AGENT_SYSTEM_PROMPT } from "@/lib/agent-prompt-template";
import { mergeKnowledgeTags } from "@/lib/item-tags";
import { ImportCustomTags } from "./import-custom-tags";
import { PackageBatchPanel } from "./package-import/package-batch-panel";
import { PackageSinglePanel } from "./package-import/package-single-panel";
import { QuestionPackagePreviewDialog } from "./package-import/question-package-preview-dialog";

interface TextInputZoneProps {
    onSubmit: (questionText: string) => Promise<void>;
    onDirectImportPackage?: (pkg: ParsedQuestionPackage) => Promise<void>;
    onDirectImportPackages?: (pkgs: ParsedQuestionPackage[]) => Promise<void>;
    onImportSingleFromPreview?: (pkg: ParsedQuestionPackage) => Promise<boolean>;
    onReviewPackage?: (pkg: ParsedQuestionPackage) => void;
    isAnalyzing: boolean;
    defaultNotebookName?: string;
    customTags?: string[];
    onCustomTagsChange?: (tags: string[]) => void;
}

export function TextInputZone({
    onSubmit,
    onDirectImportPackage,
    onDirectImportPackages,
    onImportSingleFromPreview,
    onReviewPackage,
    isAnalyzing,
    defaultNotebookName,
    customTags: controlledCustomTags,
    onCustomTagsChange,
}: TextInputZoneProps) {
    const { t } = useLanguage();
    const [questionText, setQuestionText] = useState("");
    const [localCustomTags, setLocalCustomTags] = useState<string[]>([]);
    const [isSavingDirect, setIsSavingDirect] = useState(false);
    const [savingProgress, setSavingProgress] = useState<{ current: number; total: number } | null>(null);
    const [showPromptHelp, setShowPromptHelp] = useState(false);

    const customTags = controlledCustomTags ?? localCustomTags;
    const setCustomTags = onCustomTagsChange ?? setLocalCustomTags;

    // 解析题包与选择状态
    const [unselectedIndices, setUnselectedIndices] = useState<Set<number>>(new Set());
    const [previewIndex, setPreviewIndex] = useState<number | null>(null);

    // 实时解析输入内容
    const packages = useMemo(() => {
        return tryParseQuestionPackages(questionText);
    }, [questionText]);

    // 勾选状态：默认全选，扣除用户反选的 unselectedIndices
    const selectedIndices = useMemo(() => {
        const set = new Set<number>();
        if (!packages) return set;
        for (let i = 0; i < packages.length; i++) {
            if (!unselectedIndices.has(i)) {
                set.add(i);
            }
        }
        return set;
    }, [packages, unselectedIndices]);

    const isMultiPackage = Boolean(packages && packages.length > 1);
    const isSinglePackage = Boolean(packages && packages.length === 1);
    const singlePackage = packages && packages.length > 0 ? packages[0] : null;

    const handleCopyPrompt = async () => {
        try {
            await navigator.clipboard.writeText(UNIVERSAL_AGENT_SYSTEM_PROMPT);
            toast.success("已复制通用 Agent 提示词！可粘贴发送给任何大模型。");
        } catch {
            toast.error("复制失败，请手动选择复制。");
        }
    };

    // 勾选与反选控制（记录用户主动取消勾选的索引）
    const handleToggleSelect = useCallback((index: number) => {
        setUnselectedIndices((prev) => {
            const next = new Set(prev);
            if (next.has(index)) {
                next.delete(index);
            } else {
                next.add(index);
            }
            return next;
        });
    }, []);

    const handleSelectAll = useCallback(() => {
        setUnselectedIndices(new Set());
    }, []);

    const handleInvertSelection = useCallback(() => {
        if (!packages) return;
        setUnselectedIndices((prev) => {
            const next = new Set<number>();
            packages.forEach((_, idx) => {
                if (!prev.has(idx)) {
                    next.add(idx);
                }
            });
            return next;
        });
    }, [packages]);

    const handleDeselectAll = useCallback(() => {
        if (!packages) return;
        setUnselectedIndices(new Set(packages.map((_, i) => i)));
    }, [packages]);

    // 保存修改的题目并同步到输入框 JSON
    const handleSavePackage = useCallback(
        (index: number, updatedPackage: ParsedQuestionPackage) => {
            if (!packages) return;
            const updated = [...packages];
            updated[index] = updatedPackage;
            if (updated.length === 1) {
                setQuestionText(JSON.stringify(updated[0], null, 2));
            } else {
                setQuestionText(JSON.stringify(updated, null, 2));
            }
        },
        [packages]
    );

    // 从待录入列表中移除某题，并同步修正已取消勾选的索引偏移
    const handleRemovePackage = useCallback(
        (index: number) => {
            if (!packages) return;
            const updated = packages.filter((_, idx) => idx !== index);
            if (updated.length === 0) {
                setQuestionText("");
                setUnselectedIndices(new Set());
                return;
            }
            setUnselectedIndices((prev) => {
                if (prev.size === 0) return prev;
                const next = new Set<number>();
                for (const i of prev) {
                    if (i < index) next.add(i);
                    else if (i > index) next.add(i - 1);
                }
                return next;
            });
            if (updated.length === 1) {
                setQuestionText(JSON.stringify(updated[0], null, 2));
            } else {
                setQuestionText(JSON.stringify(updated, null, 2));
            }
        },
        [packages]
    );

    const applyCustomTags = useCallback(
        (pkg: ParsedQuestionPackage): ParsedQuestionPackage => {
            if (customTags.length === 0) return pkg;
            return {
                ...pkg,
                knowledgePoints: mergeKnowledgeTags(pkg.knowledgePoints || [], customTags),
            };
        },
        [customTags]
    );

    // 预览弹窗内点击「完成修改并录入」：入库成功后从待录入列表中删除该题并关闭弹窗
    const handleSaveAndImportFromPreview = async (
        index: number,
        updatedPackage: ParsedQuestionPackage
    ): Promise<boolean> => {
        const merged = applyCustomTags(updatedPackage);
        let ok = false;
        if (onImportSingleFromPreview) {
            ok = await onImportSingleFromPreview(merged);
        } else if (onDirectImportPackage) {
            await onDirectImportPackage(merged);
            ok = true;
        }
        if (ok) {
            handleRemovePackage(index);
            setPreviewIndex(null);
        }
        return ok;
    };

    // 单题直接入库
    const handleDirectImportSingle = async () => {
        if (!singlePackage || !onDirectImportPackage) return;
        if (!selectedIndices.has(0)) {
            toast.warning("当前题目处于未勾选状态，请先勾选录入！");
            return;
        }
        setIsSavingDirect(true);
        try {
            await onDirectImportPackage(applyCustomTags(singlePackage));
            setQuestionText("");
            setCustomTags([]);
        } finally {
            setIsSavingDirect(false);
        }
    };

    // 批量录入选中的题目
    const handleDirectImportBatch = async () => {
        if (!packages || packages.length === 0) return;
        const selectedPackages = packages
            .filter((_, idx) => selectedIndices.has(idx))
            .map(applyCustomTags);
        if (selectedPackages.length === 0) {
            toast.warning(t.packageImport?.selectAtLeastOne || "请至少勾选 1 道题目进行录入");
            return;
        }

        setIsSavingDirect(true);
        try {
            if (onDirectImportPackages) {
                await onDirectImportPackages(selectedPackages);
            } else if (onDirectImportPackage) {
                // 回退到逐题保存
                setSavingProgress({ current: 0, total: selectedPackages.length });
                for (let i = 0; i < selectedPackages.length; i++) {
                    setSavingProgress({ current: i + 1, total: selectedPackages.length });
                    await onDirectImportPackage(selectedPackages[i]);
                }
                toast.success(`成功一键录入 ${selectedPackages.length} 道题目！`);
            }
            setQuestionText("");
            setCustomTags([]);
        } finally {
            setIsSavingDirect(false);
            setSavingProgress(null);
        }
    };

    const handleReview = (pkg?: ParsedQuestionPackage) => {
        const target = pkg || singlePackage;
        if (!target || !onReviewPackage) return;
        onReviewPackage(applyCustomTags(target));
    };

    const handleSubmit = async () => {
        if (!questionText.trim()) return;
        // 如果输入的内容是多题或单题结构化题包，优先走直接录入
        if (isMultiPackage) {
            await handleDirectImportBatch();
            return;
        }
        if (isSinglePackage && onDirectImportPackage) {
            await handleDirectImportSingle();
            return;
        }
        await onSubmit(questionText.trim());
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            if (questionText.trim() && !isAnalyzing && !isSavingDirect) {
                handleSubmit();
            }
        }
    };

    return (
        <Card className="rounded-2xl">
            <CardContent className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-muted-foreground">
                        <PenLine className="h-5 w-5" />
                        <span className="text-sm font-medium">
                            {t.app?.textInputHint || "题目输入与结构化数据包导入"}
                        </span>
                    </div>

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleCopyPrompt}
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1.5"
                    >
                        <Copy className="h-3.5 w-3.5" />
                        复制通用 Agent 提示词
                    </Button>
                </div>

                <div className="space-y-2">
                    <Label htmlFor="question-text" className="flex items-center justify-between">
                        <span>{t.editor?.question || "题目内容或结构化数据包"}</span>
                        {packages && packages.length > 0 && (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {isMultiPackage
                                    ? `识别为多题数据包（共 ${packages.length} 题，免 API）`
                                    : "识别为完整单题题包（免 API）"}
                            </span>
                        )}
                    </Label>
                    <Textarea
                        id="question-text"
                        value={questionText}
                        onChange={(e) => setQuestionText(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={
                            "在此粘贴任意文本：\n1. 普通题干：由内置 AI 进行解答与分类\n2. 外部 Agent 生成的单题或多题 JSON 数组：自动识别分类、标签与题解，一键免 API 批量入库！\n\nCtrl+Enter 快捷提交"
                        }
                        className="min-h-[220px] font-mono text-sm resize-y"
                        disabled={isAnalyzing || isSavingDirect}
                    />
                </div>

                {/* 录入附加自定义标签（适用于 AI 解题录入与单题/批量题包录入） */}
                <ImportCustomTags
                    value={customTags}
                    onChange={setCustomTags}
                    notebookName={defaultNotebookName}
                    compact
                />

                {/* 多题结构化题包面板 */}
                {isMultiPackage && packages ? (
                    <PackageBatchPanel
                        packages={packages}
                        selectedIndices={selectedIndices}
                        onToggleSelect={handleToggleSelect}
                        onSelectAll={handleSelectAll}
                        onInvertSelection={handleInvertSelection}
                        onDeselectAll={handleDeselectAll}
                        onClickPreview={(idx) => setPreviewIndex(idx)}
                        onRemovePackage={handleRemovePackage}
                        onClear={() => setQuestionText("")}
                        onDirectImportBatch={handleDirectImportBatch}
                        isSavingDirect={isSavingDirect}
                        savingProgress={savingProgress}
                    />
                ) : isSinglePackage && singlePackage ? (
                    /* 单题结构化题包面板 */
                    <PackageSinglePanel
                        pkg={singlePackage}
                        isSelected={selectedIndices.has(0)}
                        onToggleSelect={() => handleToggleSelect(0)}
                        onClickPreview={() => setPreviewIndex(0)}
                        onClear={() => setQuestionText("")}
                        onDirectImportSingle={handleDirectImportSingle}
                        onReviewPackage={handleReview}
                        isSavingDirect={isSavingDirect}
                    />
                ) : (
                    /* 普通题干提交按钮 */
                    <>
                        {defaultNotebookName && (
                            <p className="text-xs text-muted-foreground">
                                {t.notebooks?.title || "所属分类"}: {defaultNotebookName}
                            </p>
                        )}

                        <Button
                            onClick={handleSubmit}
                            disabled={!questionText.trim() || isAnalyzing}
                            className="w-full bg-gradient-to-r from-indigo-600 to-violet-500 font-medium text-white hover:from-indigo-700 hover:to-violet-600"
                            size="lg"
                        >
                            {isAnalyzing ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    {t.editor?.reanswering || "AI solving..."}
                                </>
                            ) : (
                                <>
                                    <Sparkles className="mr-2 h-4 w-4" />
                                    {t.app?.aiSolve || "AI 解题并录入"}
                                </>
                            )}
                        </Button>
                    </>
                )}

                {/* 题目预览与编辑弹窗 */}
                {previewIndex !== null && packages && packages[previewIndex] && (
                    <QuestionPackagePreviewDialog
                        key={previewIndex}
                        isOpen={previewIndex !== null}
                        onClose={() => setPreviewIndex(null)}
                        packageData={packages[previewIndex]}
                        currentIndex={previewIndex}
                        totalCount={packages.length}
                        onSave={handleSavePackage}
                        onSaveAndImport={handleSaveAndImportFromPreview}
                        onNavigate={(newIdx) => setPreviewIndex(newIdx)}
                        isSelected={selectedIndices.has(previewIndex)}
                        onToggleSelect={handleToggleSelect}
                    />
                )}

                {/* 外部 Agent 使用说明折叠区 */}
                <div className="pt-2 border-t text-xs">
                    <button
                        type="button"
                        onClick={() => setShowPromptHelp(!showPromptHelp)}
                        className="flex items-center justify-between w-full text-muted-foreground hover:text-foreground py-1 transition-colors"
                    >
                        <span className="flex items-center gap-1.5 font-medium">
                            💡 不想消耗系统 API？如何使用任意外部 AI Agent 零成本出题并录入？
                        </span>
                        {showPromptHelp ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>

                    {showPromptHelp && (
                        <div className="mt-2 space-y-2.5 p-3 rounded-lg bg-muted/50 border text-muted-foreground leading-relaxed">
                            <p>
                                <strong>免 API 工作流（推荐，支持单题与一图多题批量录入）：</strong>
                            </p>
                            <ol className="list-decimal list-inside space-y-1 pl-1">
                                <li>
                                    点击上方<strong>「复制通用 Agent 提示词」</strong>按钮。
                                </li>
                                <li>
                                    打开你喜爱的任意 AI 软件（如 <strong>ChatGPT、Claude、DeepSeek、Kimi、豆包</strong> 等），将提示词和题目（图片或文字，<strong>单题或整页多题皆可</strong>）发送给它。
                                </li>
                                <li>
                                    AI 将输出规范的题目 JSON 数据包（单题为 JSON 对象，多题为 JSON 数组）。
                                </li>
                                <li>
                                    复制 AI 回复的内容，直接粘贴到本输入框中。
                                </li>
                                <li>
                                    系统将自动识别出全部题目并列出卡片，点击任意题目可<strong>预览入库效果并进行编辑</strong>，支持<strong>反选/勾选</strong>指定题目后一键批量入库！
                                </li>
                            </ol>
                        </div>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
