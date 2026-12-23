"use client";

import { sanitizeFigureSvg } from "@/lib/figure-svg";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_CROP_PADDING = 16;

function parsePositiveNumber(raw: string | null): number | null {
    if (!raw) return null;
    const match = raw.trim().match(/^(\d*\.?\d+)/);
    if (!match) return null;
    const num = Number(match[1]);
    return Number.isFinite(num) && num > 0 ? num : null;
}

function isFullCanvasBackgroundRect(el: Element, canvasW: number, canvasH: number): boolean {
    if (el.tagName.toLowerCase() !== "rect") return false;
    const w = parsePositiveNumber(el.getAttribute("width")) ?? 0;
    const h = parsePositiveNumber(el.getAttribute("height")) ?? 0;
    if (w < canvasW * 0.9 || h < canvasH * 0.9) return false;
    const fill = (el.getAttribute("fill") || "").trim().toLowerCase();
    const style = (el.getAttribute("style") || "").toLowerCase();
    return (
        fill === "#ffffff" ||
        fill === "#fff" ||
        fill === "white" ||
        fill === "rgb(255,255,255)" ||
        fill === "rgb(255, 255, 255)" ||
        fill === "none" ||
        style.includes("fill:#fff") ||
        style.includes("fill: rgb(255, 255, 255)") ||
        style.includes("fill: white")
    );
}

/**
 * 紧贴可见图元裁剪 SVG 的 viewBox（跳过整张画布的纯白背景矩形）。
 * 在支持 getBBox 的浏览器中运行；异常或无有效图元时返回原 SVG。
 */
export function cropSvgToVisibleBounds(rawSvg: string, padding = DEFAULT_CROP_PADDING): string {
    if (typeof document === "undefined" || typeof DOMParser === "undefined") {
        return rawSvg;
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, "image/svg+xml");
    const svg = doc.querySelector("svg");
    if (!svg || doc.querySelector("parsererror")) {
        return rawSvg;
    }

    const vbAttr = svg.getAttribute("viewBox");
    let canvasW = parsePositiveNumber(svg.getAttribute("width")) ?? 0;
    let canvasH = parsePositiveNumber(svg.getAttribute("height")) ?? 0;
    if (vbAttr) {
        const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
            if (!canvasW) canvasW = parts[2];
            if (!canvasH) canvasH = parts[3];
        }
    }
    if (!canvasW || !canvasH) {
        return rawSvg;
    }

    const host = document.createElement("div");
    host.style.cssText =
        "position:fixed;left:-99999px;top:-99999px;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;";
    const clone = document.importNode(svg, true) as SVGSVGElement;
    clone.setAttribute("xmlns", SVG_NS);
    clone.setAttribute("width", String(canvasW));
    clone.setAttribute("height", String(canvasH));
    host.appendChild(clone);
    document.body.appendChild(host);

    try {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        const drawable = clone.querySelectorAll("path,line,polyline,polygon,circle,ellipse,rect,text");
        for (const el of drawable) {
            // 跳过 <defs>/<clipPath>/<mask> 中的定义节点
            if (el.closest("defs,clipPath,mask,pattern")) continue;
            if (isFullCanvasBackgroundRect(el, canvasW, canvasH)) continue;
            const style = window.getComputedStyle(el);
            if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
                continue;
            }
            const svgEl = el as SVGGraphicsElement;
            if (typeof svgEl.getBBox !== "function") continue;
            let bbox: DOMRect;
            try {
                bbox = svgEl.getBBox();
            } catch {
                continue;
            }
            if (!Number.isFinite(bbox.x) || !Number.isFinite(bbox.y) || (bbox.width <= 0 && bbox.height <= 0)) {
                continue;
            }
            minX = Math.min(minX, bbox.x);
            minY = Math.min(minY, bbox.y);
            maxX = Math.max(maxX, bbox.x + bbox.width);
            maxY = Math.max(maxY, bbox.y + bbox.height);
        }

        if (!Number.isFinite(minX) || !Number.isFinite(minY) || maxX <= minX || maxY <= minY) {
            return rawSvg;
        }

        const cropX = Math.max(0, Math.floor(minX - padding));
        const cropY = Math.max(0, Math.floor(minY - padding));
        const cropRight = Math.min(canvasW, Math.ceil(maxX + padding));
        const cropBottom = Math.min(canvasH, Math.ceil(maxY + padding));
        const cropW = Math.max(40, cropRight - cropX);
        const cropH = Math.max(40, cropBottom - cropY);

        // 若几乎等于整张画布，则无需重写
        if (cropW >= canvasW * 0.96 && cropH >= canvasH * 0.96) {
            return rawSvg;
        }

        svg.setAttribute("viewBox", `${cropX} ${cropY} ${cropW} ${cropH}`);
        svg.setAttribute("width", String(cropW));
        svg.setAttribute("height", String(cropH));

        return new XMLSerializer().serializeToString(svg);
    } catch {
        return rawSvg;
    } finally {
        host.remove();
    }
}

/** 对 GeoGebra 导出的 SVG 执行规范化、智能裁边与安全净化 */
export function normalizeGeoGebraSvg(rawSvg: string | null | undefined, options?: { crop?: boolean }): string | null {
    if (!rawSvg || typeof rawSvg !== "string") return null;
    const processed = options?.crop === false ? rawSvg : cropSvgToVisibleBounds(rawSvg);
    return sanitizeFigureSvg(processed);
}
