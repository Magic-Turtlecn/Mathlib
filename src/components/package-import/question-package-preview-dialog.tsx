"use client";

import { useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DifficultyStars } from "@/components/difficulty-stars";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { QuestionFigure } from "@/components/question-figure";
import { QuestionOptions } from "@/components/question-options";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";
import {
    Eye,
    Edit3,
    ChevronLeft,
    ChevronRight,
    Check,
    Plus,
    X,
    FileText,
    CheckCircle2,
    BookOpen,
    HelpCircle,
    Image as ImageIcon,
    ImageOff,
} from "lucide-react";
import type { ParsedQuestionPackage } from "@/lib/question-package-parser";
import type { QuestionOption } from "@/lib/ai/schema";

interface QuestionPackagePreviewDialogProps {
    isOpen: boolean;
    onClose: () => void;
    packageData: ParsedQuestionPackage;
    currentIndex: number;
    totalCount: number;
    onSave: (index: number, updatedPackage: ParsedQuestionPackage) => void;
    onNavigate?: (newIndex: number) => void;
    isSelected?: boolean;
    onToggleSelect?: (index: number) => void;
}

const COMMON_GRADES = [
    "七年级上",
    "七年级下",
    "八年级上",
    "八年级下",
    "九年级上",
    "九年级下",
];

