"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Download, FileText, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { BackButton } from "@/components/ui/back-button";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { QuestionFigure } from "@/components/question-figure";
import { QuestionOptions } from "@/components/question-options";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/lib/page-title";
import { apiClient } from "@/lib/api-client";
import { EXAM_PRINT_CSS, KATEX_OFFLINE_CSS_PATH, buildExamHtmlDocument, examFileName, groupExamQuestionsByType } from "@/lib/exam-print";
import { buildExamWordBlob } from "@/lib/exam-word";
import { toast } from "@/lib/feedback";
import { getErrorMessage } from "@/lib/error-message";
import { frontendLogger } from "@/lib/frontend-logger";
import type { ExamPaperDetail } from "@/types/api";

export default function ExamPrintPage() {
    const params = useParams();
    const { t } = useLanguage();
    const [paper, setPaper] = useState<ExamPaperDetail | null>(null);
    usePageTitle(t.exam.title, paper?.title, t.pageTitle.examPrint);
    const [includeAnswers, setIncludeAnswers] = useState(true);
    const [exportingWord, setExportingWord] = useState(false);
    const [exportingHtml, setExportingHtml] = useState(false);
    const katexCssCacheRef = useRef<string | null>(null);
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

    const groupedSections = useMemo(
        () => groupExamQuestionsByType(questions),
        [questions]
    );

    if (!paper) return <div className="p-8 text-center">{t.common.loading}</div>;

    const triggerDownload = (blob: Blob, fileName: string) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
    };

    const downloadHtml = async () => {
        if (!sheetRef.current || exportingHtml) return;
        setExportingHtml(true);
        try {
            let katexCss = katexCssCacheRef.current;
            if (katexCss === null) {
                const res = await fetch(KATEX_OFFLINE_CSS_PATH);
                if (!res.ok) {
                    throw new Error(`无法读取本地离线公式样式表（HTTP ${res.status}）`);
                }
                katexCss = await res.text();
                katexCssCacheRef.current = katexCss;
            }
            const html = buildExamHtmlDocument(paper.title, sheetRef.current.outerHTML, "zh-CN", katexCss);
            triggerDownload(new Blob([html], { type: "text/html;charset=utf-8" }), examFileName(paper.title));
        } catch (err) {
            frontendLogger.error("[ExamPrint]", "Exam html export failed", { error: getErrorMessage(err) });
            toast.error(getErrorMessage(err) || "导出离线 HTML 失败");
        } finally {
            setExportingHtml(false);
        }
    };

    const downloadWord = async () => {
        if (exportingWord) return;
        setExportingWord(true);
        try {
            const blob = await buildExamWordBlob(paper, {
                includeAnswers,
                language: "zh",
                labels: {
                    nameLine: t.exam.nameLine,
                    dateLine: t.exam.dateLine,
                    scoreLine: t.exam.scoreLine,
                    sourceLabel: t.exam.sourceLabel,
                    answerKey: t.exam.answerKey,
                    answerLabel: t.exam.answerLabel,
                    analysisLabel: t.exam.analysisLabel,
                },
            });
            triggerDownload(blob, examFileName(paper.title, "docx"));
        } catch (err) {
            frontendLogger.error("[ExamPrint]", "Exam word export failed", { error: getErrorMessage(err) });
            toast.error(getErrorMessage(err) || t.exam.downloadWordFailed);
        } finally {
            setExportingWord(false);
        }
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
                    <div className="flex flex-wrap gap-2 sm:ml-auto">
                        <Button variant="outline" size="sm" onClick={downloadWord} disabled={exportingWord}>
                            {exportingWord ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                            {exportingWord ? t.exam.downloadingWord : t.exam.downloadWord}
                        </Button>
                        <Button variant="outline" size="sm" onClick={downloadHtml} disabled={exportingHtml}>
                            {exportingHtml ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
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
