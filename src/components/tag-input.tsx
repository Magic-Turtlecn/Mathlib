"use client";

import { useState, useEffect, useRef } from "react";
import { Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";

interface TagInputProps {
    value: string[];
    onChange: (tags: string[]) => void;
    placeholder?: string;
    className?: string;
    enterHint?: string;
    addButtonLabel?: string;
    subject?: string; // 新增：用于过滤标签建议的学科
    gradeStage?: string; // 新增：用于过滤标签建议的学段 (primary, junior_high, senior_high)
}

interface SuggestionItem {
    name: string;
    isSystem?: boolean;
    groupName?: string | null;
}

interface TagSuggestionsPayload {
    suggestions: string[];
    items?: SuggestionItem[];
}

export function TagInput({ value = [], onChange, placeholder = "Enter tags...", className = "", enterHint, addButtonLabel = "添加", subject, gradeStage }: TagInputProps) {
    const [input, setInput] = useState("");
    const [suggestionItems, setSuggestionItems] = useState<SuggestionItem[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    // 默认不高亮第一条建议，确保用户直接按回车时优先创建自己输入的自定义标签
    const [selectedIndex, setSelectedIndex] = useState(-1);
    const inputRef = useRef<HTMLInputElement>(null);
    const suggestionsRef = useRef<HTMLDivElement>(null);

    const suggestions = suggestionItems.map((item) => item.name);
    const trimmedInput = input.trim();
    const exactMatchItem = suggestionItems.find((item) => item.name === trimmedInput);
    const canCreateCustom = Boolean(trimmedInput) && !value.includes(trimmedInput) && !exactMatchItem;

    const loadTagSuggestions = async (queryText: string, openOnEmpty: boolean) => {
        try {
            const params = new URLSearchParams({ q: queryText });
            if (subject) {
                params.append('subject', subject);
            }
            if (gradeStage) {
                params.append('stage', gradeStage);
            }
            const data = await apiClient.get<TagSuggestionsPayload>(`/api/tags/suggestions?${params.toString()}`);
            const rawItems: SuggestionItem[] = Array.isArray(data.items) && data.items.length > 0
                ? data.items
                : (data.suggestions || []).map((name) => ({ name }));

            const filtered = rawItems.filter((item) => !value.includes(item.name));
            setSuggestionItems(filtered.slice(0, 20));
            setShowSuggestions(filtered.length > 0 || (Boolean(queryText.trim()) && openOnEmpty));
            setSelectedIndex(-1);
        } catch (error) {
            frontendLogger.error('[TagInput]', 'Failed to fetch suggestions', { error });
        }
    };

    // 获取标签建议
    useEffect(() => {
        const query = input.trim();
        if (!query) return;

        let cancelled = false;
        const loadSuggestions = async () => {
            try {
                // 从服务器获取标签建议（包含教材标准标签和用户的自定义标签）
                const params = new URLSearchParams({ q: input });
                if (subject) {
                    params.append('subject', subject);
                }
                if (gradeStage) {
                    params.append('stage', gradeStage);
                }
                const data = await apiClient.get<TagSuggestionsPayload>(`/api/tags/suggestions?${params.toString()}`);
                if (cancelled) return;
                const rawItems: SuggestionItem[] = Array.isArray(data.items) && data.items.length > 0
                    ? data.items
                    : (data.suggestions || []).map((name) => ({ name }));

                // 过滤已选中的标签
                const filtered = rawItems.filter(
                    (item) => !value.includes(item.name)
                );

                setSuggestionItems(filtered.slice(0, 20));
                setShowSuggestions(filtered.length > 0 || Boolean(query));
                setSelectedIndex(-1);
            } catch (error) {
                if (!cancelled) {
                    frontendLogger.error('[TagInput]', 'Failed to fetch suggestions', { error });
                }
            }
        };

        void loadSuggestions();

        return () => {
            cancelled = true;
        };
    }, [input, subject, gradeStage, value]);

    const addTag = (tag: string) => {
        const normalized = tag.trim();
        if (normalized && !value.includes(normalized)) {
            onChange([...value, normalized]);
            setInput("");
            setSuggestionItems([]);
            setShowSuggestions(false);
            setSelectedIndex(-1);
        }
    };

    const removeTag = (tagToRemove: string) => {
        onChange(value.filter((tag) => tag !== tagToRemove));
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
            e.preventDefault();
            if (selectedIndex >= 0 && suggestions[selectedIndex]) {
                addTag(suggestions[selectedIndex]);
            } else if (trimmedInput) {
                addTag(trimmedInput);
            }
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            if (suggestions.length > 0) {
                setSelectedIndex((prev) => Math.min(prev + 1, suggestions.length - 1));
            }
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSelectedIndex((prev) => Math.max(prev - 1, -1));
        } else if (e.key === "Escape") {
            setShowSuggestions(false);
            setSelectedIndex(-1);
        } else if (e.key === "Backspace" && !input && value.length > 0) {
            removeTag(value[value.length - 1]);
        }
    };

    // 点击外部关闭建议列表
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                suggestionsRef.current &&
                !suggestionsRef.current.contains(event.target as Node) &&
                !inputRef.current?.contains(event.target as Node)
            ) {
                setShowSuggestions(false);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    return (
        <div className={`relative ${className}`}>
            {/* 标签显示与输入区域 */}
            <div className="flex flex-wrap items-center gap-2 p-2 border rounded-lg bg-background min-h-[42px]">
                {value.map((tag) => (
                    <Badge key={tag} variant="secondary" className="flex items-center gap-1 px-2 py-1">
                        {tag}
                        <button
                            type="button"
                            onClick={() => removeTag(tag)}
                            className="hover:text-destructive ml-1"
                        >
                            <X className="h-3 w-3" />
                        </button>
                    </Badge>
                ))}

                {/* 输入框与手动添加按钮 */}
                <div className="flex flex-1 min-w-[140px] items-center gap-1">
                    <Input
                        ref={inputRef}
                        type="text"
                        value={input}
                        onChange={(e) => {
                            setInput(e.target.value);
                            // 清空输入时同时收起建议
                            if (!e.target.value.trim()) {
                                setSuggestionItems([]);
                                setShowSuggestions(false);
                                setSelectedIndex(-1);
                            }
                        }}
                        onKeyDown={handleKeyDown}
                        onFocus={() => {
                            if (suggestionItems.length > 0 || trimmedInput) {
                                setShowSuggestions(true);
                            } else if (subject) {
                                void loadTagSuggestions("", false);
                            }
                        }}
                        placeholder={value.length === 0 ? placeholder : ""}
                        className="flex-1 min-w-[100px] border-none focus-visible:ring-0 focus-visible:ring-offset-0 h-8 px-0"
                    />
                    {trimmedInput && !value.includes(trimmedInput) && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => addTag(trimmedInput)}
                            className="h-7 px-2 text-xs shrink-0 flex items-center gap-1"
                        >
                            <Plus className="h-3 w-3" />
                            {addButtonLabel}
                        </Button>
                    )}
                </div>
            </div>

            {/* 建议与自定义创建列表 */}
            {showSuggestions && (suggestionItems.length > 0 || canCreateCustom) && (
                <div
                    ref={suggestionsRef}
                    className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-56 overflow-y-auto"
                >
                    {canCreateCustom && (
                        <div
                            className="px-3 py-2 cursor-pointer text-sm text-primary font-medium hover:bg-accent border-b flex items-center gap-1.5"
                            onClick={() => addTag(trimmedInput)}
                        >
                            <Plus className="h-3.5 w-3.5" />
                            <span>{enterHint ? `${enterHint} "${trimmedInput}"` : `添加自定义标签 "${trimmedInput}"`}</span>
                        </div>
                    )}
                    {suggestionItems.map((item, index) => (
                        <div
                            key={item.name}
                            className={`px-3 py-2 cursor-pointer text-sm hover:bg-accent flex items-center justify-between gap-2 ${
                                index === selectedIndex ? "bg-accent" : ""
                            }`}
                            onClick={() => addTag(item.name)}
                            onMouseEnter={() => setSelectedIndex(index)}
                        >
                            <span className="truncate">{item.name}</span>
                            {item.isSystem !== undefined && (
                                <span
                                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                        item.isSystem
                                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                            : "bg-muted text-muted-foreground"
                                    }`}
                                >
                                    {item.isSystem ? "教材" : "自定义"}
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {/* 提示文本 */}
            {trimmedInput && !showSuggestions && (
                <div className="text-xs text-muted-foreground mt-1">
                    {exactMatchItem?.isSystem
                        ? `匹配教材现有标签 "${trimmedInput}"，按回车或点击添加即可关联`
                        : enterHint
                        ? `${enterHint} "${trimmedInput}"`
                        : `Press Enter to create "${trimmedInput}"`}
                </div>
            )}
        </div>
    );
}
