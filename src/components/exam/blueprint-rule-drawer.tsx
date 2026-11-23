"use client";

import { useEffect, useState, useMemo } from "react";
import { Plus, Trash2, CheckCircle2, AlertTriangle, Layers, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import type { SectionRule, QuestionType } from "@/types/api";

interface PoolStats {
    total: number;
    counts: Record<QuestionType, number>;
    tagCounts: Record<QuestionType, Record<string, number>>;
}

interface BlueprintRuleDrawerProps {
    open: boolean;
    onClose: () => void;
    subjectIds: string[];
    initialSections: SectionRule[];
    onApply: (sections: SectionRule[]) => void;
}

const TYPE_CONFIGS: Array<{ type: QuestionType; label: string; defaultCount: number }> = [
    { type: "choice", label: "选择题", defaultCount: 5 },
    { type: "fill_in", label: "填空题", defaultCount: 5 },
    { type: "solution", label: "解答题", defaultCount: 2 },
];

export function BlueprintRuleDrawer({
    open,
    onClose,
    subjectIds,
    initialSections,
    onApply,
}: BlueprintRuleDrawerProps) {
    const [stats, setStats] = useState<PoolStats | null>(null);
    const [sections, setSections] = useState<SectionRule[]>(() => {
        if (initialSections && initialSections.length > 0) return initialSections;
        return TYPE_CONFIGS.map((cfg) => ({
            type: cfg.type,
            totalCount: cfg.defaultCount,
            tagQuotas: [],
        }));
    });

    // 加载题库储备统计
    useEffect(() => {
        if (!open || subjectIds.length === 0) return;
        apiClient
            .get<PoolStats>(`/api/exams/pool-stats?subjectIds=${subjectIds.join(",")}`)
            .then(setStats)
            .catch(() => setStats(null));
    }, [open, subjectIds]);

    const updateSection = (type: QuestionType, updates: Partial<SectionRule>) => {
        setSections((prev) =>
            prev.map((sec) => (sec.type === type ? { ...sec, ...updates } : sec))
        );
    };

    const addTagQuota = (type: QuestionType) => {
        setSections((prev) =>
            prev.map((sec) => {
                if (sec.type !== type) return sec;
                return {
                    ...sec,
                    tagQuotas: [...sec.tagQuotas, { tagName: "", count: 1 }],
                };
            })
        );
    };

    const updateTagQuota = (
        type: QuestionType,
        index: number,
        field: "tagName" | "count",
        value: string | number
    ) => {
        setSections((prev) =>
            prev.map((sec) => {
                if (sec.type !== type) return sec;
                const newQuotas = [...sec.tagQuotas];
                newQuotas[index] = { ...newQuotas[index], [field]: value };
                return { ...sec, tagQuotas: newQuotas };
            })
        );
    };

    const removeTagQuota = (type: QuestionType, index: number) => {
        setSections((prev) =>
            prev.map((sec) => {
                if (sec.type !== type) return sec;
                return {
                    ...sec,
                    tagQuotas: sec.tagQuotas.filter((_, i) => i !== index),
                };
            })
        );
    };

    const totalQuestions = useMemo(
        () => sections.reduce((sum, s) => sum + s.totalCount, 0),
        [sections]
    );

    const handleApply = () => {
        // 过滤掉题量为 0 的题型，并清理空的知识点约束
        const validSections = sections
            .filter((s) => s.totalCount > 0)
            .map((s) => ({
                ...s,
                tagQuotas: s.tagQuotas.filter((q) => q.tagName.trim() !== "" && q.count > 0),
            }));
        onApply(validSections);
        onClose();
    };

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm transition-opacity">
            <div className="flex h-full w-full max-w-xl flex-col bg-card shadow-2xl transition-transform animate-in slide-in-from-right">
                {/* 顶栏 */}
                <div className="flex items-center justify-between border-b px-6 py-4">
                    <div className="flex items-center gap-2">
                        <Layers className="h-5 w-5 text-primary" />
                        <div>
                            <h3 className="font-semibold text-foreground">抽题规则蓝图配置</h3>
                            <p className="text-xs text-muted-foreground">
                                设定各题型抽取数量，并精细指定各题型必须包含的知识点及题量
                            </p>
                        </div>
                    </div>
                    <Button variant="ghost" size="icon" onClick={onClose}>
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                {/* 内容区域 */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                    {TYPE_CONFIGS.map((cfg) => {
                        const sec = sections.find((s) => s.type === cfg.type) || {
                            type: cfg.type,
                            totalCount: cfg.defaultCount,
                            tagQuotas: [],
                        };
                        const poolCount = stats?.counts?.[cfg.type] ?? 0;
                        const availableTags = Object.keys(stats?.tagCounts?.[cfg.type] || {});

                        return (
                            <div
                                key={cfg.type}
                                className="rounded-lg border bg-background p-4 shadow-sm space-y-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                                    <div className="flex items-center gap-2">
                                        <span className="font-semibold text-sm">{cfg.label}</span>
                                        <Badge variant="secondary" className="text-xs font-normal">
                                            题库库存: {poolCount} 题
                                        </Badge>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Label htmlFor={`count-${cfg.type}`} className="text-xs text-muted-foreground">
                                            计划抽取
                                        </Label>
                                        <Input
                                            id={`count-${cfg.type}`}
                                            type="number"
                                            min={0}
                                            max={50}
                                            value={sec.totalCount}
                                            onChange={(e) =>
                                                updateSection(cfg.type, {
                                                    totalCount: Math.max(0, parseInt(e.target.value, 10) || 0),
                                                })
                                            }
                                            className="h-8 w-20 text-center font-medium"
                                        />
                                        <span className="text-xs text-muted-foreground">道</span>
                                    </div>
                                </div>

                                {sec.totalCount > poolCount && (
                                    <p className="flex items-center gap-1.5 text-xs text-amber-600 bg-amber-50 p-2 rounded border border-amber-200">
                                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                        题库中该题型库存仅有 {poolCount} 题，设定的 {sec.totalCount} 题可能无法满足。
                                    </p>
                                )}

                                {/* 必须包含的知识点列表 */}
                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-medium text-muted-foreground">
                                            必须包含的知识点与对应题量（双向细目约束）：
                                        </Label>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => addTagQuota(cfg.type)}
                                            className="h-7 text-xs text-primary hover:text-primary"
                                        >
                                            <Plus className="h-3 w-3 mr-1" />
                                            指定知识点
                                        </Button>
                                    </div>

                                    {sec.tagQuotas.length === 0 ? (
                                        <p className="text-xs text-muted-foreground/70 italic py-1">
                                            暂未指定特定知识点（将从该题型全量知识点中随机抽取）
                                        </p>
                                    ) : (
                                        <div className="space-y-2">
                                            {sec.tagQuotas.map((quota, idx) => {
                                                const tagPoolCount = stats?.tagCounts?.[cfg.type]?.[quota.tagName] ?? 0;
                                                const isExceeded = quota.tagName && quota.count > tagPoolCount;

                                                return (
                                                    <div
                                                        key={idx}
                                                        className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-md border border-muted bg-muted/20 p-2.5 text-xs"
                                                    >
                                                        <div className="flex-1 space-y-1">
                                                            <div className="flex items-center gap-2">
                                                                <Input
                                                                    placeholder="输入或选择知识点"
                                                                    list={`tag-list-${cfg.type}`}
                                                                    value={quota.tagName}
                                                                    onChange={(e) =>
                                                                        updateTagQuota(cfg.type, idx, "tagName", e.target.value)
                                                                    }
                                                                    className="h-7 text-xs"
                                                                />
                                                                <datalist id={`tag-list-${cfg.type}`}>
                                                                    {availableTags.map((tag) => (
                                                                        <option key={tag} value={tag} />
                                                                    ))}
                                                                </datalist>
                                                            </div>
                                                            {quota.tagName && (
                                                                <span
                                                                    className={`flex items-center gap-1 text-[11px] ${
                                                                        isExceeded ? "text-red-500 font-medium" : "text-muted-foreground"
                                                                    }`}
                                                                >
                                                                    {isExceeded ? (
                                                                        <AlertTriangle className="h-3 w-3 shrink-0" />
                                                                    ) : (
                                                                        <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
                                                                    )}
                                                                    题库现有该知识点 {tagPoolCount} 题
                                                                    {isExceeded && `（不足设定的 ${quota.count} 题）`}
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <span className="text-muted-foreground">必含</span>
                                                            <Input
                                                                type="number"
                                                                min={1}
                                                                max={sec.totalCount}
                                                                value={quota.count}
                                                                onChange={(e) =>
                                                                    updateTagQuota(
                                                                        cfg.type,
                                                                        idx,
                                                                        "count",
                                                                        Math.max(1, parseInt(e.target.value, 10) || 1)
                                                                    )
                                                                }
                                                                className="h-7 w-16 text-center text-xs"
                                                            />
                                                            <span className="text-muted-foreground">道</span>

                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                onClick={() => removeTagQuota(cfg.type, idx)}
                                                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* 底栏 */}
                <div className="flex items-center justify-between border-t bg-card px-6 py-4">
                    <div className="text-sm">
                        <span className="text-muted-foreground">总抽题量：</span>
                        <span className="font-bold text-primary">{totalQuestions}</span>
                        <span className="text-muted-foreground text-xs ml-1">道题</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" onClick={onClose}>
                            取消
                        </Button>
                        <Button onClick={handleApply}>
                            应用规则 ({totalQuestions} 题)
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
