"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { PenLine, Sparkles } from "lucide-react";
import { CorrectionEditor } from "@/components/correction-editor";
import { DirectTextEditor } from "@/components/direct-text-editor";
import { TextInputZone } from "@/components/text-input-zone";
import { PageHeader } from "@/components/ui/page-header";
import { ProgressFeedback } from "@/components/ui/progress-feedback";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { usePageTitle } from "@/lib/page-title";
import { useQuestionImport } from "@/lib/use-question-import";
import type { ParsedQuestionPackage } from "@/lib/question-package-parser";
import type { Notebook } from "@/types/api";

interface DirectEntry {
    questionText: string;
    answerText: string;
    analysis: string;
    knowledgePoints: string[];
    subjectId: string;
    gradeSemester?: string;
    paperLevel?: string;
}

export default function AddErrorPage() {
    const params = useParams();
    const router = useRouter();
    const notebookId = params.id as string;
    const { t } = useLanguage();
    const [notebook, setNotebook] = useState<Notebook | null>(null);
    usePageTitle(t.notebooks.title, notebook?.name, t.pageTitle.addError);
    const [inputMode, setInputMode] = useState<"text" | "direct">("text");

    const flow = useQuestionImport({ logPrefix: "[AddErrorItem]", fixedSubjectId: notebookId });

    useEffect(() => {
        apiClient.get<Notebook>(`/api/notebooks/${notebookId}`)
            .then((data) => setNotebook(data))
            .catch((err) => {
                frontendLogger.error("[AddErrorItem]", "Failed to fetch notebook", { error: err });
                router.push("/notebooks");
            });
    }, [notebookId, router]);

    const toPayload = (pkg: ParsedQuestionPackage) => ({
        questionText: pkg.questionText,
        questionType: pkg.questionType || "solution",
        answerText: pkg.answerText,
        analysis: pkg.analysis,
        knowledgePoints: pkg.knowledgePoints,
        gradeSemester: pkg.gradeSemester,
        paperLevel: pkg.paperLevel,
        difficultyStars: pkg.difficultyStars,
        subjectId: notebookId,
        subjectName: notebook?.name,
        originalImageUrl: "",
        hasFigure: pkg.hasFigure,
        figureSvg: pkg.figureSvg,
        figureGgb: pkg.figureGgb ?? null,
        geogebraCommands: pkg.geogebraCommands ?? undefined,
        options: pkg.options,
    });

    const handleDirectSave = async (data: DirectEntry): Promise<void> => {
        if (!notebook) return;
        flow.setAnalysisStep("saving");
        await flow.saveQuestion({
            ...data,
            subjectId: notebookId,
            subjectName: notebook.name,
            originalImageUrl: "",
        });
        flow.setAnalysisStep("idle");
    };

    const handleDirectImportPackage = async (pkg: ParsedQuestionPackage): Promise<void> => {
        if (!notebook) return;
        flow.setAnalysisStep("saving");
        await flow.saveQuestion(toPayload(pkg));
        flow.setAnalysisStep("idle");
    };

    const handleDirectImportPackages = async (pkgs: ParsedQuestionPackage[]): Promise<void> => {
        if (!notebook) return;
        flow.setAnalysisStep("saving");
        let successCount = 0;
        for (const pkg of pkgs) {
            try {
                const res = await apiClient.post<{ id: string }>("/api/error-items", toPayload(pkg));
                if (res?.id) successCount++;
            } catch (err) {
                frontendLogger.error("[AddErrorItem]", "Failed to import package item", { error: err });
            }
        }
        flow.setAnalysisStep("idle");
        if (successCount > 0) {
            toast.success(`成功一键录入 ${successCount} 道题目到 ${notebook.name}！`);
        } else {
            toast.error("题目批量录入失败，请重试");
        }
    };

    const handleReviewPackage = (pkg: ParsedQuestionPackage): void => {
        flow.loadParsedData({
            questionText: pkg.questionText,
            questionType: pkg.questionType || "solution",
            answerText: pkg.answerText,
            analysis: pkg.analysis,
            knowledgePoints: pkg.knowledgePoints,
            gradeSemester: pkg.gradeSemester,
            paperLevel: pkg.paperLevel,
            difficultyStars: pkg.difficultyStars ?? null,
            subject: (pkg.subject || notebook?.name || "数学") as "数学",
            requiresImage: false,
            subjectId: notebookId,
            hasFigure: pkg.hasFigure,
            figureSpec: pkg.figureSpec ?? null,
            figureSvg: pkg.figureSvg,
            figureGgb: pkg.figureGgb ?? null,
            geogebraCommands: pkg.geogebraCommands ?? undefined,
            options: pkg.options ?? undefined,
        });
    };

    if (!notebook) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <p className="text-muted-foreground">{t.common.loading}</p>
            </div>
        );
    }

    return (
        <main className="min-h-screen">
            <ProgressFeedback status={flow.analysisStep} />

            <div className={`mx-auto space-y-6 px-4 py-6 md:px-8 md:py-8 ${flow.step === "review" ? "max-w-6xl" : "max-w-4xl"}`}>
                <PageHeader backHref={`/notebooks/${notebookId}`} title={t.app.addError} description={notebook.name} />

                {flow.step === "upload" && (
                    <div className="space-y-4">
                        <SegmentedControl
                            options={[
                                { value: "text" as const, icon: Sparkles, label: t.app?.manualInput || "题包导入" },
                                { value: "direct" as const, icon: PenLine, label: t.app?.directInput || "直接录入" },
                            ]}
                            value={inputMode}
                            onChange={setInputMode}
                        />

                        {inputMode === "text" ? (
                            <TextInputZone
                                onDirectImportPackage={handleDirectImportPackage}
                                onDirectImportPackages={handleDirectImportPackages}
                                onReviewPackage={handleReviewPackage}
                                isAnalyzing={flow.isBusy}
                                defaultNotebookName={notebook.name}
                                customTags={flow.customTags}
                                onCustomTagsChange={flow.setCustomTags}
                            />
                        ) : (
                            <DirectTextEditor
                                onSubmit={handleDirectSave}
                                defaultNotebookId={notebookId}
                                defaultNotebookName={notebook.name}
                                isSaving={flow.analysisStep === "saving"}
                            />
                        )}
                    </div>
                )}

                {flow.step === "review" && flow.parsedData && (
                    <CorrectionEditor
                        initialData={flow.parsedData}
                        onSave={flow.saveReviewed}
                        onCancel={flow.cancelReview}
                        initialSubjectId={notebookId}
                    />
                )}
            </div>
        </main>
    );
}
