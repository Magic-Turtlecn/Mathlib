import type { ParsedQuestion } from "@/lib/question-schema";
import type { FigureSpec } from "@/lib/figure-spec";

/** 校对页编辑中的题目 */
export interface CorrectionDraft extends ParsedQuestion {
    subjectId?: string;
    gradeSemester?: string;
    paperLevel?: string;
    geogebraCommands?: string;
    figureSpec?: FigureSpec | null;
    figureGgb?: string | null;
}

export type UpdateDraft = (fields: Partial<CorrectionDraft>) => void;
