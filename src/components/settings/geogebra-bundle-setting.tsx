"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, HardDrive, Loader2, RefreshCw, Trash2, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { resetGeoGebraLoaderCache } from "@/lib/geogebra-loader";

interface BundleStatusResponse {
    installed: boolean;
    phase: "idle" | "downloading" | "extracting" | "error";
    percent: number;
    downloadedBytes: number;
    totalBytes: number;
    sizeBytes: number;
    version: string | null;
    downloadedAt: string | null;
    cacheDir: string;
    error: string | null;
    canManage: boolean;
}

function formatMB(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * 设置页：GeoGebra 离线包管理（下载到本地 userData 数据目录，未下载时自动回退在线版）
 */
export function GeogebraBundleSetting() {
    const { t } = useLanguage();
    const [status, setStatus] = useState<BundleStatusResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);

    const fetchStatus = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const data = await apiClient.get<BundleStatusResponse>("/api/geogebra-bundle/status");
            setStatus((prev) => {
                if (prev && prev.installed !== data.installed) {
                    resetGeoGebraLoaderCache();
                }
                return data;
            });
        } catch (err) {
            frontendLogger.error("[GeogebraBundleSetting]", "Failed to fetch bundle status", { error: err });
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：加载 GeoGebra 离线包状态
        fetchStatus();
    }, [fetchStatus]);

    const isWorking = status?.phase === "downloading" || status?.phase === "extracting";

    useEffect(() => {
        if (!isWorking) return;
        const timer = window.setInterval(() => {
            fetchStatus(true);
        }, 1200);
        return () => window.clearInterval(timer);
    }, [isWorking, fetchStatus]);

    const handleDownload = async () => {
        if (busy || isWorking) return;
        setBusy(true);
        try {
            const data = await apiClient.post<BundleStatusResponse>("/api/geogebra-bundle/download", {});
            setStatus(data);
        } catch (err) {
            frontendLogger.error("[GeogebraBundleSetting]", "Failed to start download", { error: err });
            toast.error(t.settings.geogebraBundle.downloadFailed);
        } finally {
            setBusy(false);
        }
    };

    const handleRemove = async () => {
        if (busy) return;
        const confirmed = await confirmDialog(
            isWorking
                ? t.settings.geogebraBundle.cancelConfirm
                : t.settings.geogebraBundle.removeConfirm,
            { destructive: true }
        );
        if (!confirmed) return;
        setBusy(true);
        try {
            const data = await apiClient.delete<BundleStatusResponse>("/api/geogebra-bundle");
            setStatus(data);
            resetGeoGebraLoaderCache();
            toast.success(
                isWorking
                    ? t.settings.geogebraBundle.cancelled
                    : t.settings.geogebraBundle.removed
            );
        } catch (err) {
            frontendLogger.error("[GeogebraBundleSetting]", "Failed to remove bundle", { error: err });
            toast.error(t.settings.geogebraBundle.removeFailed);
        } finally {
            setBusy(false);
        }
    };

    const copy = t.settings.geogebraBundle;

    return (
        <div className="space-y-3 border-t pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                    <Label className="flex items-center gap-1.5">
                        <HardDrive className="h-4 w-4 text-emerald-600" />
                        {copy.title}
                    </Label>
                    <p className="text-xs text-muted-foreground">{copy.desc}</p>
                </div>

                {status && (
                    <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            status.installed
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "bg-muted text-muted-foreground"
                        }`}
                    >
                        {status.installed ? (
                            <CheckCircle2 className="h-3 w-3" />
                        ) : (
                            <Wifi className="h-3 w-3" />
                        )}
                        {status.installed ? copy.statusInstalled : copy.statusOnline}
                    </span>
                )}
            </div>

            {loading && !status ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{copy.checking}</span>
                </div>
            ) : status ? (
                <div className="space-y-2.5 rounded-lg border bg-background/70 p-3 text-xs">
                    {status.installed && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                            <span>
                                {copy.sizeLabel}: <strong className="text-foreground">{formatMB(status.sizeBytes)}</strong>
                            </span>
                            {status.version && (
                                <span>
                                    {copy.versionLabel}: <strong className="text-foreground">{status.version}</strong>
                                </span>
                            )}
                            {status.downloadedAt && (
                                <span>
                                    {copy.updatedLabel}: {new Date(status.downloadedAt).toLocaleDateString()}
                                </span>
                            )}
                        </div>
                    )}

                    <div className="text-[11px] text-muted-foreground break-all">
                        {copy.cacheDirLabel}: <code className="font-mono">{status.cacheDir}</code>
                    </div>

                    {isWorking && (
                        <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between text-[11px]">
                                <span className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                    {status.phase === "extracting" ? copy.extracting : copy.downloading}
                                </span>
                                <span className="font-mono text-muted-foreground">
                                    {status.phase === "downloading" && status.totalBytes > 0
                                        ? `${status.percent}% (${formatMB(status.downloadedBytes)} / ${formatMB(status.totalBytes)})`
                                        : `${status.percent}%`}
                                </span>
                            </div>
                            <Progress value={status.percent} className="h-2" />
                        </div>
                    )}

                    {status.phase === "error" && status.error && (
                        <p className="text-[11px] text-destructive">
                            {copy.downloadFailed}（{status.error}）
                        </p>
                    )}

                    {status.canManage && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            {!isWorking && (
                                <Button
                                    type="button"
                                    variant={status.installed ? "outline" : "default"}
                                    size="sm"
                                    onClick={handleDownload}
                                    disabled={busy}
                                    className="h-8 gap-1.5 text-xs"
                                >
                                    {busy ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : status.installed ? (
                                        <RefreshCw className="h-3.5 w-3.5" />
                                    ) : (
                                        <Download className="h-3.5 w-3.5" />
                                    )}
                                    {status.installed ? copy.redownload : copy.download}
                                </Button>
                            )}
                            {(status.installed || isWorking) && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleRemove}
                                    disabled={busy}
                                    className="h-8 gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    {isWorking ? copy.cancelDownload : copy.remove}
                                </Button>
                            )}
                        </div>
                    )}

                    <p className="text-[11px] text-muted-foreground leading-relaxed pt-0.5">
                        {copy.licenseNote}
                    </p>
                </div>
            ) : null}
        </div>
    );
}
