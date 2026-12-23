"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Save, Loader2, Eye, Edit3, PenLine, RotateCcw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { FormulaEditor } from "@/components/formula-editor";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { TagInput } from "@/components/tag-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { inferSubjectFromName } from "@/lib/knowledge-tags";
import { isCursorInsideMath } from "@/lib/latex-to-svg-text";

interface DirectTextEditorProps {
    onSubmit: (data: {
        questionText: string;
        answerText: string;
        analysis: string;
        knowledgePoints: string[];
        subjectId: string;
        gradeSemester?: string;
        paperLevel?: string;
    }) => Promise<void>;
    defaultNotebookId?: string;
    defaultNotebookName?: string;
    isSaving: boolean;
}

export function DirectTextEditor({ onSubmit, defaultNotebookId, defaultNotebookName, isSaving }: DirectTextEditorProps) {
    const { t } = useLanguage();
    const [previewField, setPreviewField] = useState<string | null>(null);

    const [questionText, setQuestionText] = useState("");
    const [answerText, setAnswerText] = useState("");
    const [analysis, setAnalysis] = useState("");
    const [knowledgePoints, setKnowledgePoints] = useState<string[]>([]);
    const [gradeSemester, setGradeSemester] = useState("");
    const [paperLevel, setPaperLevel] = useState("a");

    const handleSubmit = async () => {
        if (!questionText.trim()) return;
        await onSubmit({
            questionText: questionText.trim(),
            answerText: answerText.trim(),
            analysis: analysis.trim(),
            knowledgePoints,
            subjectId: defaultNotebookId || "",
            gradeSemester: gradeSemester || undefined,
            paperLevel,
        });
    };

    const handleReset = () => {
        setQuestionText("");
        setAnswerText("");
        setAnalysis("");
        setKnowledgePoints([]);
        setGradeSemester("");
        setPaperLevel("a");
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            if (questionText.trim() && !isSaving) {
                handleSubmit();
            }
        }
    };

    const fields = [
        {
            key: "question",
            label: t.editor?.question || "题目",
            value: questionText,
            setter: setQuestionText,
            placeholder: t.directEntry?.questionPlaceholder || "输入题目内容（支持 Markdown 和 LaTeX）...",
            minHeight: "min-h-[180px]",
            required: true,
        },
        {
            key: "answer",
            label: t.editor?.answer || "答案",
            value: answerText,
            setter: setAnswerText,
            placeholder: t.directEntry?.answerPlaceholder || "输入参考答案...",
            minHeight: "min-h-[120px]",
        },
        {
            key: "analysis",
            label: t.editor?.analysis || "解析",
            value: analysis,
            setter: setAnalysis,
            placeholder: t.directEntry?.analysisPlaceholder || "输入解题过程与解析...",
            minHeight: "min-h-[150px]",
        },
    ];

    return (
        <Card className="rounded-2xl">
            <CardContent className="p-6 space-y-5">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-muted-foreground">
                        <PenLine className="h-5 w-5" />
                        <span className="text-sm font-medium">{t.directEntry?.title || "手动直接录题"}</span>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleReset}
                        disabled={isSaving}
                        className="text-muted-foreground hover:text-destructive"
                    >
                        <RotateCcw className="h-4 w-4 mr-1" />
                        {t.directEntry?.reset || "清空"}
                    </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label>{t.editor?.gradeSemester || "年级学期"}</Label>
                        <input
                            type="text"
                            value={gradeSemester}
                            onChange={(e) => setGradeSemester(e.target.value)}
                            placeholder={t.directEntry?.gradeSemesterPlaceholder || "例如：七年级上"}
                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>{t.editor?.paperLevel || "卷别"}</Label>
                        <Select value={paperLevel} onValueChange={setPaperLevel}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="a">{t.editor?.paperLevels?.a || "A 卷"}</SelectItem>
                                <SelectItem value="b">{t.editor?.paperLevels?.b || "B 卷"}</SelectItem>
                                <SelectItem value="other">{t.editor?.paperLevels?.other || "其他"}</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {fields.map((field) => (
                    <div key={field.key} className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label className="text-sm font-medium">
                                {field.label}
                                {field.required && <span className="text-destructive ml-1">*</span>}
                            </Label>
                            <Button
                                variant="ghost"
                                size="sm"
                                type="button"
                                onClick={() => setPreviewField(previewField === field.key ? null : field.key)}
                                className="h-7 px-2 text-xs text-muted-foreground"
                            >
                                {previewField === field.key ? (
                                    <><Edit3 className="h-3.5 w-3.5 mr-1" />{t.directEntry?.edit || "编辑"}</>
                                ) : (
                                    <><Eye className="h-3.5 w-3.5 mr-1" />{t.directEntry?.preview || "预览"}</>
                                )}
                            </Button>
                        </div>

                        {previewField === field.key ? (
                            <div className={`p-4 rounded-md border bg-muted/30 ${field.minHeight}`}>
                                {field.value ? (
                                    <MarkdownRenderer content={field.value} />
                                ) : (
                                    <span className="text-sm text-muted-foreground italic">{t.directEntry?.noContent || "暂无内容"}</span>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-1.5">
                                <FormulaEditor
                                    mode="latex"
                                    onInsert={(snippet) => {
                                        const wrapped =
                                            snippet.startsWith("$") || isCursorInsideMath(field.value, field.value.length)
                                                ? snippet
                                                : `$${snippet.trim()}$`;
                                        field.setter(field.value + wrapped);
                                    }}
                                />
                                <Textarea
                                    value={field.value}
                                    onChange={(e) => field.setter(e.target.value)}
                                    onKeyDown={handleKeyDown}
                                    placeholder={field.placeholder}
                                    className={`font-mono text-sm resize-y ${field.minHeight}`}
                                />
                            </div>
                        )}
                    </div>
                ))}

                <div className="space-y-2">
                    <Label>{t.editor?.tags || "知识点标签"}</Label>
                    <TagInput
                        value={knowledgePoints}
                        onChange={setKnowledgePoints}
                        placeholder={t.editor?.tagsPlaceholder || "输入知识点，按回车添加..."}
                        enterHint={t.editor?.createTagHint}
                        addButtonLabel={t.importFlow?.addCustomTag || "添加"}
                        subject={inferSubjectFromName(defaultNotebookName || null) || "math"}
                    />
                    <p className="text-xs text-muted-foreground">{t.editor?.tagsHint || "输入关键词即可联想匹配标准知识点"}</p>
                </div>

                <div className="flex flex-col items-center gap-2 pt-2">
                    <Button
                        onClick={handleSubmit}
                        disabled={!questionText.trim() || isSaving}
                        className="w-full bg-gradient-to-r from-indigo-600 to-violet-500 hover:from-indigo-700 hover:to-violet-600 text-white font-medium"
                        size="lg"
                    >
                        {isSaving ? (
                            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t.directEntry?.saving || "正在保存..."}</>
                        ) : (
                            <><Save className="mr-2 h-4 w-4" />{t.directEntry?.save || "保存到题库"}</>
                        )}
                    </Button>
                    <p className="text-xs text-muted-foreground text-center">{t.directEntry?.hint || "按 Ctrl+Enter 快速保存"}</p>
                </div>
            </CardContent>
        </Card>
    );
}
