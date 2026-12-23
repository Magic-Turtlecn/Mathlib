"use client";

import { useState, useEffect } from "react";
import { ImageOff, Loader2, Save, Shapes } from "lucide-react";
import { MetaFields } from "@/components/correction-editor/meta-fields";
import { PreviewPanel } from "@/components/correction-editor/preview-panel";
import { FigureEditorDialog } from "@/components/geogebra-editor/figure-editor-dialog";
import { MarkdownEditor } from "@/components/markdown-editor";
import { TagInput } from "@/components/tag-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";
import { scaleFigureSpec } from "@/lib/figure-spec";
import { getSvgDisplayInfo } from "@/lib/figure-svg";
import { calculateGrade } from "@/lib/grade-calculator";
import { inferSubjectFromName } from "@/lib/knowledge-tags";
import { getDefaultPaperLevel } from "@/lib/paper-level";
import type { CorrectionDraft } from "@/components/correction-editor/types";
import type { Notebook, UserProfile } from "@/types/api";

interface CorrectionEditorProps {
    initialData: CorrectionDraft;
    onSave: (data: CorrectionDraft) => Promise<void>;
    onCancel: () => void;
    imagePreview?: string | null;
    initialSubjectId?: string;
}

/** 导入题包后的校对页：左侧编辑，右侧预览，确认后保存到题库 */
export function CorrectionEditor({ initialData, onSave, onCancel, imagePreview, initialSubjectId }: CorrectionEditorProps) {
    const { timeZone } = useTimeZone();
    const { t, language } = useLanguage();
    const [data, setData] = useState<CorrectionDraft>({
        ...initialData,
        subjectId: initialSubjectId,
        gradeSemester: initialData.gradeSemester || "",
    });
    const update = (fields: Partial<CorrectionDraft>) => setData((prev) => ({ ...prev, ...fields }));
    const paperLevel = data.paperLevel ?? getDefaultPaperLevel(data.difficultyStars) ?? "a";
    const [isSaving, setIsSaving] = useState(false);
    const [figureEditorOpen, setFigureEditorOpen] = useState(false);
    const [educationStage, setEducationStage] = useState<string | undefined>(undefined);
    const [notebooks, setNotebooks] = useState<Notebook[]>([]);

    useEffect(() => {
        apiClient.get<Notebook[]>("/api/notebooks")
            .then(setNotebooks)
            .catch((err) => frontendLogger.error("[CorrectionEditor]", "Failed to fetch notebooks", { error: err }));

        apiClient.get<UserProfile>("/api/user")
            .then((user) => {
                if (user && user.educationStage && user.enrollmentYear) {
                    const grade = calculateGrade(user.educationStage, user.enrollmentYear, new Date(), language, timeZone);
                    setData((prev) => ({ ...prev, gradeSemester: prev.gradeSemester || grade }));
                    setEducationStage(user.educationStage);
                }
            })
            .catch((err) => frontendLogger.error("[CorrectionEditor]", "Failed to fetch user info", { error: err }));
    }, [language, timeZone]);

    const handleSave = async () => {
        if (isSaving) return;
        setIsSaving(true);
        try {
            const subjectId = data.subjectId || (notebooks.length > 0 ? notebooks[0].id : undefined);
            await onSave({ ...data, subjectId, paperLevel });
        } finally {
            setIsSaving(false);
        }
    };

    const markdownPlaceholder = t.editor.placeholder || "支持 Markdown 和 LaTeX 公式...";
    const tagSubject = inferSubjectFromName(notebooks.find((n) => n.id === data.subjectId)?.name || null) || inferSubjectFromName(data.subject || null) || "math";

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold">{t.editor.title}</h2>
                <div className="flex gap-2">
                    <Button variant="outline" onClick={onCancel}>{t.editor.cancel}</Button>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        {isSaving ? (t.common?.pleaseWait || "请稍候...") : t.editor.save}
                    </Button>
                </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-6">
                    {imagePreview && (
                        <Card>
                            <CardContent className="p-4">
                                <img src={imagePreview} alt="Original" className="w-full rounded-md" />
                            </CardContent>
                        </Card>
                    )}

                    <MetaFields data={data} paperLevel={paperLevel} onChange={update} />

                    <div className="space-y-2">
                        <Label>{t.editor.question}</Label>
                        <MarkdownEditor value={data.questionText} onChange={(questionText) => update({ questionText })} className="min-h-[150px] font-mono text-sm" placeholder={markdownPlaceholder} />
                    </div>

                    <div className="space-y-2">
                        <Label>{t.editor.tags}</Label>
                        <TagInput
                            value={data.knowledgePoints}
                            onChange={(knowledgePoints) => update({ knowledgePoints })}
                            placeholder={t.editor.tagsPlaceholder || "输入知识点标签..."}
                            enterHint={t.editor.createTagHint}
                            subject={tagSubject}
                            gradeStage={educationStage}
                        />
                        <p className="text-xs text-muted-foreground">{t.editor.tagsHint || "输入关键词即可联想匹配知识点"}</p>
                    </div>

                    <div className="space-y-2">
                        <Label>{t.editor.answer}</Label>
                        <MarkdownEditor value={data.answerText} onChange={(answerText) => update({ answerText })} className="min-h-[100px] font-mono text-sm" placeholder={markdownPlaceholder} />
                    </div>

                    <div className="space-y-2">
                        <Label>{t.editor.analysis}</Label>
                        <MarkdownEditor value={data.analysis} onChange={(analysis) => update({ analysis })} className="min-h-[200px] font-mono text-sm" placeholder={markdownPlaceholder} />
                    </div>
                </div>

                <PreviewPanel
                    data={data}
                    onScaleSvg={(nextSvg) => {
                        const prevInfo = getSvgDisplayInfo(data.figureSvg);
                        const nextInfo = getSvgDisplayInfo(nextSvg);
                        const ratio = prevInfo && nextInfo && prevInfo.width > 0 ? nextInfo.width / prevInfo.width : 1;
                        update({
                            figureSvg: nextSvg,
                            figureSpec: data.figureSpec && Math.abs(ratio - 1) > 0.01 ? scaleFigureSpec(data.figureSpec, ratio) : data.figureSpec,
                            hasFigure: Boolean(nextSvg),
                        });
                    }}
                    questionActions={
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => setFigureEditorOpen(true)} className="flex items-center gap-1.5">
                                <Shapes className="h-4 w-4" />
                                {data.figureSvg ? (t.figure?.edit || "编辑图结构") : (t.figure?.draw || "绘制平面图")}
                            </Button>
                            {data.figureSvg && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => update({ figureSpec: null, figureSvg: null, figureGgb: null, hasFigure: false })}
                                    className="flex items-center gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                                >
                                    <ImageOff className="h-4 w-4" />
                                    {t.figure?.remove || "移除配图"}
                                </Button>
                            )}
                        </div>
                    }
                />
            </div>

            {figureEditorOpen && (
                <FigureEditorDialog
                    open={figureEditorOpen}
                    onOpenChange={setFigureEditorOpen}
                    initialGgb={data.figureGgb}
                    initialSvg={data.figureSvg}
                    initialCommands={data.geogebraCommands}
                    onSave={({ figureSvg, figureGgb }) => {
                        update({ figureSpec: null, figureSvg, figureGgb, hasFigure: Boolean(figureSvg) });
                    }}
                />
            )}
        </div>
    );
}
