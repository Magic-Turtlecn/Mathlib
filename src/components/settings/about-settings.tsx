"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ExternalLink, Github, History, Info, MessageSquareText, RefreshCw, ScrollText } from "lucide-react";
import { CHANGELOG_OPEN_EVENT } from "@/components/changelog-dialog";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { PROJECT_REPO_URL } from "@/lib/constants/project";
import { getDesktopAppBridge } from "@/lib/desktop-app";
import type { DesktopAppBridge } from "@/lib/desktop-app";

const subscribeNothing = () => () => undefined;

/** 关于：版本号与项目链接 */
export function AboutSettings() {
    const { t } = useLanguage();
    const [version, setVersion] = useState("");
    const desktopBridge = useSyncExternalStore<DesktopAppBridge | null>(subscribeNothing, getDesktopAppBridge, () => null);

    useEffect(() => {
        fetch("/api/version")
            .then((res) => res.json())
            .then((data) => setVersion(data.version))
            .catch(() => {});
    }, []);

    const links = [
        { href: PROJECT_REPO_URL, icon: Github, label: t.settings?.about?.github || "GitHub 仓库" },
        { href: `${PROJECT_REPO_URL}/releases`, icon: ScrollText, label: t.settings?.about?.releaseNotes || "版本说明" },
        { href: `${PROJECT_REPO_URL}/issues`, icon: MessageSquareText, label: t.settings?.about?.feedback || "问题反馈" },
    ];

    return (
        <div className="flex flex-col items-center justify-center space-y-6 py-8 text-center bg-muted/30 rounded-lg border">
            <div className="space-y-2">
                <h3 className="text-2xl font-bold">{t.app?.title || "Mathlib"}</h3>
                <p className="text-muted-foreground text-sm">
                    {t.settings?.about?.desc || "基于 AI 的初中数学题库与知识库系统"}
                </p>
            </div>

            <div className="flex items-center space-x-2 text-sm text-muted-foreground border px-4 py-2 rounded-full bg-background">
                <Info className="h-4 w-4" />
                <span>{t.settings?.about?.version || "版本"}: v{version || "unknown"}</span>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-4 w-full sm:w-auto px-4 sm:px-0">
                <Button
                    type="button"
                    variant="outline"
                    className="gap-2 w-full sm:w-auto"
                    onClick={() => window.dispatchEvent(new CustomEvent(CHANGELOG_OPEN_EVENT))}
                >
                    <History className="h-4 w-4" />
                    {t.settings?.about?.localChangelog || "更新日志"}
                </Button>
                {desktopBridge && (
                    <Button
                        type="button"
                        variant="outline"
                        className="gap-2 w-full sm:w-auto"
                        onClick={() => void desktopBridge.checkForUpdates()}
                    >
                        <RefreshCw className="h-4 w-4" />
                        {t.settings?.about?.checkUpdates || "检查更新"}
                    </Button>
                )}
                {links.map(({ href, icon: Icon, label }) => (
                    <Button key={href} variant="outline" asChild className="gap-2 w-full sm:w-auto">
                        <a href={href} target="_blank" rel="noopener noreferrer">
                            <Icon className="h-4 w-4" />
                            {label}
                            <ExternalLink className="h-3 w-3 ml-1 opacity-50" />
                        </a>
                    </Button>
                ))}
            </div>

            <p className="text-xs text-muted-foreground mt-4">
                {t.settings?.about?.copyright || "© 2026 Mathlib · MIT License"}
            </p>
        </div>
    );
}
