"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Layers, Loader2, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { TagInput } from "@/components/tag-input";
import { BlueprintRuleDrawer } from "@/components/exam/blueprint-rule-drawer";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import type { ExamPickRule, ExamScope, Notebook, SectionRule } from "@/types/api";

const PICK_RULES: ExamPickRule[] = ["least_practiced", "random"];
const DIFFICULTIES = ["easy", "medium", "hard", "harder"] as const;

/** 新建试卷：选择题库、范围、题型抽题规则与难度 */
export function ExamCreateForm() {
    const { t, language } = useLanguage();
    const router = useRouter();
    const [notebooks, setNotebooks] = useState<Notebook[]>([]);
    const [subjectIds, setSubjectIds] = useState<string[]>([]);
    const [tagNames, setTagNames] = useState<string[]>([]);
    const [scope] = useState<ExamScope>("all");
    const [pickRule, setPickRule] = useState<ExamPickRule>("least_practiced");
    const [count, setCount] = useState(10);
    const [difficulty, setDifficulty] = useState<typeof DIFFICULTIES[number]>("medium");
    const [title, setTitle] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // 抽屉规则配置状态
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [sections, setSections] = useState<SectionRule[] | null>(null);

    useEffect(() => {
        apiClient.get<Notebook[]>("/api/notebooks")
            .then((data) => {
                setNotebooks(data);
                setSubjectIds(data.map(n => n.id));
            })
            .catch(() => setNotebooks([]));
    }, []);

    const handleApplySections = (newSections: SectionRule[]) => {
        setSections(newSections);
        const total = newSections.reduce((sum, s) => sum + s.totalCount, 0);
        if (total > 0) {
            setCount(total);
        }
    };

    const clearSections = () => {
        setSections(null);
    };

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
            const payload: Record<string, unknown> = {
                subjectIds: currentSubjectIds,
                scope,
                pickRule,
                difficulty,
                title: title.trim() || undefined,
                language,
            };

            if (sections && sections.length > 0) {
                payload.sections = sections;
            } else {
                payload.tagNames = tagNames;
                payload.count = count;
            }

            const paper = await apiClient.post<{ id: string }>("/api/exams", payload);
            router.push(`/exams/${paper.id}`);
        } catch (err: unknown) {
            const apiMessage = (err as { data?: { message?: string } })?.data?.message || (err as Error)?.message;
            if (apiMessage === "NO_SOURCE_ITEMS") {
                setError(t.exam?.noSource || "题库中没有匹配的题目");
            } else if (apiMessage) {
                setError(apiMessage);
            } else {
                setError(t.common?.messages?.saveFailed || "组卷失败");
            }
            setSubmitting(false);
        }
    };

    const difficultyLabels = t.practice.difficulty as Record<string, string>;

    const typeLabels: Record<string, string> = {
        choice: "选择题",
        fill_in: "填空题",
        solution: "解答题",
    };

    return (
        <>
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

                        {/* 抽屉规则配置区 */}
                        <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Layers className="h-4 w-4 text-primary" />
                                    <Label className="font-semibold text-sm">题型与知识点抽屉规则</Label>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setDrawerOpen(true)}
                                    className="h-8 text-xs gap-1.5"
                                >
                                    <Settings2 className="h-3.5 w-3.5" />
                                    {sections ? "修改抽题规则" : "配置抽题规则（题型/必选知识点）"}
                                </Button>
                            </div>

                            {sections && sections.length > 0 ? (
                                <div className="space-y-2 pt-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        {sections.map((sec) => (
                                            <Badge key={sec.type} variant="secondary" className="px-2.5 py-1 text-xs gap-1.5">
                                                <span className="font-medium">{typeLabels[sec.type] || sec.type}</span>
                                                <span className="font-bold text-primary">{sec.totalCount} 题</span>
                                                {sec.tagQuotas.length > 0 && (
                                                    <span className="text-[11px] text-muted-foreground">
                                                        ({sec.tagQuotas.map((q) => `${q.tagName}×${q.count}`).join("、")})
                                                    </span>
                                                )}
                                            </Badge>
                                        ))}
                                    </div>
                                    <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                                        <span>
                                            已激活抽屉细目规则，共设定 <strong>{sections.reduce((s, c) => s + c.totalCount, 0)}</strong> 道题
                                        </span>
                                        <button
                                            type="button"
                                            onClick={clearSections}
                                            className="text-xs text-destructive hover:underline flex items-center gap-1"
                                        >
                                            <Trash2 className="h-3 w-3" />
                                            重置为简易模式
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <p className="text-xs text-muted-foreground">
                                    默认从题库随机抽取。若需精细指定“选择题抽几道、填空题抽几道、必须包含哪些知识点各几道”，请点击右上角打开规则抽屉。
                                </p>
                            )}
                        </div>

                        {!sections && (
                            <>
                                <div className="space-y-2">
                                    <Label>{t.exam.tags || "知识点范围（可选）"}</Label>
                                    <TagInput
                                        value={tagNames}
                                        onChange={setTagNames}
                                        placeholder={t.exam.tagsPlaceholder || "输入知识点按回车，不填则覆盖所有知识点"}
                                    />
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
                                            onChange={(e) =>
                                                setCount(Math.min(50, Math.max(1, parseInt(e.target.value, 10) || 1)))
                                            }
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
                                                <option key={value} value={value}>
                                                    {difficultyLabels[value] || value}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </>
                        )}

                        <div className="space-y-2">
                            <Label>{t.exam.pickRule || "抽题方式"}</Label>
                            <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1 sm:max-w-sm">
                                {PICK_RULES.map((value) => (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() => setPickRule(value)}
                                        className={`rounded px-2 py-1.5 text-sm transition-colors ${
                                            pickRule === value
                                                ? "bg-background shadow-sm font-medium"
                                                : "text-muted-foreground"
                                        }`}
                                    >
                                        {t.exam.pickRules?.[value] || value}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {error && <p className="text-sm text-destructive">{error}</p>}

                        <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                            {submitting ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                                <FileText className="mr-2 h-4 w-4" />
                            )}
                            {submitting ? "正在组卷..." : "立即出卷（原题组卷）"}
                        </Button>
                    </form>
                </CardContent>
            </Card>

            <BlueprintRuleDrawer
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                subjectIds={subjectIds.length > 0 ? subjectIds : notebooks.map((n) => n.id)}
                initialSections={sections || []}
                onApply={handleApplySections}
            />
        </>
    );
}
