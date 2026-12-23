"use client";

/** GeoGebra 小程序 API（列出项目用到的方法） */
export interface GgbApi {
    evalCommand(command: string): boolean;
    setSize(width: number, height: number): void;
    resetConstruction(): void;
    newConstruction?(): void;
    remove?: () => void;
    getAllObjectNames?(type?: string): string[];
    exportSVG?(callback: (svg: string | null) => void): void;
    getBase64?(callback: (base64: string) => void): void;
    setBase64?(base64: string, callback?: () => void): void;
    getGridVisible?(view?: number): boolean;
    setGridVisible?(visible: boolean): void;
    getAxesVisible?(view?: number): { x: boolean; y: boolean } | boolean;
    setAxesVisible?(xAxis: boolean, yAxis: boolean): void;
    setCoordSystem?(xmin: number, xmax: number, ymin: number, ymax: number): void;
    getValueString?(objName: string): string;
    undo?(): void;
    redo?(): void;
    isIndependent?(objName: string): boolean;
    setCustomToolBar?(toolbar: string): void;
    showToolBar?(show: boolean): void;
    showAlgebraInput?(show: boolean): void;
    // 命令中以 API 形式调用的其他方法（如 geogebra-demo.tsx 中的动态演示命令）
    [method: string]: unknown;
}

export interface GgbAppletInstance {
    inject(id: string): void;
    setHTML5Codebase?(codebase: string, offline?: boolean): void;
}

export interface GgbAppletConstructor {
    new (
        parameters: Record<string, unknown> & { appletOnLoad?: (api: GgbApi) => void },
        html5NoWebSimple?: boolean
    ): GgbAppletInstance;
}

declare global {
    interface Window {
        GGBApplet?: GgbAppletConstructor;
    }
}

export const GEOGEBRA_ONLINE_SCRIPT_URL = "https://www.geogebra.org/apps/deployggb.js";
const SCRIPT_ELEMENT_ATTR = "data-mathlib-ggb-script";

export interface GeogebraRuntimeInfo {
    source: "offline" | "online";
    codebaseUrl: string | null;
    version: string | null;
}

interface BundleStatusPayload {
    installed?: boolean;
    deployScriptUrl?: string | null;
    codebaseUrl?: string | null;
    version?: string | null;
}

let runtimePromise: Promise<GeogebraRuntimeInfo> | null = null;
let loadedScriptUrl: string | null = null;

function removeExistingScriptTags() {
    if (typeof document === "undefined") return;
    document.querySelectorAll(`script[${SCRIPT_ELEMENT_ATTR}]`).forEach((el) => el.remove());
}

function injectScript(src: string, timeoutMs = 15000): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        if (typeof document === "undefined") {
            reject(new Error("Browser environment required"));
            return;
        }
        const script = document.createElement("script");
        script.src = src;
        script.async = true;
        script.setAttribute(SCRIPT_ELEMENT_ATTR, src);

        const timer = window.setTimeout(() => {
            script.remove();
            reject(new Error(`Timeout loading ${src}`));
        }, timeoutMs);

        script.onload = () => {
            window.clearTimeout(timer);
            if (window.GGBApplet) {
                loadedScriptUrl = src;
                resolve();
            } else {
                script.remove();
                reject(new Error("GGBApplet not exposed after script load"));
            }
        };
        script.onerror = () => {
            window.clearTimeout(timer);
            script.remove();
            reject(new Error(`Failed to load ${src}`));
        };
        document.head.appendChild(script);
    });
}

async function fetchOfflineBundleStatus(): Promise<BundleStatusPayload | null> {
    try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3000);
        const res = await fetch("/api/geogebra-bundle/status", {
            cache: "no-store",
            signal: controller.signal,
        });
        window.clearTimeout(timer);
        if (!res.ok) return null;
        return (await res.json()) as BundleStatusPayload;
    } catch {
        return null;
    }
}

/** 清理脚本加载缓存（在设置页下载或删除离线包后调用，使下次打开生效） */
export function resetGeoGebraLoaderCache() {
    runtimePromise = null;
}

/**
 * 优先加载本地已缓存的 GeoGebra 离线包，未安装或加载失败时自动回退到官方在线 CDN。
 */
export function loadGeoGebraRuntime(): Promise<GeogebraRuntimeInfo> {
    if (runtimePromise) return runtimePromise;

    // 记录当前源是否加载失败，回退在线版时强制绕过离线缓存
    runtimePromise = (async (): Promise<GeogebraRuntimeInfo> => {
        const status = await fetchOfflineBundleStatus();
        const canUseOffline = Boolean(status?.installed && status.deployScriptUrl && status.codebaseUrl);

        if (canUseOffline && status?.deployScriptUrl && status.codebaseUrl) {
            try {
                if (loadedScriptUrl !== status.deployScriptUrl || !window.GGBApplet) {
                    removeExistingScriptTags();
                    window.GGBApplet = undefined;
                    await injectScript(status.deployScriptUrl, 10000);
                }
                return {
                    source: "offline",
                    codebaseUrl: status.codebaseUrl,
                    version: status.version ?? null,
                };
            } catch {
                // 本地离线包异常时自动回退在线 CDN
            }
        }

        if (loadedScriptUrl !== GEOGEBRA_ONLINE_SCRIPT_URL || !window.GGBApplet) {
            removeExistingScriptTags();
            window.GGBApplet = undefined;
            await injectScript(GEOGEBRA_ONLINE_SCRIPT_URL, 20000);
        }
        return {
            source: "online",
            codebaseUrl: null,
            version: null,
        };
    })().catch((err) => {
        runtimePromise = null;
        throw err;
    });

    return runtimePromise;
}
