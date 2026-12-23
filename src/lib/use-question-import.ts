"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ProgressStatus } from "@/components/ui/progress-feedback";
import { useLanguage } from "@/contexts/LanguageContext";
import type { ParsedQuestion } from "@/lib/question-schema";
import type { FigureSpec } from "@/lib/figure-spec";
import { apiClient } from "@/lib/api-client";
import { getApiErrorMessage, getErrorMessage } from "@/lib/error-message";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";

export type ReviewedQuestion = ParsedQuestion & {
    subjectId?: string;
    gradeSemester?: string;
    paperLevel?: string;
    geogebraCommands?: string;
    figureSpec?: FigureSpec | null;
    figureGgb?: string | null;
};

interface QuestionImportOptions {
    logPrefix: string;
    fixedSubjectId?: string;
}

/** 题目录入保存与全屏校对状态管理 */
export function useQuestionImport({ logPrefix, fixedSubjectId }: QuestionImportOptions) {
    const { t } = useLanguage();
    const router = useRouter();
    const [step, setStep] = useState<"upload" | "review">("upload");
    const [analysisStep, setAnalysisStep] = useState<ProgressStatus>("idle");
    const [parsedData, setParsedData] = useState<ReviewedQuestion | null>(null);
    const [customTags, setCustomTags] = useState<string[]>([]);

    const saveQuestion = async (payload: Record<string, unknown> & { subjectId?: string | null }) => {
        try {
            const result = await apiClient.post<{ id: string; duplicate?: boolean }>("/api/error-items", payload);
            toast.success(result.duplicate ? t.importFlow.duplicate : t.common.messages.saveSuccess);
            if (result.duplicate) {
                router.push(`/error-items/${result.id}`);
            } else if (payload.subjectId) {
                router.push(`/notebooks/${payload.subjectId}`);
            }
            return true;
        } catch (error) {
            frontendLogger.error(logPrefix, "Save failed", { errorMessage: getApiErrorMessage(error) ?? getErrorMessage(error) });
            toast.error(t.common?.messages?.saveFailed || "保存失败");
            return false;
        }
    };

    const saveReviewed = async (finalData: ReviewedQuestion) => {
        const saved = await saveQuestion({
            ...finalData,
            originalImageUrl: "",
            ...(fixedSubjectId ? { subjectId: fixedSubjectId } : {}),
        });
        if (saved) {
            setStep("upload");
            setParsedData(null);
            setCustomTags([]);
        }
    };

    const loadParsedData = (data: ReviewedQuestion) => {
        setParsedData(data);
        setStep("review");
    };

    return {
        step,
        cancelReview: () => setStep("upload"),
        analysisStep,
        setAnalysisStep,
        isBusy: analysisStep !== "idle",
        parsedData,
        customTags,
        setCustomTags,
        saveQuestion,
        saveReviewed,
        loadParsedData,
    };
}
