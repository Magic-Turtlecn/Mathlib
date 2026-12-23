"use client";

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import {
    Loader2,
    RotateCcw,
    RefreshCw,
    SlidersHorizontal,
    Sparkles,
    Wifi,
    WifiOff,
    Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { parseGeogebraCommands, runGeogebraCommands } from "@/lib/geogebra-commands";
import { loadGeoGebraRuntime, type GgbApi, type GeogebraRuntimeInfo } from "@/lib/geogebra-loader";
import { sanitizeFigureGgb } from "@/lib/figure-svg";
import { normalizeGeoGebraSvg } from "./geogebra-svg-utils";

export interface GeogebraExportResult {
    figureSvg: string | null;
    figureGgb: string | null;
    /** 3D 视图无法直接导出 SVG 时为 true */
    unsupported3d?: boolean;
}

export interface GeogebraGenerateResult {
    commands: string[] | null;
    message?: string;
}

export interface GeogebraFigureEditorHandle {
    exportFigure: () => Promise<GeogebraExportResult>;
    isReady: () => boolean;
}

interface GeogebraFigureEditorProps {
    initialGgb?: string | null;
    initialSvg?: string | null;
    initialCommands?: string | null;
    onGenerateCommands?: () => Promise<GeogebraGenerateResult>;
    height?: number;
    fillHeight?: boolean;
    onReadyChange?: (ready: boolean) => void;
}

function callExportSvg(api: GgbApi): Promise<string | null> {
    return new Promise((resolve) => {
        if (typeof api.exportSVG !== "function") {
            resolve(null);
            return;
        }
        try {
            api.exportSVG((svg) => resolve(typeof svg === "string" ? svg : null));
        } catch {
            resolve(null);
        }
    });
}

function callGetBase64(api: GgbApi): Promise<string | null> {
    return new Promise((resolve) => {
        if (typeof api.getBase64 !== "function") {
            resolve(null);
            return;
        }
        try {
            api.getBase64((base64) => resolve(typeof base64 === "string" && base64.trim() ? base64.trim() : null));
        } catch {
            resolve(null);
        }
    });
}

function resizeAppletToContainer(host: HTMLDivElement | null, api: GgbApi | null, fallbackHeight: number) {
    if (!host) return;
    const width = Math.max(320, Math.floor(host.clientWidth || 1000));
    const height = Math.max(320, Math.floor(host.clientHeight || fallbackHeight));
    const ggbDiv = host.firstElementChild as HTMLElement | null;
    if (ggbDiv) {
        ggbDiv.style.width = "100%";
        ggbDiv.style.height = `${height}px`;
    }
    try {
        api?.setSize(width, height);
    } catch {
        // 忽略组件卸载阶段的尺寸更新异常
    }
}

/**
 * 嵌入式完整原版 GeoGebra Classic 编辑器：
 * - 固定使用完整原版 Classic 界面（完整工具栏、顶部菜单栏、代数区与样式栏）
 * - 支持一键载入已有 AI GeoGebra 命令或调用 AI 生成底稿后手动微调
 * - 优先使用本地已缓存的离线包，未下载或异常时自动回退官方在线 CDN
 */
export const GeogebraFigureEditor = forwardRef<GeogebraFigureEditorHandle, GeogebraFigureEditorProps>(
    function GeogebraFigureEditor(
        {
            initialGgb,
            initialSvg,
            initialCommands,
            onGenerateCommands,
            height = 600,
            fillHeight = true,
            onReadyChange,
        },
        ref
    ) {
        const { t, language } = useLanguage();
        const containerRef = useRef<HTMLDivElement>(null);
        const ggbHostRef = useRef<HTMLDivElement>(null);
        const apiRef = useRef<GgbApi | null>(null);
        const lastSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
        const reactId = useId();
        const appletIdRef = useRef(`ggb-edit-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`);

        const [loading, setLoading] = useState(true);
        const [error, setError] = useState<string | null>(null);
        const [runtimeInfo, setRuntimeInfo] = useState<GeogebraRuntimeInfo | null>(null);
        const [cropWhitespace, setCropWhitespace] = useState(true);
        const [reloadNonce, setReloadNonce] = useState(0);
        const [availableCommands, setAvailableCommands] = useState<string[]>(() =>
            parseGeogebraCommands(initialCommands)
        );
        const [generating, setGenerating] = useState(false);

        const isLegacySvgOnly = Boolean(initialSvg && !initialGgb);

        useEffect(() => {
            setAvailableCommands(parseGeogebraCommands(initialCommands));
        }, [initialCommands]);

        const setReady = useCallback(
            (ready: boolean) => {
                setLoading(!ready);
                onReadyChange?.(ready);
            },
            [onReadyChange]
        );

        const applyCommandsToCanvas = useCallback(
            async (cmds: string[], askBeforeOverwrite: boolean) => {
                const api = apiRef.current;
                if (!api || cmds.length === 0) return;
                const existingObjects =
                    typeof api.getAllObjectNames === "function" ? api.getAllObjectNames() : [];
                if (askBeforeOverwrite && Array.isArray(existingObjects) && existingObjects.length > 0) {
                    const confirmed = await confirmDialog(t.geogebraEditor.overwriteConfirm);
                    if (!confirmed) return;
                }
                try {
                    if (typeof api.newConstruction === "function") {
                        api.newConstruction();
                    } else {
                        api.resetConstruction();
                    }
                } catch {
                    // 忽略重置异常，继续执行命令
                }
                const result = runGeogebraCommands(api, cmds);
                if (result.succeeded === 0) {
                    toast.error(t.geogebraEditor.draftApplyFailed);
                } else if (result.failed.length > 0) {
                    toast.warning(
                        t.geogebraEditor.draftAppliedPartial
                            .replace("{ok}", String(result.succeeded))
                            .replace("{fail}", String(result.failed.length))
                    );
                } else {
                    toast.success(
                        t.geogebraEditor.draftApplied.replace("{ok}", String(result.succeeded))
                    );
                }
            },
            [t]
        );

        const handleLoadDraft = async () => {
            if (availableCommands.length === 0 || loading || generating) return;
            await applyCommandsToCanvas(availableCommands, true);
        };

        const handleGenerateDraft = async () => {
            if (!onGenerateCommands || loading || generating) return;
            const api = apiRef.current;
            const existingObjects =
                api && typeof api.getAllObjectNames === "function" ? api.getAllObjectNames() : [];
            if (Array.isArray(existingObjects) && existingObjects.length > 0) {
                const confirmed = await confirmDialog(t.geogebraEditor.overwriteConfirm);
                if (!confirmed) return;
            }
            setGenerating(true);
            try {
                const result = await onGenerateCommands();
                const cmds = result.commands ? parseGeogebraCommands(result.commands) : [];
                if (cmds.length === 0) {
                    toast.warning(result.message || t.geogebra.notSuitable);
                    return;
                }
                setAvailableCommands(cmds);
                await applyCommandsToCanvas(cmds, false);
            } catch (err) {
                frontendLogger.error("[GeogebraEditor]", "Generate draft failed", { error: err });
                toast.error(t.geogebra.analyzeFailed);
            } finally {
                setGenerating(false);
            }
        };

        useImperativeHandle(
            ref,
            () => ({
                isReady: () => Boolean(apiRef.current && !loading),
                exportFigure: async () => {
                    const api = apiRef.current;
                    if (!api) {
                        return { figureSvg: null, figureGgb: null };
                    }
                    const objectNames = typeof api.getAllObjectNames === "function" ? api.getAllObjectNames() : null;
                    if (Array.isArray(objectNames) && objectNames.length === 0) {
                        return { figureSvg: null, figureGgb: null };
                    }
                    const [rawSvg, rawGgb] = await Promise.all([callExportSvg(api), callGetBase64(api)]);
                    if (rawSvg === null && Array.isArray(objectNames) && objectNames.length > 0) {
                        return {
                            figureSvg: null,
                            figureGgb: sanitizeFigureGgb(rawGgb),
                            unsupported3d: true,
                        };
                    }
                    const normalizedSvg = normalizeGeoGebraSvg(rawSvg, { crop: cropWhitespace });
                    const sanitizedGgb = normalizedSvg ? sanitizeFigureGgb(rawGgb) : null;
                    return {
                        figureSvg: normalizedSvg,
                        figureGgb: sanitizedGgb,
                    };
                },
            }),
            [cropWhitespace, loading]
        );

        useEffect(() => {
            if (typeof window === "undefined") return;
            let dead = false;
            let loadTimer: number | null = null;
            const host = ggbHostRef.current;
            const appletId = appletIdRef.current;

            setError(null);
            setReady(false);

            loadGeoGebraRuntime()
                .then((info) => {
                    if (dead || !host) return;
                    setRuntimeInfo(info);
                    const GGBApplet = window.GGBApplet;
                    if (!GGBApplet) {
                        setError(t.geogebra.notLoaded);
                        setReady(false);
                        setLoading(false);
                        return;
                    }

                    const initWidth = Math.max(320, Math.floor(host.clientWidth || 1000));
                    const initHeight = Math.max(320, Math.floor(host.clientHeight || height));
                    host.innerHTML = `<div id="${appletId}" style="width:100%;height:${initHeight}px"></div>`;

                    loadTimer = window.setTimeout(() => {
                        if (dead) return;
                        frontendLogger.error("[GeogebraEditor]", "Applet load timeout", { source: info.source });
                        setError(t.geogebraEditor.loadFailed);
                        setLoading(false);
                    }, 20000);

                    const clearLoadTimer = () => {
                        if (loadTimer !== null) {
                            window.clearTimeout(loadTimer);
                            loadTimer = null;
                        }
                    };

                    const params: Record<string, unknown> & { appletOnLoad?: (api: GgbApi) => void } = {
                        id: appletId,
                        appName: "classic",
                        width: initWidth,
                        height: initHeight,
                        language: "zh",
                        // 固定使用完整原版 GeoGebra Classic（完整工具栏、菜单栏、代数区、样式栏、快捷键）
                        showToolBar: true,
                        showToolBarHelp: true,
                        showMenuBar: true,
                        showAlgebraInput: true,
                        allowStyleBar: true,
                        showResetIcon: false,
                        enableRightClick: true,
                        enableUndoRedo: true,
                        enableLabelDrags: true,
                        enableShiftDragZoom: true,
                        errorDialogsActive: true,
                        preventFocus: false,
                        showKeyboardOnFocus: false,
                        perspective: "AG",
                        appletOnLoad: (api: GgbApi) => {
                            if (dead) return;
                            clearLoadTimer();
                            apiRef.current = api;
                            lastSizeRef.current = { width: initWidth, height: initHeight };
                            resizeAppletToContainer(host, api, height);
                            if (initialGgb && typeof api.setBase64 === "function") {
                                api.setBase64(initialGgb, () => {
                                    if (dead) return;
                                    setReady(true);
                                });
                            } else {
                                // 新建画布默认隐藏坐标轴与网格，保持纯白画布清爽；需要时可在右上角样式栏开启
                                try {
                                    api.setAxesVisible?.(false, false);
                                    api.setGridVisible?.(false);
                                } catch {
                                    // 忽略初始显示状态设置失败
                                }
                                setReady(true);
                            }
                        },
                    };

                    try {
                        const applet = new GGBApplet(params, true);
                        if (info.source === "offline" && info.codebaseUrl && typeof applet.setHTML5Codebase === "function") {
                            applet.setHTML5Codebase(info.codebaseUrl, true);
                        }
                        applet.inject(appletId);
                    } catch (e) {
                        clearLoadTimer();
                        frontendLogger.error("[GeogebraEditor]", "Init failed", { error: e });
                        if (!dead) {
                            setError(t.geogebra.initFailed);
                            setLoading(false);
                        }
                    }
                })
                .catch((e) => {
                    frontendLogger.error("[GeogebraEditor]", "Runtime load failed", { error: e });
                    if (!dead) {
                        setError(t.geogebraEditor.loadFailed);
                        setLoading(false);
                    }
                });

            return () => {
                dead = true;
                if (loadTimer !== null) {
                    window.clearTimeout(loadTimer);
                    loadTimer = null;
                }
                try {
                    apiRef.current?.remove?.();
                } catch (e) {
                    frontendLogger.warn("[GeogebraEditor]", "Cleanup failed", { error: e });
                }
                apiRef.current = null;
                if (host) {
                    host.innerHTML = "";
                }
            };
            // 仅在语言、初始工程或手动重试时重建 Applet
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [initialGgb, language, reloadNonce]);

        useEffect(() => {
            const container = containerRef.current;
            if (!container || typeof ResizeObserver === "undefined") return;
            let rafId: number | null = null;
            const observer = new ResizeObserver(() => {
                if (rafId !== null) window.cancelAnimationFrame(rafId);
                rafId = window.requestAnimationFrame(() => {
                    rafId = null;
                    const host = ggbHostRef.current;
                    const api = apiRef.current;
                    if (!host || !api) return;
                    const nextW = Math.max(320, Math.floor(host.clientWidth || 1000));
                    const nextH = Math.max(320, Math.floor(host.clientHeight || height));
                    const prev = lastSizeRef.current;
                    if (Math.abs(nextW - prev.width) < 2 && Math.abs(nextH - prev.height) < 2) {
                        return;
                    }
                    lastSizeRef.current = { width: nextW, height: nextH };
                    resizeAppletToContainer(host, api, height);
                });
            });
            observer.observe(container);
            return () => {
                if (rafId !== null) window.cancelAnimationFrame(rafId);
                observer.disconnect();
            };
        }, [height]);

        const handleClear = () => {
            const api = apiRef.current;
            if (!api) return;
            try {
                if (typeof api.newConstruction === "function") {
                    api.newConstruction();
                } else {
                    api.resetConstruction();
                }
                api.setAxesVisible?.(false, false);
                api.setGridVisible?.(false);
            } catch (e) {
                frontendLogger.warn("[GeogebraEditor]", "Clear failed", { error: e });
            }
        };

        return (
            <div
                ref={containerRef}
                className={fillHeight ? "flex flex-col h-full min-h-0 gap-1.5" : "flex flex-col gap-1.5"}
            >
                {/* 精简顶栏：AI 底稿载入/生成、导出裁边开关、来源状态与清空 */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-2.5 py-1 shrink-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {availableCommands.length > 0 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleLoadDraft}
                                disabled={loading || generating}
                                className="h-7 px-2.5 text-xs gap-1 border-indigo-500/40 text-indigo-700 hover:bg-indigo-500/10 dark:text-indigo-300"
                            >
                                <Wand2 className="h-3.5 w-3.5" />
                                <span>{t.geogebraEditor.loadDraft}</span>
                            </Button>
                        )}
                        {onGenerateCommands && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleGenerateDraft}
                                disabled={loading || generating}
                                className="h-7 px-2.5 text-xs gap-1 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                            >
                                {generating ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Sparkles className="h-3.5 w-3.5" />
                                )}
                                <span>
                                    {generating
                                        ? t.geogebraEditor.generatingDraft
                                        : availableCommands.length > 0
                                        ? t.geogebraEditor.regenerateDraft
                                        : t.geogebraEditor.generateDraft}
                                </span>
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant={cropWhitespace ? "secondary" : "ghost"}
                            size="sm"
                            onClick={() => setCropWhitespace((prev) => !prev)}
                            className="h-7 px-2 text-xs gap-1"
                            title={t.geogebraEditor.cropHint}
                        >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>{t.geogebraEditor.crop}</span>
                        </Button>
                    </div>

                    <div className="flex items-center gap-2">
                        {runtimeInfo && (
                            <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                    runtimeInfo.source === "offline"
                                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                }`}
                            >
                                {runtimeInfo.source === "offline" ? (
                                    <WifiOff className="h-3 w-3" />
                                ) : (
                                    <Wifi className="h-3 w-3" />
                                )}
                                {runtimeInfo.source === "offline"
                                    ? t.geogebraEditor.sourceOffline
                                    : t.geogebraEditor.sourceOnline}
                            </span>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleClear}
                            disabled={loading || generating}
                            className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-destructive"
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{t.geogebraEditor.clear}</span>
                        </Button>
                    </div>
                </div>

                {isLegacySvgOnly && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-800 dark:text-amber-200 shrink-0">
                        {t.geogebraEditor.legacySvgNotice}
                    </div>
                )}

                {/* GeoGebra 主画布容器（内部禁止放置 React 子节点） */}
                <div
                    className={`relative rounded-lg border bg-white overflow-hidden ${
                        fillHeight ? "flex-1 min-h-[420px]" : ""
                    }`}
                    style={fillHeight ? undefined : { height }}
                >
                    <div ref={ggbHostRef} className="w-full h-full" />

                    {loading && !error && (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/90 text-foreground">
                            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                            <span className="text-sm font-medium">{t.geogebra.loading}</span>
                        </div>
                    )}

                    {error && (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/95 p-6 text-center">
                            <p className="text-sm text-destructive font-medium max-w-md">{error}</p>
                            <p className="text-xs text-muted-foreground max-w-md">
                                {t.geogebraEditor.offlineTip}
                            </p>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setReloadNonce((n) => n + 1)}
                                className="gap-1.5"
                            >
                                <RefreshCw className="h-3.5 w-3.5" />
                                {t.geogebraEditor.retry}
                            </Button>
                        </div>
                    )}
                </div>
            </div>
        );
    }
);
