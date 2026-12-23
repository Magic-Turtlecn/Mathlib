export { getItemTags } from "@/lib/item-tags";

export interface KnowledgeTag {
    id: string;
    name: string;
}

/** 题目详情页数据（GET /api/error-items/[id]） */
export interface ErrorItemDetail {
    id: string;
    shortId?: string | null;
    questionText: string;
    answerText: string;
    analysis: string;
    knowledgePoints: string;
    tags: KnowledgeTag[];
    originalImageUrl: string;
    referenceImageUrl?: string | null;
    userNotes: string | null;
    subjectId?: string | null;
    subject?: {
        id: string;
        name: string;
    } | null;
    gradeSemester?: string | null;
    questionType?: string | null;
    paperLevel?: string | null;
    difficultyStars?: number | null;
    hasFigure?: boolean;
    figureSvg?: string | null;
    figureGgb?: string | null;
    options?: string | null;
    geogebraCommands?: string | null;
}

export type UpdateErrorItem = (fields: Partial<ErrorItemDetail>) => void;
