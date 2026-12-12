"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";

interface NumericTextInputProps
    extends Omit<ComponentProps<typeof Input>, "type" | "value" | "onChange"> {
    value: number;
    onValueChange: (next: number) => void;
    min?: number;
    max?: number;
    integer?: boolean;
    decimals?: number;
    onEnterCommit?: () => void;
}

function formatNumericValue(value: number, integer?: boolean, decimals: number = 2): string {
    if (!Number.isFinite(value)) return "0";
    if (integer) return String(Math.round(value));
    const factor = 10 ** Math.max(0, decimals);
    const rounded = Math.round(value * factor) / factor;
    return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * 无浏览器增减箭头的纯文本数字输入框：
 * 允许自由清空、输入负号 "-"（如 "-8"）与小数点，不打断中间输入状态，失焦或回车时校验并回写合法范围。
 */
export function NumericTextInput({
    value,
    onValueChange,
    min,
    max,
    integer = false,
    decimals = 2,
    onEnterCommit,
    onFocus,
    onBlur,
    onKeyDown,
    ...rest
}: NumericTextInputProps) {
    const [draft, setDraft] = useState<string | null>(null);
    const formatted = formatNumericValue(value, integer, decimals);
    const shownValue = draft !== null ? draft : formatted;

    const commitDraft = (rawText: string) => {
        const trimmed = rawText.trim();
        if (!trimmed) return;
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) return;
        let next = integer ? Math.round(parsed) : parsed;
        if (min !== undefined) next = Math.max(min, next);
        if (max !== undefined) next = Math.min(max, next);
        onValueChange(next);
    };

    return (
        <Input
            {...rest}
            type="text"
            inputMode={integer ? "numeric" : "decimal"}
            value={shownValue}
            onFocus={(e) => {
                setDraft(formatted);
                onFocus?.(e);
            }}
            onChange={(e) => {
                const raw = e.target.value;
                setDraft(raw);
                const trimmed = raw.trim();
                if (
                    trimmed === "" ||
                    trimmed === "-" ||
                    trimmed === "+" ||
                    trimmed === "." ||
                    trimmed === "-." ||
                    trimmed === "+." ||
                    trimmed.endsWith(".")
                ) {
                    return;
                }
                const parsed = Number(trimmed);
                if (!Number.isFinite(parsed)) return;
                const next = integer ? Math.round(parsed) : parsed;
                if (min !== undefined && next < min) return;
                if (max !== undefined && next > max) return;
                onValueChange(next);
            }}
            onBlur={(e) => {
                if (draft !== null) {
                    commitDraft(draft);
                    setDraft(null);
                }
                onBlur?.(e);
            }}
            onKeyDown={(e) => {
                if (e.key === "Enter") {
                    if (draft !== null) {
                        commitDraft(draft);
                        setDraft(null);
                    }
                    onEnterCommit?.();
                }
                onKeyDown?.(e);
            }}
        />
    );
}
