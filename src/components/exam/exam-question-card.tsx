"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { QuestionFigure } from "@/components/question-figure";
import { QuestionOptions } from "@/components/question-options";
import { useLanguage } from "@/contexts/LanguageContext";
import type { ExamQuestionDetail } from "@/types/api";

interface ExamQuestionCardProps {
    question: ExamQuestionDetail;
}

export function ExamQuestionCard({ question }: ExamQuestionCardProps) {
    const { t } = useLanguage();
    const [showAnswer, setShowAnswer] = useState(false);

    return (
        <Card>
            <CardContent className="space-y-3 pt-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold">{question.order}.</span>
                    {question.errorItemId ? (
                        <Link href={`/error-items/${question.errorItemId}`} className="font-mono text-xs text-primary hover:underline">
                            {t.exam.source} {question.sourceShortId}
                        </Link>
                    ) : (
                        <span className="font-mono text-xs text-muted-foreground">
                            {question.sourceShortId} · {t.exam.sourceDeleted}
                        </span>
                    )}
                    {question.notebookName && <Badge variant="secondary">{question.notebookName}</Badge>}
                </div>

                {question.status === "failed" && (
                    <p className="text-sm text-destructive">{t.exam.questionFailed}{question.error ? `：${question.error}` : ""}</p>
                )}
                {question.status === "ready" && question.questionText && (
                    <>
                        <MarkdownRenderer content={question.questionText} />
                        <QuestionFigure svg={question.figureSvg} />
                        <QuestionOptions options={question.options} />
                        <button
                            type="button"
                            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                            onClick={() => setShowAnswer(!showAnswer)}
                        >
                            {showAnswer ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            {t.exam.showAnswer}
                        </button>
                        {showAnswer && (
                            <div className="space-y-2 rounded-md bg-muted/40 p-3">
                                {question.answerText && <MarkdownRenderer content={question.answerText} className="font-semibold" />}
                                {question.analysis && <MarkdownRenderer content={question.analysis} />}
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
