"use client";

import { ChevronDown, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguage } from "@/contexts/LanguageContext";
import type { TimeFilter } from "@/lib/error-list-filters";

interface FilterMenuProps {
    timeRange: TimeFilter;
    onTimeRangeChange: (value: TimeFilter) => void;
}

/** 按录入时间筛选的下拉菜单 */
export function FilterMenu({ timeRange, onTimeRangeChange }: FilterMenuProps) {
    const { t } = useLanguage();
    const timeOptions = [
        { value: "all", label: t.filter?.allTime || "All Time" },
        { value: "week", label: t.filter?.lastWeek || "Last Week" },
        { value: "month", label: t.filter?.lastMonth || "Last Month" },
    ] as const;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-10">
                    <Filter className="mr-2 h-4 w-4" />
                    {t.filter?.timeRange || "Time Range"}
                    <ChevronDown className="ml-2 h-4 w-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuLabel>{t.filter?.timeRange || "Time Range"}</DropdownMenuLabel>
                {timeOptions.map(({ value, label }) => (
                    <DropdownMenuItem key={value} onClick={() => onTimeRangeChange(value)}>
                        {timeRange === value && "✓ "}{label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
