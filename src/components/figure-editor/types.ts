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

export type FigureSelection =
    | { kind: "point"; index: number }
    | { kind: "segment"; index: number }
    | { kind: "circle"; index: number }
    | { kind: "arc"; index: number }
    | { kind: "curve"; index: number }
    | { kind: "label"; index: number }
    | { kind: "axes" }
    | null;
