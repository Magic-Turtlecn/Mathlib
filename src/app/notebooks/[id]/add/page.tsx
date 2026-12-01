"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Camera, Sparkles } from "lucide-react";
import { BatchImportPanel } from "@/components/batch-import-panel";
import { CorrectionEditor } from "@/components/correction-editor";
import { ImageCropper } from "@/components/image-cropper";
import { ImportCustomTags } from "@/components/import-custom-tags";
import { ImportResultBanner } from "@/components/import-result-banner";
import { TextInputZone } from "@/components/text-input-zone";
import { UploadZone } from "@/components/upload-zone";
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

export default function AddErrorPage() {
    const params = useParams();
    const router = useRouter();
    const notebookId = params.id as string;
    const { t } = useLanguage();
    const [notebook, setNotebook] = useState<Notebook | null>(null);
    usePageTitle(t.notebooks.title, notebook?.name, t.pageTitle.addError);
    // Input mode: "image" for photo upload, "text" for manual text input
    const [inputMode, setInputMode] = useState<"image" | "text">("text");

    // 本页的题目都放入当前错题本
    const flow = useQuestionImport({
        logPrefix: '[AddErrorItem]',
        analyzeSubjectId: notebookId,
        importSubjectId: notebookId,
        textNotebook: { id: notebookId, name: notebook?.name || "" },
        fixedSubjectId: notebookId,
    });

    useEffect(() => {
        apiClient.get<Notebook>(`/api/notebooks/${notebookId}`)
            .then(data => setNotebook(data))
            .catch(err => {
                frontendLogger.error('[AddErrorItem]', 'Failed to fetch notebook', { error: err });
                router.push("/notebooks");
            });
    }, [notebookId, router]);

    const handleDirectImportPackage = async (pkg: ParsedQuestionPackage): Promise<void> => {
        if (!notebook) return;
        flow.setAnalysisStep('saving');
        await flow.saveQuestion({
            questionText: pkg.questionText,
            questionType: pkg.questionType || "solution",
            answerText: pkg.answerText,
            analysis: pkg.analysis,
            wrongAnswerText: null,
            mistakeAnalysis: null,
            mistakeStatus: "unknown",
            knowledgePoints: pkg.knowledgePoints,
            gradeSemester: pkg.gradeSemester,
            paperLevel: pkg.paperLevel,
            difficultyStars: pkg.difficultyStars,
            subjectId: notebookId,
            subjectName: notebook.name,
            originalImageUrl: "",
            hasFigure: pkg.hasFigure,
            figureSvg: pkg.figureSvg,
            options: pkg.options,
        });
        flow.setAnalysisStep('idle');
    };

    const handleDirectImportPackages = async (pkgs: ParsedQuestionPackage[]): Promise<void> => {
        if (!notebook) return;
        flow.setAnalysisStep('saving');
        let successCount = 0;
        for (const pkg of pkgs) {
            try {
                const res = await apiClient.post<{ id: string }>("/api/error-items", {
                    questionText: pkg.questionText,
                    questionType: pkg.questionType || "solution",
                    answerText: pkg.answerText,
                    analysis: pkg.analysis,
                    wrongAnswerText: null,
                    mistakeAnalysis: null,
                    mistakeStatus: "unknown",
                    knowledgePoints: pkg.knowledgePoints,
                    gradeSemester: pkg.gradeSemester,
                    paperLevel: pkg.paperLevel,
                    difficultyStars: pkg.difficultyStars,
                    subjectId: notebookId,
                    subjectName: notebook.name,
                    originalImageUrl: "",
                    hasFigure: pkg.hasFigure,
                    figureSvg: pkg.figureSvg,
                    options: pkg.options,
                });
                if (res?.id) {
                    successCount++;
                }
            } catch (err) {
                frontendLogger.error('[AddErrorItem]', 'Failed to import package item', { error: err });
            }
        }
        flow.setAnalysisStep('idle');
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
            wrongAnswerText: "",
            mistakeAnalysis: "",
            mistakeStatus: "unknown",
            knowledgePoints: pkg.knowledgePoints,
            gradeSemester: pkg.gradeSemester,
            paperLevel: pkg.paperLevel,
            difficultyStars: pkg.difficultyStars ?? null,
            subject: (pkg.subject || notebook?.name || "数学") as "数学",
            requiresImage: false,
            subjectId: notebookId,
            hasFigure: pkg.hasFigure,
            figureSvg: pkg.figureSvg,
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
                <PageHeader
                    backHref={`/notebooks/${notebookId}`}
                    title={t.app.addError}
                    description={notebook.name}
                />

                {flow.step === "upload" && (
                    <div className="space-y-4">
                        <SegmentedControl
                            options={[
                                { value: "image" as const, icon: Camera, label: t.app?.uploadImage || "Take Photo" },
                                { value: "text" as const, icon: Sparkles, label: t.app?.manualInput || "Manual Input" },
                            ]}
                            value={inputMode}
                            onChange={setInputMode}
                        />

                        {flow.lastImported && (
                            <ImportResultBanner imported={flow.lastImported} onDismiss={flow.dismissImported} />
                        )}

                        {flow.batchBlobs ? (
                            <BatchImportPanel
                                blobs={flow.batchBlobs}
                                subjectId={notebookId}
                                timeout={flow.aiTimeout}
                                customTags={flow.customTags}
                                onClose={flow.closeBatch}
                            />
                        ) : inputMode === "image" ? (
                            <div className="space-y-4">
                                <UploadZone onImageSelect={flow.selectImage} isAnalyzing={flow.isBusy} />
                                <ImportCustomTags
                                    value={flow.customTags}
                                    onChange={flow.setCustomTags}
                                    notebookName={notebook.name}
                                />
                            </div>
                        ) : (
                            <TextInputZone
                                onSubmit={flow.submitText}
                                onDirectImportPackage={handleDirectImportPackage}
                                onDirectImportPackages={handleDirectImportPackages}
                                onReviewPackage={handleReviewPackage}
                                isAnalyzing={flow.isBusy}
                                defaultNotebookName={notebook.name}
                                customTags={flow.customTags}
                                onCustomTagsChange={flow.setCustomTags}
                            />
                        )}
                    </div>
                )}

                {flow.step === "review" && flow.parsedData && (
                    <CorrectionEditor
                        initialData={flow.parsedData}
                        imagePreview={flow.currentImage}
                        onSave={flow.saveReviewed}
                        onCancel={flow.cancelReview}
                        initialSubjectId={notebookId}
                        aiTimeout={flow.aiTimeout}
                    />
                )}
            </div>

            <ImageCropper
                imageSrc={flow.croppingImage || ""}
                open={flow.isCropperOpen}
                onClose={flow.closeCropper}
                onCropComplete={flow.cropComplete}
                onMultiCropComplete={flow.startBatch}
            />
        </main>
    );
}
