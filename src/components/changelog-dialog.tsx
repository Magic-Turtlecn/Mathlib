"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import type { ChangelogRelease, ChangelogResponsePayload } from "@/lib/changelog";

export const CHANGELOG_OPEN_EVENT = "mathlib:open-changelog";
export const SEEN_VERSION_STORAGE_KEY = "mathlib_seen_changelog_version";

function readLocalSeenVersion(): string | null {
    try {
        return typeof window !== "undefined" ? window.localStorage.getItem(SEEN_VERSION_STORAGE_KEY) : null;
    } catch {
        return null;
    }
}

function writeLocalSeenVersion(version: string): void {
    try {
        if (typeof window !== "undefined") {
            window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, version);
        }
    } catch {
        // 隐私模式或受限环境忽略本地存储失败，依靠服务端 changelog-state.json 持久化
    }
}

function ReleaseBody({ release }: { release: ChangelogRelease }) {
    if (release.sections.length > 0) {
        return (
            <div className="space-y-3">
                {release.sections.map((section) => (
                    <div key={section.title} className="space-y-1.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            {section.title}
                        </h4>
                        <ul className="space-y-1 text-sm text-foreground">
                            {section.items.map((item, idx) => (
                                <li key={idx} className="flex items-start gap-2">
                                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
                                    <span className="leading-relaxed">{item}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
        );
    }
    return <MarkdownRenderer content={release.markdown} />;
}

/**
 * 全局更新日志弹窗：
 * 1. 软件升级后首次进入主界面时自动弹出一次当前版本的更新说明；
 * 2. 确认关闭后同时写入服务端配置目录与 localStorage，同版本不再重复打扰；
 * 3. 可在「设置 → 关于」通过事件随时手动重新打开查看所有版本改动。
 */
export function ChangelogDialog() {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const [payload, setPayload] = useState<ChangelogResponsePayload | null>(null);
    const [showHistory, setShowHistory] = useState(false);

    const fetchChangelog = useCallback(async (allowAutoPopup: boolean) => {
        try {
            const res = await fetch("/api/changelog", { cache: "no-store" });
            if (!res.ok) return;
            const data = (await res.json()) as ChangelogResponsePayload;
            setPayload(data);

            const isAutomatedBrowser = typeof navigator !== "undefined" && navigator.webdriver === true;
            if (!allowAutoPopup || isAutomatedBrowser || !data.shouldShowPopup || !data.currentRelease) {
                return;
            }
            const localSeen = readLocalSeenVersion();
            if (localSeen && localSeen === data.version) {
                return;
            }
            setOpen(true);
        } catch {
            // 网络或初始化异常时不阻断主界面使用
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void fetchChangelog(true);
        }, 200);
        return () => window.clearTimeout(timer);
    }, [fetchChangelog]);

    useEffect(() => {
        const handleManualOpen = () => {
            setShowHistory(false);
            setOpen(true);
            if (!payload) {
                void fetchChangelog(false);
            }
        };
        window.addEventListener(CHANGELOG_OPEN_EVENT, handleManualOpen);
        return () => window.removeEventListener(CHANGELOG_OPEN_EVENT, handleManualOpen);
    }, [fetchChangelog, payload]);

    const acknowledgeAndClose = () => {
        setOpen(false);
        if (!payload?.version) return;
        writeLocalSeenVersion(payload.version);
        setPayload((prev) => (prev ? { ...prev, seenVersion: prev.version, shouldShowPopup: false } : prev));
        fetch("/api/changelog", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version: payload.version }),
        }).catch(() => {});
    };

    const currentRelease = payload?.currentRelease;
    const historyReleases = (payload?.releases ?? []).filter((rel) => rel.version !== currentRelease?.version);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) acknowledgeAndClose(); else setOpen(true); }}>
            <DialogContent className="max-w-lg max-h-[85vh] flex flex-col gap-4">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Sparkles className="h-5 w-5 text-primary" />
                        <span>{t.changelog?.title || "版本更新说明"}</span>
                        {payload?.version && (
                            <Badge variant="secondary" className="font-mono text-xs">
                                v{payload.version}
                            </Badge>
                        )}
                    </DialogTitle>
                    <DialogDescription>
                        {t.changelog?.subtitle || "欢迎使用新版本，本次更新主要包含以下改进："}
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto pr-1 space-y-4">
                    {currentRelease ? (
                        <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span className="font-semibold text-foreground">
                                    v{currentRelease.version}
                                </span>
                                {currentRelease.date && <span>{currentRelease.date}</span>}
                            </div>
                            <ReleaseBody release={currentRelease} />
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground py-4 text-center">
                            {t.changelog?.empty || "当前版本暂无详细更新日志。"}
                        </p>
                    )}

                    {historyReleases.length > 0 && (
                        <div className="space-y-2">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="w-full justify-between text-xs text-muted-foreground"
                                onClick={() => setShowHistory((prev) => !prev)}
                            >
                                <span>{t.changelog?.history || "历史版本更新"} ({historyReleases.length})</span>
                                {showHistory ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </Button>
                            {showHistory && (
                                <div className="space-y-3">
                                    {historyReleases.map((rel) => (
                                        <div key={rel.version} className="rounded-lg border p-3 space-y-2">
                                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                                <span className="font-semibold text-foreground">v{rel.version}</span>
                                                {rel.date && <span>{rel.date}</span>}
                                            </div>
                                            <ReleaseBody release={rel} />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button type="button" onClick={acknowledgeAndClose} className="w-full sm:w-auto">
                        {t.changelog?.confirm || "我知道了"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
