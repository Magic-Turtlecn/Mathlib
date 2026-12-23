"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTimeZone } from "@/contexts/TimeZoneContext";
import { formatDateTime } from "@/lib/date-time";
import { Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/ui/back-button";
import { PageLoading } from "@/components/ui/page-loading";
import { ExamQuestionCard } from "@/components/exam/exam-question-card";
import { ExamStatusBadge } from "@/components/exam/exam-status-badge";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/lib/page-title";
import { apiClient } from "@/lib/api-client";
import { confirmDialog } from "@/lib/feedback";
import type { ExamPaperDetail } from "@/types/api";

export default function ExamDetailPage() {
    const { timeZone } = useTimeZone();
    const params = useParams();
    const router = useRouter();
    const { t } = useLanguage();
    const paperId = params.id as string;
    const [paper, setPaper] = useState<ExamPaperDetail | null>(null);
    usePageTitle(t.exam.title, paper?.title);
    const [notFound, setNotFound] = useState(false);

    const load = useCallback(async () => {
        try {
            setPaper(await apiClient.get<ExamPaperDetail>(`/api/exams/${paperId}`));
        } catch {
            setNotFound(true);
        }
    }, [paperId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：加载试卷详情
        load();
    }, [load]);

    const groupedSections = useMemo(() => {
        if (!paper) return [];
        const typeOrders: Record<string, { label: string; order: number }> = {
            choice: { label: "单项选择题", order: 1 },
            fill_in: { label: "填空题", order: 2 },
            solution: { label: "解答题", order: 3 },
        };
        const hasTypes = paper.questions.some((q) => q.questionType && typeOrders[q.questionType]);
        if (!hasTypes) {
            return [{ title: null, questions: paper.questions }];
        }
        const groups: Record<string, typeof paper.questions> = {};
        for (const q of paper.questions) {
            const key = q.questionType || "solution";
            if (!groups[key]) groups[key] = [];
            groups[key].push(q);
        }
        return Object.entries(groups)
            .sort(([a], [b]) => (typeOrders[a]?.order || 99) - (typeOrders[b]?.order || 99))
            .map(([key, list], idx) => {
                const chineseNums = ["一", "二", "三", "四", "五"];
                return {
                    title: `${chineseNums[idx] || idx + 1}、${typeOrders[key]?.label || "题目"}（共 ${list.length} 题）`,
                    questions: list,
                };
            });
    }, [paper]);

    if (notFound) return <div className="p-8 text-center">{t.exam.notFound}</div>;
    if (!paper) return <PageLoading label={t.common.loading} />;

    const readyCount = paper.questions.filter((q) => q.status === "ready").length;

    const deletePaper = async () => {
        if (!(await confirmDialog(t.exam.deleteConfirm, { destructive: true }))) return;
        await apiClient.delete(`/api/exams/${paper.id}`);
        router.push("/exams");
    };

    return (
        <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 md:px-8 md:py-8">
            <div className="space-y-6 pb-12">
                <div className="flex items-start gap-3">
                    <BackButton fallbackUrl="/exams" className="-ml-2 shrink-0" />
                    <div className="flex-1 min-w-0 space-y-2">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-words">{paper.title}</h1>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            <ExamStatusBadge status={paper.status} />
                            <span>{t.exam.progress.replace("{ready}", String(readyCount)).replace("{total}", String(paper.questions.length))}</span>
                            <span>{formatDateTime(paper.createdAt, "yyyy-MM-dd HH:mm", timeZone)}</span>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap gap-2">
                    <Link href={`/exams/${paper.id}/print`}>
                        <Button variant="outline" size="sm" disabled={readyCount === 0}>
                            <Printer className="mr-2 h-4 w-4" />
                            {t.exam.print}
                        </Button>
                    </Link>
                    <Button variant="ghost" size="sm" onClick={deletePaper} className="text-red-600 hover:text-red-700 hover:bg-red-50 sm:ml-auto">
                        <Trash2 className="mr-2 h-4 w-4" />
                        {t.exam.delete}
                    </Button>
                </div>

                {paper.questions.length < paper.requestedCount && (
                    <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        {t.exam.fewerThanRequested.replaceAll("{actual}", String(paper.questions.length))}
                    </p>
                )}

                <div className="space-y-6">
                    {groupedSections.map((section, sIdx) => (
                        <div key={sIdx} className="space-y-3">
                            {section.title && (
                                <div className="flex items-center gap-2 border-b pb-2 pt-2">
                                    <h2 className="text-base font-bold tracking-tight text-foreground">{section.title}</h2>
                                </div>
                            )}
                            <div className="space-y-3">
                                {section.questions.map((question) => (
                                    <ExamQuestionCard key={question.id} question={question} />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </main>
    );
}