export function QuestionPackagePreviewDialog({
    isOpen,
    onClose,
    packageData,
    currentIndex,
    totalCount,
    onSave,
    onNavigate,
    isSelected = true,
    onToggleSelect,
}: QuestionPackagePreviewDialogProps) {
    const { t } = useLanguage();
    const [activeTab, setActiveTab] = useState<"preview" | "edit">("preview");
    const [draft, setDraft] = useState<ParsedQuestionPackage>(() => ({ ...packageData }));
    const [isDirty, setIsDirty] = useState(false);
    const [newTagInput, setNewTagInput] = useState("");
    const [showSvgEditor, setShowSvgEditor] = useState(() => Boolean(packageData.figureSvg));

    const updateDraft = (fields: Partial<ParsedQuestionPackage>) => {
        setDraft((prev) => ({ ...prev, ...fields }));
        setIsDirty(true);
    };

    const handleSave = () => {
        if (!draft) return;
        onSave(currentIndex, draft);
        setIsDirty(false);
        toast.success(
            t.packageImport?.saveSuccess?.replace("{index}", String(currentIndex + 1)) ||
                `已保存第 ${currentIndex + 1} 题修改`
        );
    };

    const handleNavigate = (newIndex: number) => {
        if (newIndex < 0 || newIndex >= totalCount) return;
        if (isDirty && draft) {
            onSave(currentIndex, draft);
            setIsDirty(false);
        }
        onNavigate?.(newIndex);
    };

    const handleClose = () => {
        if (isDirty && draft) {
            onSave(currentIndex, draft);
        }
        onClose();
    };

    // 标签管理
    const handleAddTag = () => {
        const tag = newTagInput.trim();
        if (!tag || !draft) return;
        if (!draft.knowledgePoints.includes(tag)) {
            updateDraft({
                knowledgePoints: [...draft.knowledgePoints, tag],
            });
        }
        setNewTagInput("");
    };

    const handleRemoveTag = (tagToRemove: string) => {
        if (!draft) return;
        updateDraft({
            knowledgePoints: draft.knowledgePoints.filter((t) => t !== tagToRemove),
        });
    };

    // 选项管理 (选择题)
    const handleOptionTextChange = (optIndex: number, newText: string) => {
        if (!draft) return;
        const currentOptions: QuestionOption[] = draft.options ? [...draft.options] : [];
        if (currentOptions[optIndex]) {
            currentOptions[optIndex] = { ...currentOptions[optIndex], text: newText };
            updateDraft({ options: currentOptions });
        }
    };

    const handleAddOption = () => {
        if (!draft) return;
        const currentOptions: QuestionOption[] = draft.options ? [...draft.options] : [];
        const nextLabels = ["A", "B", "C", "D", "E", "F"];
        const label = nextLabels[currentOptions.length] || `选项${currentOptions.length + 1}`;
        currentOptions.push({ label, text: "" });
        updateDraft({ options: currentOptions });
    };

    const handleRemoveOption = (optIndex: number) => {
        if (!draft || !draft.options) return;
        const updated = draft.options.filter((_, idx) => idx !== optIndex);
        updateDraft({ options: updated });
    };

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
            <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl">
                {/* 顶栏标题与模式切换 */}
                <DialogHeader className="px-6 py-4 border-b flex-shrink-0 bg-muted/20">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="space-y-1">
                            <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                                <BookOpen className="h-5 w-5 text-emerald-600" />
                                {t.packageImport?.previewTitle
                                    ?.replace("{index}", String(currentIndex + 1))
                                    ?.replace("{total}", String(totalCount)) ||
                                    `题目预览与编辑 (第 ${currentIndex + 1} 题 / 共 ${totalCount} 题)`}
                                {isDirty && (
                                    <span className="text-xs font-normal text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 px-2 py-0.5 rounded-full">
                                        有未保存修改
                                    </span>
                                )}
                            </DialogTitle>
                            <DialogDescription className="text-xs text-muted-foreground flex items-center gap-2">
                                <span>{draft.subject || "数学"}</span>
                                <span>•</span>
                                <span>{draft.gradeSemester || "未指定学段"}</span>
                                <span>•</span>
                                <span>
                                    {draft.paperLevel === "b"
                                        ? "B卷 (拔高)"
                                        : draft.paperLevel === "other"
                                        ? "拓展"
                                        : "A卷 (基础)"}
                                </span>
                            </DialogDescription>
                        </div>

                        {/* 预览与编辑模式切换 */}
                        <SegmentedControl<"preview" | "edit">
                            options={[
                                {
                                    value: "preview",
                                    label: t.packageImport?.previewTab || "题库效果预览",
                                    icon: Eye,
                                },
                                {
                                    value: "edit",
                                    label: t.packageImport?.editTab || "编辑内容",
                                    icon: Edit3,
                                },
                            ]}
                            value={activeTab}
                            onChange={setActiveTab}
                            className="w-[260px]"
                        />
                    </div>
                </DialogHeader>

                {/* 主体滚动区 */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                    {activeTab === "preview" ? (
                        /* ===== 题库高保真效果预览 ===== */
                        <div className="space-y-4">
                            {/* 题库元数据栏展示 */}
                            <div className="rounded-xl bg-muted/40 border p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Badge variant="outline" className="font-normal">
                                        {draft.subject || "数学"}
                                    </Badge>
                                    <Badge variant="outline" className="font-mono text-xs">
                                        #{currentIndex + 1}
                                    </Badge>
                                    <Badge
                                        variant={draft.paperLevel === "b" ? "secondary" : "outline"}
                                        className="font-normal"
                                    >
                                        {draft.paperLevel === "b"
                                            ? "B卷 (拔高)"
                                            : draft.paperLevel === "other"
                                            ? "拓展"
                                            : "A卷 (基础)"}
                                    </Badge>
                                    <Badge variant="secondary" className="font-normal">
                                        {draft.questionType === "choice"
                                            ? "选择题"
                                            : draft.questionType === "fill_in"
                                            ? "填空题"
                                            : "解答题"}
                                    </Badge>
                                    <DifficultyStars value={draft.difficultyStars} showUnrated={false} />
                                </div>
                                <span className="text-muted-foreground text-[11px]">
                                    入库状态：{isSelected ? "已勾选待录入" : "未勾选（不录入）"}
                                </span>
                            </div>

                            {/* 题目卡片（题干、配图与选项） */}
                            <Card className="rounded-xl border shadow-sm">
                                <CardHeader className="py-3 px-4 bg-muted/20 border-b flex flex-row items-center justify-between">
                                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                                        <FileText className="h-4 w-4 text-primary" />
                                        {t.packageImport?.questionStem || "题干内容"}
                                    </CardTitle>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setActiveTab("edit")}
                                        className="h-7 text-xs text-muted-foreground hover:text-foreground"
                                    >
                                        <Edit3 className="h-3 w-3 mr-1" />
                                        快速修改
                                    </Button>
                                </CardHeader>
                                <CardContent className="p-4 sm:p-5 space-y-4">
                                    {/* 渲染 LaTeX 公式与 Markdown */}
                                    <div className="text-sm sm:text-base leading-relaxed text-foreground">
                                        <MarkdownRenderer content={draft.questionText} />
                                    </div>

                                    {/* SVG 矢量图形 */}
                                    {draft.figureSvg && (
                                        <QuestionFigure svg={draft.figureSvg} />
                                    )}

                                    {/* 选项 */}
                                    {draft.options && draft.options.length > 0 && (
                                        <div className="pt-2">
                                            <QuestionOptions options={draft.options} />
                                        </div>
                                    )}

                                    {/* 知识点标签 */}
                                    {draft.knowledgePoints.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 pt-3 border-t">
                                            {draft.knowledgePoints.map((tag, idx) => (
                                                <Badge
                                                    key={idx}
                                                    variant="secondary"
                                                    className="text-xs px-2.5 py-0.5"
                                                >
                                                    {tag}
                                                </Badge>
                                            ))}
                                        </div>
                                    )}
                                </CardContent>
                            </Card>

                            {/* 标准答案卡片 */}
                            <Card className="rounded-xl border shadow-sm">
                                <CardHeader className="py-2.5 px-4 bg-muted/20 border-b">
                                    <CardTitle className="text-xs font-semibold flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        {t.packageImport?.standardAnswer || "标准答案"}
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 text-sm leading-relaxed">
                                    {draft.answerText ? (
                                        <MarkdownRenderer content={draft.answerText} />
                                    ) : (
                                        <span className="text-xs text-muted-foreground italic">
                                            {t.packageImport?.noAnswer || "（暂无标准答案）"}
                                        </span>
                                    )}
                                </CardContent>
                            </Card>

                            {/* 思路解析卡片 */}
                            <Card className="rounded-xl border shadow-sm">
                                <CardHeader className="py-2.5 px-4 bg-muted/20 border-b">
                                    <CardTitle className="text-xs font-semibold flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
                                        <HelpCircle className="h-3.5 w-3.5" />
                                        {t.packageImport?.analysis || "思路解析"}
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 text-sm leading-relaxed">
                                    {draft.analysis ? (
                                        <MarkdownRenderer content={draft.analysis} />
                                    ) : (
                                        <span className="text-xs text-muted-foreground italic">
                                            {t.packageImport?.noAnalysis || "（暂无思路解析）"}
                                        </span>
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    ) : (
                        /* ===== 编辑修改模式 ===== */
                        <div className="space-y-4">
                            {/* 元信息设置行 */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 p-3.5 rounded-xl border bg-muted/20 text-xs">
                                {/* 题型选择 */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs">{t.packageImport?.questionType || "题型"}</Label>
                                    <select
                                        value={draft.questionType || "solution"}
                                        onChange={(e) =>
                                            updateDraft({
                                                questionType: e.target.value as "choice" | "fill_in" | "solution",
                                            })
                                        }
                                        className="w-full h-8 rounded-md border bg-background px-2 text-xs"
                                    >
                                        <option value="solution">解答题</option>
                                        <option value="choice">选择题</option>
                                        <option value="fill_in">填空题</option>
                                    </select>
                                </div>

                                {/* 年级学期 */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs">{t.packageImport?.gradeSemester || "年级学期"}</Label>
                                    <Input
                                        value={draft.gradeSemester || ""}
                                        onChange={(e) => updateDraft({ gradeSemester: e.target.value })}
                                        placeholder="如：八年级下"
                                        className="h-8 text-xs"
                                        list="preview-grades-list"
                                    />
                                    <datalist id="preview-grades-list">
                                        {COMMON_GRADES.map((g) => (
                                            <option key={g} value={g} />
                                        ))}
                                    </datalist>
                                </div>

                                {/* 卷别定位 */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs">{t.packageImport?.paperLevel || "卷别定位"}</Label>
                                    <select
                                        value={draft.paperLevel || "a"}
                                        onChange={(e) =>
                                            updateDraft({
                                                paperLevel: e.target.value as "a" | "b" | "other",
                                            })
                                        }
                                        className="w-full h-8 rounded-md border bg-background px-2 text-xs"
                                    >
                                        <option value="a">A卷 (基础/中考)</option>
                                        <option value="b">B卷 (拔高/压轴)</option>
                                        <option value="other">拓展 / 竞赛</option>
                                    </select>
                                </div>

                                {/* 难度星级 */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs block">{t.packageImport?.difficulty || "难度星级"}</Label>
                                    <div className="pt-1">
                                        <DifficultyStars
                                            value={draft.difficultyStars}
                                            onChange={(val) =>
                                                updateDraft({ difficultyStars: val ?? undefined })
                                            }
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* 题干文本编辑 */}
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-question-text" className="text-xs flex items-center justify-between">
                                    <span>{t.packageImport?.questionStem || "题干内容"} (支持 Markdown / LaTeX 公式)</span>
                                    <span className="text-[11px] text-muted-foreground font-normal">
                                        可用 $...$ 编写数学公式
                                    </span>
                                </Label>
                                <Textarea
                                    id="edit-question-text"
                                    value={draft.questionText}
                                    onChange={(e) => updateDraft({ questionText: e.target.value })}
                                    className="min-h-[140px] font-mono text-xs leading-relaxed"
                                    placeholder="输入题目文本..."
                                />
                            </div>

                            {/* 选择题选项编辑区 */}
                            {draft.questionType === "choice" && (
                                <div className="space-y-2 p-3 rounded-xl border bg-muted/10">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-semibold">
                                            {t.packageImport?.options || "选择题选项"}
                                        </Label>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleAddOption}
                                            className="h-6 text-xs flex items-center gap-1"
                                        >
                                            <Plus className="h-3 w-3" />
                                            {t.packageImport?.addOption || "添加选项"}
                                        </Button>
                                    </div>

                                    <div className="space-y-2">
                                        {(draft.options || []).map((opt, idx) => (
                                            <div key={idx} className="flex items-center gap-2">
                                                <Badge variant="outline" className="w-7 h-7 flex items-center justify-center font-bold">
                                                    {opt.label}
                                                </Badge>
                                                <Input
                                                    value={opt.text ?? ""}
                                                    onChange={(e) => handleOptionTextChange(idx, e.target.value)}
                                                    placeholder={`选项 ${opt.label} 内容`}
                                                    className="h-8 text-xs flex-1"
                                                />
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleRemoveOption(idx)}
                                                    className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                                                >
                                                    <X className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* 配图 SVG 编辑折叠区 */}
                            <div className="space-y-2 p-3 rounded-xl border bg-muted/10">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                                        <ImageIcon className="h-3.5 w-3.5" />
                                        {t.packageImport?.figureSvg || "矢量配图 (SVG)"}
                                    </Label>
                                    <div className="flex items-center gap-1">
                                        {draft.figureSvg && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => updateDraft({ figureSvg: null, hasFigure: false })}
                                                className="h-6 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 flex items-center gap-1"
                                            >
                                                <ImageOff className="h-3.5 w-3.5" />
                                                {t.figure?.remove || "移除配图"}
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setShowSvgEditor(!showSvgEditor)}
                                            className="h-6 text-xs text-muted-foreground"
                                        >
                                            {showSvgEditor ? "收起 SVG 代码" : "展开编辑 SVG 代码"}
                                        </Button>
                                    </div>
                                </div>

                                {showSvgEditor && (
                                    <div className="space-y-2 pt-1">
                                        <Textarea
                                            value={draft.figureSvg || ""}
                                            onChange={(e) =>
                                                updateDraft({
                                                    figureSvg: e.target.value.trim() ? e.target.value : null,
                                                    hasFigure: Boolean(e.target.value.trim()),
                                                })
                                            }
                                            placeholder='<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">...</svg>'
                                            className="font-mono text-xs min-h-[90px]"
                                        />
                                        {draft.figureSvg && (
                                            <div className="p-2 border rounded-lg bg-card">
                                                <span className="text-[11px] text-muted-foreground block mb-1">配图即时预览：</span>
                                                <QuestionFigure svg={draft.figureSvg} />
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* 知识点标签管理 */}
                            <div className="space-y-2">
                                <Label className="text-xs font-semibold">
                                    {t.packageImport?.knowledgePoints || "知识点标签"}
                                </Label>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {draft.knowledgePoints.map((tag, idx) => (
                                        <Badge
                                            key={idx}
                                            variant="secondary"
                                            className="text-xs px-2 py-0.5 flex items-center gap-1"
                                        >
                                            <span>{tag}</span>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveTag(tag)}
                                                className="hover:text-destructive transition-colors"
                                            >
                                                <X className="h-3 w-3" />
                                            </button>
                                        </Badge>
                                    ))}

                                    <div className="flex items-center gap-1">
                                        <Input
                                            value={newTagInput}
                                            onChange={(e) => setNewTagInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                    e.preventDefault();
                                                    handleAddTag();
                                                }
                                            }}
                                            placeholder={t.packageImport?.addTagPlaceholder || "回车添加标签..."}
                                            className="h-7 text-xs w-36"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleAddTag}
                                            className="h-7 px-2 text-xs"
                                        >
                                            <Plus className="h-3 w-3" />
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            {/* 标准答案编辑 */}
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-answer-text" className="text-xs">
                                    {t.packageImport?.standardAnswer || "标准答案"}
                                </Label>
                                <Textarea
                                    id="edit-answer-text"
                                    value={draft.answerText}
                                    onChange={(e) => updateDraft({ answerText: e.target.value })}
                                    className="min-h-[80px] font-mono text-xs"
                                    placeholder="输入标准答案..."
                                />
                            </div>

                            {/* 思路解析编辑 */}
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-analysis-text" className="text-xs">
                                    {t.packageImport?.analysis || "思路解析"}
                                </Label>
                                <Textarea
                                    id="edit-analysis-text"
                                    value={draft.analysis}
                                    onChange={(e) => updateDraft({ analysis: e.target.value })}
                                    className="min-h-[110px] font-mono text-xs"
                                    placeholder="输入详细解题思路与解析..."
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* 底栏操作栏 */}
                <div className="px-6 py-3 border-t bg-muted/20 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
                    {/* 左侧：题号切换与当前题录入选择 */}
                    <div className="flex items-center gap-2">
                        {totalCount > 1 && (
                            <>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={currentIndex <= 0}
                                    onClick={() => handleNavigate(currentIndex - 1)}
                                    className="h-8 text-xs flex items-center gap-1"
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" />
                                    {t.packageImport?.prevQuestion || "上一题"}
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={currentIndex >= totalCount - 1}
                                    onClick={() => handleNavigate(currentIndex + 1)}
                                    className="h-8 text-xs flex items-center gap-1"
                                >
                                    {t.packageImport?.nextQuestion || "下一题"}
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </Button>
                            </>
                        )}

                        {onToggleSelect && (
                            <label className="flex items-center gap-2 text-xs cursor-pointer select-none ml-2 px-2 py-1 rounded hover:bg-muted/50">
                                <Checkbox
                                    checked={isSelected}
                                    onCheckedChange={() => onToggleSelect(currentIndex)}
                                />
                                <span>{t.packageImport?.includeInImport || "勾选录入此题到题库"}</span>
                            </label>
                        )}
                    </div>

                    {/* 右侧：保存修改与关闭 */}
                    <div className="flex items-center gap-2">
                        <Button
                            variant="default"
                            size="sm"
                            onClick={handleSave}
                            disabled={!isDirty}
                            className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5"
                        >
                            <Check className="h-3.5 w-3.5" />
                            {t.packageImport?.saveChanges || "保存修改"}
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={handleClose}
                            className="h-8 text-xs"
                        >
                            {t.packageImport?.close || "完成关闭"}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
