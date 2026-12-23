export type PaperLevelFilter = "all" | "a" | "b" | "other";
export type TimeFilter = "all" | "week" | "month";
export type QuestionTypeFilter = "all" | "choice" | "fill_in" | "solution";

/** 题库列表筛选条件，列表请求和打印预览共用 */
export interface ErrorListFilters {
    subjectId?: string;
    search: string;
    timeRange: TimeFilter;
    tag: string | null;
    gradeSemester: string;
    chapter: string;
    paperLevel: PaperLevelFilter;
    questionType?: QuestionTypeFilter;
}

export function buildErrorListParams(filters: ErrorListFilters): URLSearchParams {
    const params = new URLSearchParams();
    if (filters.subjectId) params.append("subjectId", filters.subjectId);
    if (filters.search) params.append("query", filters.search);
    if (filters.timeRange !== "all") params.append("timeRange", filters.timeRange);
    if (filters.tag) params.append("tag", filters.tag);
    if (filters.gradeSemester) params.append("gradeSemester", filters.gradeSemester);
    if (filters.chapter) params.append("chapter", filters.chapter);
    if (filters.paperLevel !== "all") params.append("paperLevel", filters.paperLevel);
    if (filters.questionType && filters.questionType !== "all") params.append("questionType", filters.questionType);
    return params;
}
