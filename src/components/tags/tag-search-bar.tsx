"use client";

import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface TagSearchBarProps {
    value: string;
    onChange: (value: string) => void;
    totalMatches?: number;
    placeholder?: string;
    className?: string;
}

export function TagSearchBar({
    value,
    onChange,
    totalMatches,
    placeholder = "搜索知识点标签（支持模糊搜索，如：勾股定理、正切、全等 SAS、垂径...）",
    className = "",
}: TagSearchBarProps) {
    return (
        <div className={`relative flex items-center ${className}`}>
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                className="pl-10 pr-24 h-11 text-sm bg-background/90 shadow-sm rounded-xl border-muted-foreground/20 focus-visible:ring-2 focus-visible:ring-primary/30 transition-all"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                {value.trim() && totalMatches !== undefined && (
                    <Badge variant="secondary" className="text-xs px-2 py-0.5 font-normal">
                        {totalMatches} 个匹配
                    </Badge>
                )}
                {value && (
                    <button
                        type="button"
                        onClick={() => onChange("")}
                        className="p-1 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/80 transition-colors"
                        title="清空搜索"
                        aria-label="清空搜索"
                    >
                        <X className="h-4 w-4" />
                    </button>
                )}
            </div>
        </div>
    );
}
