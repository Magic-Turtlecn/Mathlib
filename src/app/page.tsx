"use client";

import { useState, Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Camera, PenLine, Sparkles } from "lucide-react";
import { BatchImportPanel } from "@/components/batch-import-panel";
import { CorrectionEditor } from "@/components/correction-editor";
import { DirectTextEditor } from "@/components/direct-text-editor";
import { HomeHero } from "@/components/home-hero";
import { ImageCropper } from "@/components/image-cropper";
import { ImportCustomTags } from "@/components/import-custom-tags";
import { ImportResultBanner } from "@/components/import-result-banner";
import { TextInputZone } from "@/components/text-input-zone";
import { UploadZone } from "@/components/upload-zone";
import { PageLoading } from "@/components/ui/page-loading";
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

/** 直接录入（不经 AI）提交的内容 */
interface DirectEntry {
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
}

function HomeContent() {
    const { t } = useLanguage();
    usePageTitle(t.pageTitle.home);
    const searchParams = useSearchParams();
    const initialNotebookId = searchParams.get("notebook");
    const [notebooks, setNotebooks] = useState<Notebook[]>([]);
    const [autoSelectedNotebookId, setAutoSelectedNotebookId] = useState<string | null>(null);
    // Input mode: "image" for photo upload, "text" for AI solve, "direct" for manual entry
    const [inputMode, setInputMode] = useState<"image" | "text" | "direct">("text");

    const targetNotebookId = initialNotebookId || autoSelectedNotebookId;
    const targetNotebook = targetNotebookId ? notebooks.find(n => n.id === targetNotebookId) : undefined;

    const flow = useQuestionImport({
        logPrefix: '[Home]',
        analyzeSubjectId: targetNotebookId,
        importSubjectId: initialNotebookId,
        textNotebook: targetNotebook && { id: targetNotebook.id, name: targetNotebook.name },
        onParsed: (data) => {
            const matched = data.subject && notebooks.find(n => n.name.includes(data.subject!) || data.subject!.includes(n.name));
            if (matched) setAutoSelectedNotebookId(matched.id);
        },
    });

    useEffect(() => {
        // Fetch notebooks for total count and subject resolution
        apiClient.get<Notebook[]>("/api/notebooks")
            .then(data => setNotebooks(data))
            .catch(err => frontendLogger.error('[Home]', 'Failed to fetch notebooks', { error: err }));
    }, []);

    const handleDirectSave = async (data: DirectEntry): Promise<void> => {
        flow.setAnalysisStep('saving');
        await flow.saveQuestion({
            ...data,
            subjectName: targetNotebook?.name || "数学",
            wrongAnswerText: data.wrongAnswerText || null,
            mistakeAnalysis: data.mistakeAnalysis || null,
            mistakeStatus: data.mistakeStatus || "unknown",
            originalImageUrl: "",
        });
        flow.setAnalysisStep('idle');
    };

    const handleDirectImportPackage = async (pkg: ParsedQuestionPackage): Promise<void> => {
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
            subjectId: targetNotebookId || undefined,
            subjectName: pkg.subject || targetNotebook?.name,
            originalImageUrl: "",
            hasFigure: pkg.hasFigure,
            figureSvg: pkg.figureSvg,
            options: pkg.options,
        });
        flow.setAnalysisStep('idle');
    };

    const handleDirectImportPackages = async (pkgs: ParsedQuestionPackage[]): Promise<void> => {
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
                    subjectId: targetNotebookId || undefined,
                    subjectName: pkg.subject || targetNotebook?.name,
                    originalImageUrl: "",
                    hasFigure: pkg.hasFigure,
                    figureSvg: pkg.figureSvg,
                    options: pkg.options,
                });
                if (res?.id) {
                    successCount++;
                }
            } catch (err) {
                frontendLogger.error('[Home]', 'Failed to import package item', { error: err });
            }
        }
        flow.setAnalysisStep('idle');
        if (successCount > 0) {
            toast.success(`成功一键录入 ${successCount} 道题目！已自动匹配知识树与年级。`);
            apiClient.get<Notebook[]>("/api/notebooks")
                .then(data => setNotebooks(data))
                .catch(() => {});
        } else {
            toast.error("题目批量录入失败，请重试");
        }
    };

    const handleImportSingleFromPreview = async (pkg: ParsedQuestionPackage): Promise<boolean> => {
        flow.setAnalysisStep('saving');
        try {
            const res = await apiClient.post<{ id: string; duplicate?: boolean }>("/api/error-items", {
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
                subjectId: targetNotebookId || undefined,
                subjectName: pkg.subject || targetNotebook?.name,
                originalImageUrl: "",
                hasFigure: pkg.hasFigure,
                figureSvg: pkg.figureSvg,
                options: pkg.options,
            });
            if (res?.id) {
                toast.success(res.duplicate ? t.importFlow.duplicate : (t.common.messages.saveSuccess || "已成功录入题库！"));
                apiClient.get<Notebook[]>("/api/notebooks")
                    .then(data => setNotebooks(data))
                    .catch(() => {});
                return true;
            }
            toast.error("录入题库失败，请重试");
            return false;
        } catch (err) {
            frontendLogger.error('[Home]', 'Failed to import single package from preview', { error: err });
            toast.error("录入题库失败，请重试");
            return false;
        } finally {
            flow.setAnalysisStep('idle');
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
            subject: (pkg.subject || "数学") as "数学",
            requiresImage: false,
            subjectId: targetNotebookId || undefined,
            hasFigure: pkg.hasFigure,
            figureSpec: pkg.figureSpec ?? null,
            figureSvg: pkg.figureSvg,
            options: pkg.options ?? undefined,
        });
    };

    const totalItems = notebooks.reduce((sum, n) => sum + (n._count?.errorItems || 0), 0);
    const inputModes = [
        { value: "image" as const, icon: Camera, label: t.app?.uploadImage || "Take Photo" },
        { value: "text" as const, icon: Sparkles, label: t.app?.manualInput || "Manual Input" },
        { value: "direct" as const, icon: PenLine, label: t.app?.directInput || "Manual Entry" },
    ];

    return (
        <main className="min-h-screen">
            <ProgressFeedback status={flow.analysisStep} />

            <div className={`mx-auto space-y-6 px-4 py-6 md:px-8 md:py-8 ${flow.step === "review" ? "max-w-6xl" : "max-w-4xl"}`}>
                {flow.step === "upload" && (
                    <>
                        <HomeHero
                            itemCount={totalItems}
                            targetNotebook={initialNotebookId ? targetNotebook?.name : undefined}
                        />

                        <div className="space-y-4">
                            <SegmentedControl options={inputModes} value={inputMode} onChange={setInputMode} />

                            {flow.lastImported && (
                                <ImportResultBanner imported={flow.lastImported} onDismiss={flow.dismissImported} />
                            )}

                            {flow.batchBlobs ? (
                                <BatchImportPanel
                                    blobs={flow.batchBlobs}
                                    subjectId={initialNotebookId}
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
                                        notebookName={targetNotebook?.name}
                                    />
                                </div>
                            ) : inputMode === "text" ? (
                                <TextInputZone
                                    onSubmit={flow.submitText}
                                    onDirectImportPackage={handleDirectImportPackage}
                                    onDirectImportPackages={handleDirectImportPackages}
                                    onImportSingleFromPreview={handleImportSingleFromPreview}
                                    onReviewPackage={handleReviewPackage}
                                    isAnalyzing={flow.isBusy}
                                    defaultNotebookName={targetNotebook?.name}
                                    customTags={flow.customTags}
                                    onCustomTagsChange={flow.setCustomTags}
                                />
                            ) : (
                                <DirectTextEditor
                                    onSubmit={handleDirectSave}
                                    defaultNotebookId={targetNotebookId || undefined}
                                    defaultNotebookName={targetNotebook?.name}
                                    isSaving={flow.analysisStep === 'saving'}
                                />
                            )}
                        </div>
                    </>
                )}

                {flow.croppingImage && (
                    <ImageCropper
                        imageSrc={flow.croppingImage}
                        open={flow.isCropperOpen}
                        onClose={flow.closeCropper}
                        onCropComplete={flow.cropComplete}
                        onMultiCropComplete={flow.startBatch}
                    />
                )}

                {flow.step === "review" && flow.parsedData && (
                    <CorrectionEditor
                        initialData={flow.parsedData}
                        onSave={flow.saveReviewed}
                        onCancel={flow.cancelReview}
                        imagePreview={flow.currentImage}
                        initialSubjectId={targetNotebookId || undefined}
                        aiTimeout={flow.aiTimeout}
                    />
                )}
            </div>
        </main>
    );
}

export default function Home() {
    return (
        <Suspense fallback={<PageLoading />}>
            <HomeContent />
        </Suspense>
    );
}
