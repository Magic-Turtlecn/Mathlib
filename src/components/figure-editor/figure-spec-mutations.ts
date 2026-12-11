import {
    computeSegmentLengthAndAngle,
    type FigurePoint,
    type FigureSpec,
} from "@/lib/figure-spec";
import type { FigureSelection } from "./types";

/**
 * 重命名顶点，并同步更新线段、圆、弧上的点引用；若名称与其他顶点冲突则仅更新显示标签。
 */
export function renamePointInSpec(
    spec: FigureSpec,
    index: number,
    rawNewName: string
): FigureSpec | null {
    const newName = rawNewName.trim();
    const oldPt = spec.points[index];
    if (!oldPt || !newName) return null;

    const oldDisplay = oldPt.label !== undefined && oldPt.label !== "" ? oldPt.label : oldPt.id;
    if (newName === oldPt.id && (oldPt.label === undefined || oldPt.label === oldPt.id)) {
        return null;
    }

    const hasCollision = spec.points.some((p, i) => i !== index && p.id === newName);
    if (hasCollision) {
        if (oldDisplay === newName && oldPt.label === newName) return null;
        const nextPoints = spec.points.map((p, i) =>
            i === index ? { ...p, label: newName } : p
        );
        return { ...spec, points: nextPoints };
    }

    const oldId = oldPt.id;
    const nextPoints = spec.points.map((p, i) => {
        if (i !== index) return p;
        const nextPt: FigurePoint = { ...p, id: newName };
        delete nextPt.label;
        return nextPt;
    });
    const nextSegments = spec.segments.map((s) => ({
        ...s,
        from: s.from === oldId ? newName : s.from,
        to: s.to === oldId ? newName : s.to,
    }));
    const nextCircles = spec.circles.map((c) => ({
        ...c,
        ...(c.center === oldId ? { center: newName } : {}),
        ...(c.through === oldId ? { through: newName } : {}),
    }));
    const nextArcs = spec.arcs.map((a) => ({
        ...a,
        ...(a.center === oldId ? { center: newName } : {}),
        ...(a.through === oldId ? { through: newName } : {}),
    }));

    return {
        ...spec,
        points: nextPoints,
        segments: nextSegments,
        circles: nextCircles,
        arcs: nextArcs,
    };
}

/**
 * 删除指定选中的图元（删除点时会一并清理关联线段及以该点为圆心的圆/弧）。
 */
export function removeSelectionFromSpec(
    spec: FigureSpec,
    target: NonNullable<FigureSelection>
): FigureSpec {
    switch (target.kind) {
        case "point": {
            const pt = spec.points[target.index];
            if (!pt) return spec;
            return {
                ...spec,
                points: spec.points.filter((_, i) => i !== target.index),
                segments: spec.segments.filter((s) => s.from !== pt.id && s.to !== pt.id),
                circles: spec.circles.filter((c) => c.center !== pt.id),
                arcs: spec.arcs.filter((a) => a.center !== pt.id),
            };
        }
        case "segment":
            return {
                ...spec,
                segments: spec.segments.filter((_, i) => i !== target.index),
            };
        case "circle":
            return {
                ...spec,
                circles: spec.circles.filter((_, i) => i !== target.index),
            };
        case "arc":
            return {
                ...spec,
                arcs: spec.arcs.filter((_, i) => i !== target.index),
            };
        case "curve":
            return {
                ...spec,
                curves: (spec.curves ?? []).filter((_, i) => i !== target.index),
            };
        case "label":
            return {
                ...spec,
                labels: spec.labels.filter((_, i) => i !== target.index),
            };
        case "axes":
            return {
                ...spec,
                axes: null,
            };
    }
}

/**
 * 为底部状态栏生成当前选中图元的简短摘要文本。
 */
export function formatSelectionSummary(
    spec: FigureSpec,
    selection: NonNullable<FigureSelection>
): string {
    switch (selection.kind) {
        case "point": {
            const pt = spec.points[selection.index];
            if (!pt) return "点";
            const name = pt.label !== undefined && pt.label !== "" ? pt.label : pt.id;
            return `顶点 ${name || pt.id} (${Math.round(pt.x)}, ${Math.round(pt.y)})`;
        }
        case "segment": {
            const seg = spec.segments[selection.index];
            if (!seg) return "线段";
            const p1 = spec.points.find((p) => p.id === seg.from);
            const p2 = spec.points.find((p) => p.id === seg.to);
            if (p1 && p2) {
                const { length, angleDeg } = computeSegmentLengthAndAngle(p1, p2);
                return `线段 ${seg.from}${seg.to} (${Math.round(length)}px · ${Math.round(angleDeg)}°)`;
            }
            return `线段 ${seg.from}${seg.to}`;
        }
        case "circle": {
            const c = spec.circles[selection.index];
            if (!c) return "圆";
            return `圆${c.center ? ` (圆心 ${c.center})` : ""}`;
        }
        case "arc": {
            const a = spec.arcs[selection.index];
            if (!a) return "圆弧";
            return a.rightAngle ? "直角标记 ┐" : "角度弧";
        }
        case "curve":
            return `曲线 #${selection.index + 1}`;
        case "label": {
            const lbl = spec.labels[selection.index];
            return lbl ? `文本「${lbl.text}」` : "文本标注";
        }
        case "axes":
            return "平面直角坐标系";
    }
}
