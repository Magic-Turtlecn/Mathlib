"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TagInput } from "@/components/tag-input";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import type { ExamPickRule, ExamScope, Notebook } from "@/types/api";

const PICK_RULES: ExamPickRule[] = ["least_practiced", "random"];
const DIFFICULTIES = ["easy", "medium", "hard", "harder"] as const;

/** 新建试卷：选择错题本、范围、题量与难度 */
export function ExamCreateForm() {
    const { t, language } = useLanguage();
    const router = useRouter();
    const [notebooks, setNotebooks] = useState<Notebook[]>([]);
    const [subjectIds, setSubjectIds] = useState<string[]>([]);
    const [tagNames, setTagNames] = useState<string[]>([]);
    const [scope] = useState<ExamScope>("all");
    const [pickRule, setPickRule] = useState<ExamPickRule>("random");
    const [count, setCount] = useState(10);
    const [difficulty, setDifficulty] = useState<typeof DIFFICULTIES[number]>("medium");
    const [title, setTitle] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        apiClient.get<Notebook[]>("/api/notebooks")
            .then((data) => {
                setNotebooks(data);
                setSubjectIds(data.map(n => n.id));
            })
            .catch(() => setNotebooks([]));
    }, []);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const currentSubjectIds = subjectIds.length > 0 ? subjectIds : notebooks.map(n => n.id);
        if (currentSubjectIds.length === 0) {
            setError(t.exam.noNotebook || "题库中尚无分类");
            return;
        }
        setSubmitting(true);
        setError(null);
        try {
            const paper = await apiClient.post<{ id: string }>("/api/exams", {
                subjectIds: currentSubjectIds,
                tagNames,
                scope,
                pickRule,
                count,
                difficulty,
                title: title.trim() || undefined,
                language,
            });
            router.push(`/exams/${paper.id}`);
        } catch (err) {
            const message = (err as { data?: { message?: string } })?.data?.message;
            setError(message === "NO_SOURCE_ITEMS" ? (t.exam?.noSource || "题库中没有匹配的题目") : (t.common?.messages?.saveFailed || "组卷失败"));
            setSubmitting(false);
        }
    };

    const difficultyLabels = t.practice.difficulty as Record<string, string>;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">{t.exam.createTitle || "新建试卷"}</CardTitle>
            </CardHeader>
            <CardContent>
                <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="space-y-2">
                        <Label htmlFor="exam-title">{t.exam.titleLabel || "试卷名称"}</Label>
                        <Input
                            id="exam-title"
                            placeholder="如：七年级上元旦自测卷（留空自动生成）"
                            value={title}
                            maxLength={100}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                    </div>

                    <div className="space-y-2">
                        <Label>{t.exam.tags || "知识点范围（可选）"}</Label>
                        <TagInput value={tagNames} onChange={setTagNames} placeholder={t.exam.tagsPlaceholder || "输入知识点按回车，不填则覆盖所有知识点"} />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                            <Label htmlFor="exam-count">{t.exam.count || "题目数量"}</Label>
                            <Input
                                id="exam-count"
                                type="number"
                                min={1}
                                max={50}
                                value={count}
                                onChange={(e) => setCount(Math.min(50, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="exam-difficulty">{t.exam.difficulty || "难度"}</Label>
                            <select
                                id="exam-difficulty"
                                value={difficulty}
                                onChange={(e) => setDifficulty(e.target.value as typeof DIFFICULTIES[number])}
                                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                            >
                                {DIFFICULTIES.map((value) => (
                                    <option key={value} value={value}>{difficultyLabels[value] || value}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label>{t.exam.pickRule || "抽题方式"}</Label>
                        <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1 sm:max-w-sm">
                            {PICK_RULES.map((value) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => setPickRule(value)}
                                    className={`rounded px-2 py-1.5 text-sm transition-colors ${pickRule === value ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}
                                >
                                    {t.exam.pickRules?.[value] || value}
                                </button>
                            ))}
                        </div>
                    </div>

                    {error && <p className="text-sm text-destructive">{error}</p>}

                    <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                        {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wand2 className="mr-2 h-4 w-4" />}
                        {submitting ? (t.exam.creating || "正在组卷...") : (t.exam.generate || "生成试卷")}
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
}
