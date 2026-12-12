export type FigureTool =
    | "select"
    | "add-point"
    | "add-segment"
    | "add-angle"
    | "add-circle"
    | "add-curve"
    | "add-axes"
    | "add-label";

export type CurveDrawMode = "smooth" | "parabola";

export type FigureSelectionItem =
    | { kind: "point"; index: number }
    | { kind: "segment"; index: number }
    | { kind: "circle"; index: number }
    | { kind: "arc"; index: number }
    | { kind: "curve"; index: number }
    | { kind: "label"; index: number }
    | { kind: "axes" };

export type FigureSelection = FigureSelectionItem | null;

export const STROKE_WIDTH_OPTIONS = [
    { value: 1, label: "极细 1px" },
    { value: 1.5, label: "细 1.5px" },
    { value: 2, label: "标准 2px" },
    { value: 3, label: "粗 3px" },
    { value: 4, label: "加粗 4px" },
] as const;

export const DOT_RADIUS_OPTIONS = [
    { value: 1.5, label: "极小 1.5px" },
    { value: 2, label: "小 2px" },
    { value: 2.8, label: "标准 2.8px" },
    { value: 3.5, label: "大 3.5px" },
    { value: 4.5, label: "特大 4.5px" },
] as const;

export function isSameFigureSelection(
    a: FigureSelectionItem,
    b: FigureSelectionItem
): boolean {
    if (a.kind !== b.kind) return false;
    if (a.kind === "axes" && b.kind === "axes") return true;
    if (a.kind !== "axes" && b.kind !== "axes") {
        return a.index === b.index;
    }
    return false;
}

export function hasFigureSelection(
    list: FigureSelectionItem[],
    target: FigureSelectionItem
): boolean {
    return list.some((item) => isSameFigureSelection(item, target));
}
