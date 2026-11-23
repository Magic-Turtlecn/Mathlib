"use client";

import { useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
    Loader2,
    PenLine,
    Sparkles,
    Copy,
    CheckCircle2,
    ArrowRight,
    Edit3,
    ChevronDown,
    ChevronUp,
    Layers,
    ListCollapse,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";
import {
    tryParseQuestionPackages,
    type ParsedQuestionPackage,
} from "@/lib/question-package-parser";
import { UNIVERSAL_AGENT_SYSTEM_PROMPT } from "@/lib/agent-prompt-template";

interface TextInputZoneProps {
    onSubmit: (questionText: string) => Promise<void>;
    onDirectImportPackage?: (pkg: ParsedQuestionPackage) => Promise<void>;
    onDirectImportPackages?: (pkgs: ParsedQuestionPackage[]) => Promise<void>;
    onReviewPackage?: (pkg: ParsedQuestionPackage) => void;
    isAnalyzing: boolean;
    defaultNotebookName?: string;
}

export function TextInputZone({
    onSubmit,
    onDirectImportPackage,
    onDirectImportPackages,
    onReviewPackage,
    isAnalyzing,
    defaultNotebookName,
}: TextInputZoneProps) {
    const { t } = useLanguage();
    const [questionText, setQuestionText] = useState("");
    const [isSavingDirect, setIsSavingDirect] = useState(false);
    const [savingProgress, setSavingProgress] = useState<{ current: number; total: number } | null>(null);
    const [showPromptHelp, setShowPromptHelp] = useState(false);
    const [showAllItems, setShowAllItems] = useState(false);

    // 实时检测输入内容是否为结构化题包（支持单题或多题数组）
    const parsedPackages = useMemo(() => {
        return tryParseQuestionPackages(questionText);
    }, [questionText]);

    const isMultiPackage = parsedPackages && parsedPackages.length > 1;
    const singlePackage = parsedPackages && parsedPackages.length > 0 ? parsedPackages[0] : null;

    const handleCopyPrompt = async () => {
        try {
            await navigator.clipboard.writeText(UNIVERSAL_AGENT_SYSTEM_PROMPT);
            toast.success("已复制通用 Agent 提示词！可粘贴发送给任何大模型。");
        } catch {
            toast.error("复制失败，请手动选择复制。");
        }
    };

    const handleDirectImportSingle = async () => {
        if (!singlePackage || !onDirectImportPackage) return;
        setIsSavingDirect(true);
        try {
            await onDirectImportPackage(singlePackage);
            setQuestionText("");
        } finally {
            setIsSavingDirect(false);
        }
    };

    const handleDirectImportBatch = async () => {
        if (!parsedPackages || parsedPackages.length === 0) return;
        setIsSavingDirect(true);
        try {
            if (onDirectImportPackages) {
                await onDirectImportPackages(parsedPackages);
            } else if (onDirectImportPackage) {
                // 回退到逐题保存
                setSavingProgress({ current: 0, total: parsedPackages.length });
                for (let i = 0; i < parsedPackages.length; i++) {
                    setSavingProgress({ current: i + 1, total: parsedPackages.length });
                    await onDirectImportPackage(parsedPackages[i]);
                }
                toast.success(`成功一键录入 ${parsedPackages.length} 道题目！`);
            }
            setQuestionText("");
        } finally {
            setIsSavingDirect(false);
            setSavingProgress(null);
        }
    };

    const handleReview = (pkg?: ParsedQuestionPackage) => {
        const target = pkg || singlePackage;
        if (!target || !onReviewPackage) return;
        onReviewPackage(target);
    };

    const handleSubmit = async () => {
        if (!questionText.trim()) return;
        // 如果输入的内容是多题或单题结构化题包，优先走直接导入
        if (isMultiPackage) {
            await handleDirectImportBatch();
            return;
        }
        if (singlePackage && onDirectImportPackage) {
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
                        {parsedPackages && parsedPackages.length > 0 && (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {isMultiPackage
                                    ? `识别为多题数据包（共 ${parsedPackages.length} 题，免 API）`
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

                {/* 多题结构化题包检测面板 */}
                {isMultiPackage && parsedPackages ? (
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold text-sm">
                                <Layers className="h-4 w-4" />
                                成功解析多题数据包（共 {parsedPackages.length} 题，免 API 批量录入）
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setQuestionText("")}
                                className="h-7 text-xs text-muted-foreground hover:text-foreground"
                            >
                                清空
                            </Button>
                        </div>

                        {/* 题目概览列表 */}
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                            {(showAllItems ? parsedPackages : parsedPackages.slice(0, 3)).map((pkg, idx) => (
                                <div
                                    key={idx}
                                    className="rounded-lg bg-background/80 p-2.5 border text-xs space-y-1.5 shadow-sm"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                            第 {idx + 1} 题
                                        </span>
                                        <div className="flex items-center gap-2 text-muted-foreground">
                                            <span>{pkg.gradeSemester || "七年级"}</span>
                                            <span>•</span>
                                            <span>
                                                {pkg.paperLevel === "b"
                                                    ? "B卷"
                                                    : pkg.paperLevel === "other"
                                                    ? "拓展"
                                                    : "A卷"}
                                            </span>
                                            {pkg.difficultyStars && (
                                                <span className="text-amber-500">
                                                    {"⭐".repeat(pkg.difficultyStars)}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="line-clamp-2 text-foreground font-mono">
                                        {pkg.questionText}
                                    </div>
                                    {pkg.knowledgePoints.length > 0 && (
                                        <div className="flex flex-wrap gap-1 pt-0.5">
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
                            ))}
                        </div>

                        {parsedPackages.length > 3 && (
                            <div className="text-center pt-1">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setShowAllItems(!showAllItems)}
                                    className="h-6 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mx-auto"
                                >
                                    <ListCollapse className="h-3 w-3" />
                                    {showAllItems
                                        ? "收起部分题目"
                                        : `展开查看全部 ${parsedPackages.length} 道题目`}
                                </Button>
                            </div>
                        )}

                        {/* 批量操作按钮 */}
                        <div className="pt-2">
                            <Button
                                onClick={handleDirectImportBatch}
                                disabled={isSavingDirect}
                                className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 font-semibold text-white hover:from-emerald-700 hover:to-teal-700 shadow-md"
                                size="lg"
                            >
                                {isSavingDirect ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        {savingProgress
                                            ? `正在批量录入题库 (${savingProgress.current}/${savingProgress.total})...`
                                            : "正在批量录入题库..."}
                                    </>
                                ) : (
                                    <>
                                        <ArrowRight className="mr-2 h-4 w-4" />
                                        🚀 一键全部录入题库（共 {parsedPackages.length} 道题）
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                ) : singlePackage ? (
                    // 单题结构化题包面板
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold text-sm">
                                <Sparkles className="h-4 w-4" />
                                成功解析单题数据包（无需调用 AI API）
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setQuestionText("")}
                                className="h-7 text-xs text-muted-foreground hover:text-foreground"
                            >
                                清空
                            </Button>
                        </div>

                        {/* 数据摘要 */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div className="rounded-lg bg-background/60 p-2 border">
                                <span className="text-muted-foreground block mb-0.5">年级学期</span>
                                <span className="font-semibold text-foreground">
                                    {singlePackage.gradeSemester || "未指定"}
                                </span>
                            </div>
                            <div className="rounded-lg bg-background/60 p-2 border">
                                <span className="text-muted-foreground block mb-0.5">卷别定位</span>
                                <span className="font-semibold text-foreground">
                                    {singlePackage.paperLevel === "b"
                                        ? "B卷 (拔高/压轴)"
                                        : singlePackage.paperLevel === "other"
                                        ? "其他 (拓展/竞赛)"
                                        : "A卷 (基础/中考)"}
                                </span>
                            </div>
                            <div className="rounded-lg bg-background/60 p-2 border">
                                <span className="text-muted-foreground block mb-0.5">难度星级</span>
                                <span className="font-semibold text-amber-500">
                                    {singlePackage.difficultyStars
                                        ? "⭐".repeat(singlePackage.difficultyStars)
                                        : "未指定"}
                                </span>
                            </div>
                        </div>

                        {/* 标签列表 */}
                        {singlePackage.knowledgePoints.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                                {singlePackage.knowledgePoints.map((tag, idx) => (
                                    <Badge key={idx} variant="secondary" className="text-xs px-2 py-0.5">
                                        {tag}
                                    </Badge>
                                ))}
                            </div>
                        )}

                        {/* 操作按钮组 */}
                        <div className="flex flex-col sm:flex-row gap-2 pt-2">
                            <Button
                                onClick={handleDirectImportSingle}
                                disabled={isSavingDirect}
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

                            {onReviewPackage && (
                                <Button
                                    onClick={() => handleReview(singlePackage)}
                                    variant="outline"
                                    disabled={isSavingDirect}
                                    size="lg"
                                    className="border-emerald-500/50 hover:bg-emerald-500/10"
                                >
                                    <Edit3 className="mr-2 h-4 w-4" />
                                    载入编辑器校对
                                </Button>
                            )}
                        </div>
                    </div>
                ) : (
                    // 普通题干提交按钮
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
                                    系统将自动识别出全部题目并列出卡片，点击<strong>「🚀 一键全部录入题库」</strong>即可瞬间全部入库，自动匹配教材章节树与知识点！
                                </li>
                            </ol>
                        </div>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
