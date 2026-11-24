"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { BackButton } from "@/components/ui/back-button";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { QuestionFigure } from "@/components/question-figure";
import { QuestionOptions } from "@/components/question-options";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/lib/page-title";
import { apiClient } from "@/lib/api-client";
import { EXAM_PRINT_CSS, buildExamHtmlDocument, examFileName } from "@/lib/exam-print";
import type { ExamPaperDetail } from "@/types/api";

export default function ExamPrintPage() {
    const params = useParams();
    const { t, language } = useLanguage();
    const [paper, setPaper] = useState<ExamPaperDetail | null>(null);
    usePageTitle(t.exam.title, paper?.title, t.pageTitle.examPrint);
    const [includeAnswers, setIncludeAnswers] = useState(true);
    const sheetRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        apiClient.get<ExamPaperDetail>(`/api/exams/${params.id}`)
            .then(setPaper)
            .catch(() => setPaper(null));
    }, [params.id]);

    const questions = useMemo(
        () => (paper ? paper.questions.filter((question) => question.status === "ready" && question.questionText) : []),
        [paper]
    );

    const groupedSections = useMemo(() => {
        const typeOrders: Record<string, { label: string; order: number }> = {
            choice: { label: "一、单项选择题", order: 1 },
            fill_in: { label: "二、填空题", order: 2 },
            solution: { label: "三、解答题", order: 3 },
        };
        const hasTypes = questions.some((q) => q.questionType && typeOrders[q.questionType]);
        if (!hasTypes) {
            return [{ title: null, questions }];
        }
        const groups: Record<string, typeof questions> = {};
        for (const q of questions) {
            const key = q.questionType || "solution";
            if (!groups[key]) groups[key] = [];
            groups[key].push(q);
        }
        return Object.entries(groups)
            .sort(([a], [b]) => (typeOrders[a]?.order || 99) - (typeOrders[b]?.order || 99))
            .map(([key, list], idx) => {
                const chineseNums = ["一", "二", "三", "四", "五"];
                const defaultLabel = `${chineseNums[idx] || (idx + 1)}、${typeOrders[key]?.label ? typeOrders[key].label.slice(2) : "题目"}`;
                return {
                    title: `${defaultLabel}（共 ${list.length} 题）`,
                    questions: list,
                };
            });
    }, [questions]);

    if (!paper) return <div className="p-8 text-center">{t.common.loading}</div>;

    const downloadHtml = () => {
        if (!sheetRef.current) return;
        const html = buildExamHtmlDocument(paper.title, sheetRef.current.outerHTML, language === "en" ? "en" : "zh-CN");
        const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = examFileName(paper.title);
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <main className="min-h-screen bg-white">
            <style>{EXAM_PRINT_CSS}</style>
            <div className="print:hidden sticky top-0 z-10 border-b bg-background p-3 shadow-sm">
                <div className="max-w-4xl mx-auto flex flex-wrap items-center gap-3">
                    <BackButton fallbackUrl={`/exams/${paper.id}`} />
                    <span className="font-semibold">{t.exam.printTitle}</span>
                    <label className="flex items-center gap-2 text-sm">
                        <Checkbox checked={includeAnswers} onCheckedChange={(value) => setIncludeAnswers(value === true)} />
                        {t.exam.includeAnswers}
                    </label>
                    <div className="flex gap-2 sm:ml-auto">
                        <Button variant="outline" size="sm" onClick={downloadHtml}>
                            <Download className="mr-2 h-4 w-4" />
                            {t.exam.downloadHtml}
                        </Button>
                        <Button size="sm" onClick={() => window.print()}>
                            <Printer className="mr-2 h-4 w-4" />
                            {t.exam.printNow}
                        </Button>
                    </div>
                    {questions.length < paper.questions.length && (
                        <p className="w-full text-xs text-muted-foreground">{t.exam.notReadyHint}</p>
                    )}
                </div>
            </div>

            <div ref={sheetRef} className="exam-sheet">
                <h1>{paper.title}</h1>
                <div className="exam-meta">
                    <span>{t.exam.nameLine}：________</span>
                    <span>{t.exam.dateLine}：________</span>
                    <span>{t.exam.scoreLine}：________</span>
                </div>
                {groupedSections.map((sec, sIdx) => (
                    <div key={sIdx}>
                        {sec.title && <div className="exam-section-title">{sec.title}</div>}
                        {sec.questions.map((question) => (
                            <section key={question.id} className="exam-question">
                                <div className="exam-question-head">
                                    <span>{question.order}.</span>
                                    <span className="exam-source">{t.exam.sourceLabel}: {question.sourceShortId}</span>
                                </div>
                                <MarkdownRenderer content={question.questionText!} />
                                <QuestionFigure svg={question.figureSvg} />
                                <QuestionOptions options={question.options} isPrint />
                                <div className="exam-answer-space" />
                            </section>
                        ))}
                    </div>
                ))}
                {includeAnswers && (
                    <section className="exam-answer-key">
                        <h2>{t.exam.answerKey}</h2>
                        {groupedSections.map((sec, sIdx) => (
                            <div key={sIdx}>
                                {sec.title && <div className="exam-section-title">{sec.title}</div>}
                                {sec.questions.map((question) => (
                                    <div key={question.id} className="exam-question">
                                        <div className="exam-question-head">
                                            <span>{question.order}.</span>
                                            <span className="exam-source">{t.exam.sourceLabel}: {question.sourceShortId}</span>
                                        </div>
                                        {question.answerText && (
                                            <div>
                                                <span className="exam-label">{t.exam.answerLabel}：</span>
                                                <MarkdownRenderer content={question.answerText} />
                                            </div>
                                        )}
                                        {question.analysis && (
                                            <div>
                                                <span className="exam-label">{t.exam.analysisLabel}：</span>
                                                <MarkdownRenderer content={question.analysis} />
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </section>
                )}
            </div>
        </main>
    );
}
