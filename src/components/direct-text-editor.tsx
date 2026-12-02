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
        wrongAnswerText: string;
        mistakeAnalysis: string;
        mistakeStatus: string;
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
            wrongAnswerText: "",
            mistakeAnalysis: "",
            mistakeStatus: "unknown",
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
            label: t.editor?.question || "Question Text",
            value: questionText,
            setter: setQuestionText,
            placeholder: t.directEntry?.questionPlaceholder || "Input question content...",
            minHeight: "min-h-[180px]",
            required: true,
        },
        {
            key: "answer",
            label: t.editor?.answer || "Answer",
            value: answerText,
            setter: setAnswerText,
            placeholder: t.directEntry?.answerPlaceholder || "Input answer...",
            minHeight: "min-h-[120px]",
        },
        {
            key: "analysis",
            label: t.editor?.analysis || "Analysis / Explanation",
            value: analysis,
            setter: setAnalysis,
            placeholder: t.directEntry?.analysisPlaceholder || "Input analysis...",
            minHeight: "min-h-[150px]",
        },
    ];

    return (
        <Card className="rounded-2xl">
            <CardContent className="p-6 space-y-5">
                {/* Header */}
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-muted-foreground">
                        <PenLine className="h-5 w-5" />
                        <span className="text-sm font-medium">
                            {t.directEntry?.title || "Direct Entry"}
                        </span>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleReset}
                        disabled={isSaving}
                        className="text-muted-foreground hover:text-destructive"
                    >
                        <RotateCcw className="h-4 w-4 mr-1" />
                        {t.directEntry?.reset || "Reset"}
                    </Button>
                </div>

                {/* Grade & Paper Level Selection */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label>{t.editor?.gradeSemester || "Grade/Semester"}</Label>
                        <input
                            type="text"
                            value={gradeSemester}
                            onChange={(e) => setGradeSemester(e.target.value)}
                            placeholder={t.directEntry?.gradeSemesterPlaceholder || "e.g. 七年级上"}
                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>{t.editor?.paperLevel || "Paper Level"}</Label>
                        <Select
                            value={paperLevel}
                            onValueChange={setPaperLevel}
                        >
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="a">{t.editor?.paperLevels?.a || "Paper A"}</SelectItem>
                                <SelectItem value="b">{t.editor?.paperLevels?.b || "Paper B"}</SelectItem>
                                <SelectItem value="other">{t.editor?.paperLevels?.other || "Other"}</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {/* Question / Answer / Analysis Fields */}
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
                                onClick={() =>
                                    setPreviewField(previewField === field.key ? null : field.key)
                                }
                                className="h-7 px-2 text-xs text-muted-foreground"
                            >
                                {previewField === field.key ? (
                                    <>
                                        <Edit3 className="h-3.5 w-3.5 mr-1" />
                                        {t.directEntry?.edit || "Edit"}
                                    </>
                                ) : (
                                    <>
                                        <Eye className="h-3.5 w-3.5 mr-1" />
                                        {t.directEntry?.preview || "Preview"}
                                    </>
                                )}
                            </Button>
                        </div>

                        {previewField === field.key ? (
                            <div className={`p-4 rounded-md border bg-muted/30 ${field.minHeight}`}>
                                {field.value ? (
                                    <MarkdownRenderer content={field.value} />
                                ) : (
                                    <span className="text-sm text-muted-foreground italic">
                                        {t.directEntry?.noContent || "No content"}
                                    </span>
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

                {/* Knowledge Tags */}
                <div className="space-y-2">
                    <Label>{t.editor?.tags || "Knowledge Points (Press Enter to add)"}</Label>
                    <TagInput
                        value={knowledgePoints}
                        onChange={setKnowledgePoints}
                        placeholder={t.editor?.tagsPlaceholder || "Enter knowledge tags, select from suggestions..."}
                        enterHint={t.editor?.createTagHint}
                        addButtonLabel={t.importFlow?.addCustomTag || "添加"}
                        subject={inferSubjectFromName(defaultNotebookName || null) || "math"}
                    />
                    <p className="text-xs text-muted-foreground">
                        {t.editor?.tagsHint || "💡 Tag suggestions will appear as you type"}
                    </p>
                </div>

                {/* Submit Button */}
                <div className="flex flex-col items-center gap-2 pt-2">
                    <Button
                        onClick={handleSubmit}
                        disabled={!questionText.trim() || isSaving}
                        className="w-full bg-gradient-to-r from-indigo-600 to-violet-500 hover:from-indigo-700 hover:to-violet-600 text-white font-medium"
                        size="lg"
                    >
                        {isSaving ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                {t.directEntry?.saving || "Saving..."}
                            </>
                        ) : (
                            <>
                                <Save className="mr-2 h-4 w-4" />
                                {t.directEntry?.save || "Save"}
                            </>
                        )}
                    </Button>
                    <p className="text-xs text-muted-foreground text-center">
                        {t.directEntry?.hint || "Ctrl+Enter to save quickly"}
                    </p>
                </div>
            </CardContent>
        </Card>
    );
}
