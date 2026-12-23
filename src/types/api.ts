import type { ParsedQuestion } from "@/lib/question-schema";
import type { DesktopUpdaterConfig } from "@/lib/desktop-updater-config";

export interface PaginatedResponse<T> {
    items: T[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
}

export interface Tag {
    id: string;
    name: string;
    subject: string;
    createdAt: string;
    updatedAt: string;
    _count?: {
        errorItems: number;
    };
}

export interface Notebook {
    id: string;
    name: string;
    stage?: string;
    subjectKey?: string | null;
    userId: string;
    createdAt: string;
    updatedAt: string;
    _count?: {
        errorItems: number;
    };
}

export const QUESTION_TYPES = ["choice", "fill_in", "solution"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface ErrorItem {
    id: string;
    shortId?: string | null;
    userId: string;
    subjectId?: string | null;
    subject?: Notebook | null;
    originalImageUrl: string;
    questionText?: string | null;
    answerText?: string | null;
    analysis?: string | null;
    knowledgePoints?: string | null;
    userNotes?: string | null;
    tags?: Tag[];
    gradeSemester?: string | null;
    paperLevel?: string | null;
    difficultyStars?: number | null;
    questionType?: QuestionType | string | null;
    hasFigure?: boolean;
    figureSvg?: string | null;
    figureGgb?: string | null;
    options?: string | null;
    geogebraCommands?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CreateErrorItemRequest extends ParsedQuestion {
    originalImageUrl: string;
    subjectId?: string;
    gradeSemester?: string;
    paperLevel?: string;
}

export interface QuestionSimilarityResponse {
    similarity: number;
    threshold: number;
    duplicate: boolean;
    items: { id: string; shortId: string | null; questionText: string; notebookName: string | null }[];
}

export interface UserProfile {
    id: string;
    email: string;
    name?: string | null;
    educationStage?: string | null;
    enrollmentYear?: number | null;
    questionDuplicateThreshold?: number;
}

export interface AppConfig {
    timeZone?: string;
    desktopUpdater?: DesktopUpdaterConfig;
}

export interface TagStats {
    tag: string;
    count: number;
    choiceCount?: number;
    fillInCount?: number;
    solutionCount?: number;
}

export interface QuestionTypeOverallStats {
    choice: number;
    fill_in: number;
    solution: number;
    total: number;
}

export interface TagStatsResponse {
    stats: TagStats[];
    typeStats?: QuestionTypeOverallStats;
    total?: number;
    uniqueTags?: number;
}

export interface TagSuggestionsResponse {
    suggestions: string[];
}

// ============ 本地组卷 ============

export type ExamStatus = "generating" | "ready" | "partial" | "failed";

export interface TagQuota {
    tagName: string;
    count: number;
}

export interface SectionRule {
    type: QuestionType;
    totalCount: number;
    tagQuotas: TagQuota[];
}

export interface BlueprintConfig {
    sections: SectionRule[];
}

export interface ExamPaperSummary {
    id: string;
    title: string;
    status: ExamStatus;
    difficulty: string;
    requestedCount: number;
    questionCount: number;
    readyCount: number;
    createdAt: string;
    blueprintConfig?: string | null;
}

export interface ExamQuestionDetail {
    id: string;
    order: number;
    errorItemId: string | null;
    sourceShortId: string;
    questionType?: string | null;
    status: "pending" | "ready" | "failed";
    questionText: string | null;
    answerText: string | null;
    analysis: string | null;
    figureSvg?: string | null;
    options?: string | null;
    error: string | null;
    notebookName: string | null;
}

export interface ExamPaperDetail {
    id: string;
    title: string;
    status: ExamStatus;
    difficulty: string;
    requestedCount: number;
    createdAt: string;
    blueprintConfig?: string | null;
    questions: ExamQuestionDetail[];
}
