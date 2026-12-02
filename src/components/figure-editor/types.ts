export type FigureTool =
    | "select"
    | "add-point"
    | "add-segment"
    | "add-circle"
    | "add-curve"
    | "add-label";

export type FigureSelection =
    | { kind: "point"; index: number }
    | { kind: "segment"; index: number }
    | { kind: "circle"; index: number }
    | { kind: "arc"; index: number }
    | { kind: "curve"; index: number }
    | { kind: "label"; index: number }
    | null;

export type FigureElementTab = "points" | "segments" | "circles" | "curves" | "labels";
