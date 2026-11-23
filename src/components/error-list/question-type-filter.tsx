"use client";

import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import type { QuestionTypeFilter as QuestionType } from "@/lib/error-list-filters";

interface QuestionTypeFilterProps {
    value: QuestionType;
    onChange: (value: QuestionType) => void;
}

/** 按题型筛选的标签按钮 */
export function QuestionTypeFilter({ value, onChange }: QuestionTypeFilterProps) {
    const { t } = useLanguage();
    const options = [
        { value: "all", label: t.filter?.all || "全部" },
        { value: "choice", label: t.editor?.questionTypeChoice || "选择题" },
        { value: "fill_in", label: t.editor?.questionTypeFillIn || "填空题" },
        { value: "solution", label: t.editor?.questionTypeSolution || "解答题" },
    ] as const;

    return (
        <div className="flex flex-wrap gap-2">
            {options.map((option) => (
                <Button
                    key={option.value}
                    variant={value === option.value ? "default" : "outline"}
                    size="sm"
                    className="rounded-full"
                    onClick={() => onChange(option.value)}
                >
                    {option.label}
                </Button>
            ))}
        </div>
    );
}
