import {
    roundCoord,
    type FigureAxes,
    type FigureCurve,
    type FigureCurvePoint,
    type FigureLabel,
} from './figure-spec';

export interface MathPoint {
    x: number;
    y: number;
}

export interface QuadraticFitSuccess {
    ok: true;
    a: number;
    b: number;
    c: number;
    isLinear: boolean;
    formulaText: string;
    curves: FigureCurve[];
    suggestedLabel: FigureLabel | null;
}

export interface QuadraticFitFailure {
    ok: false;
    reason: 'need-3-points' | 'need-3-distinct-x' | 'singular';
}

export interface FunctionPlotSuccess {
    ok: true;
    kind: 'quadratic' | 'linear' | 'general';
    formulaText: string;
    curves: FigureCurve[];
    suggestedLabel: FigureLabel | null;
}

export interface FunctionPlotFailure {
    ok: false;
    error: string;
}

function getAxesBounds(axes: FigureAxes) {
    const step = Math.max(8, Math.min(80, axes.step ?? 20));
    const xMin = Math.min(0, Math.round(axes.xMin));
    const xMax = Math.max(1, Math.round(axes.xMax));
    const yMin = Math.min(0, Math.round(axes.yMin));
    const yMax = Math.max(1, Math.round(axes.yMax));
    return {
        step,
        originX: axes.originX,
        originY: axes.originY,
        xMin,
        xMax,
        yMin,
        yMax,
    };
}

export function canvasPointToMath(pt: FigureCurvePoint, axes: FigureAxes): MathPoint {
    const { step, originX, originY } = getAxesBounds(axes);
    return {
        x: (pt.x - originX) / step,
        y: (originY - pt.y) / step,
    };
}

export function mathPointToCanvas(x: number, y: number, axes: FigureAxes): FigureCurvePoint {
    const { step, originX, originY } = getAxesBounds(axes);
    return {
        x: roundCoord(originX + x * step),
        y: roundCoord(originY - y * step),
    };
}

function snapCleanCoeff(val: number): number {
    if (Math.abs(val) < 1e-6) return 0;
    const nearestInt = Math.round(val);
    if (Math.abs(val - nearestInt) < 1e-5) return nearestInt;
    return Math.round(val * 10000) / 10000;
}

function formatNumberTrimmed(val: number): string {
    const rounded = Math.round(val * 100) / 100;
    if (Object.is(rounded, -0) || Math.abs(rounded) < 1e-6) return '0';
    return String(rounded);
}

/**
 * 将二次/一次函数系数格式化为标准初中数学 Unicode 表达式（如 y = x² - 2x）
 */
export function formatPolynomialExpression(a: number, b: number, c: number): string {
    const ca = Math.abs(a) < 1e-4 ? 0 : Math.round(a * 100) / 100;
    const cb = Math.abs(b) < 1e-4 ? 0 : Math.round(b * 100) / 100;
    const cc = Math.abs(c) < 1e-4 ? 0 : Math.round(c * 100) / 100;

    const terms: Array<{ sign: '+' | '-'; body: string }> = [];

    if (ca !== 0) {
        const absA = Math.abs(ca);
        const coeffStr = absA === 1 ? '' : formatNumberTrimmed(absA);
        terms.push({ sign: ca < 0 ? '-' : '+', body: `${coeffStr}x²` });
    }
    if (cb !== 0) {
        const absB = Math.abs(cb);
        const coeffStr = absB === 1 ? '' : formatNumberTrimmed(absB);
        terms.push({ sign: cb < 0 ? '-' : '+', body: `${coeffStr}x` });
    }
    if (cc !== 0 || terms.length === 0) {
        terms.push({
            sign: cc < 0 ? '-' : '+',
            body: formatNumberTrimmed(Math.abs(cc)),
        });
    }

    const expr = terms
        .map((t, idx) => {
            if (idx === 0) return t.sign === '-' ? `-${t.body}` : t.body;
            return ` ${t.sign} ${t.body}`;
        })
        .join('');

    return `y = ${expr}`;
}

/**
 * 求解 3×3 线性方程组（列主元高斯消元）
 */
function solveLinear3x3(matrix: number[][], rhs: number[]): [number, number, number] | null {
    const m = matrix.map((row, i) => [...row, rhs[i]]);
    for (let col = 0; col < 3; col++) {
        let pivotRow = col;
        let maxAbs = Math.abs(m[col][col]);
        for (let r = col + 1; r < 3; r++) {
            const abs = Math.abs(m[r][col]);
            if (abs > maxAbs) {
                maxAbs = abs;
                pivotRow = r;
            }
        }
        if (maxAbs < 1e-10) return null;
        if (pivotRow !== col) {
            [m[col], m[pivotRow]] = [m[pivotRow], m[col]];
        }
        const pivot = m[col][col];
        for (let r = col + 1; r < 3; r++) {
            const factor = m[r][col] / pivot;
            for (let k = col; k < 4; k++) {
                m[r][k] -= factor * m[col][k];
            }
        }
    }

    const x = [0, 0, 0];
    for (let r = 2; r >= 0; r--) {
        let sum = m[r][3];
        for (let c = r + 1; c < 3; c++) {
            sum -= m[r][c] * x[c];
        }
        x[r] = sum / m[r][r];
    }
    if (!x.every(Number.isFinite)) return null;
    return [x[0], x[1], x[2]];
}

/**
 * 将直线 y = kx + b 裁剪到矩形 [xMin, xMax] × [yMin, yMax]
 */
function clipLinearToBounds(
    k: number,
    b: number,
    xMin: number,
    xMax: number,
    yMin: number,
    yMax: number
): [MathPoint, MathPoint] | null {
    const candidates: number[] = [xMin, xMax];
    if (Math.abs(k) > 1e-7) {
        for (const yb of [yMin, yMax]) {
            const xb = (yb - b) / k;
            if (xb > xMin + 1e-6 && xb < xMax - 1e-6) {
                candidates.push(xb);
            }
        }
    }
    candidates.sort((u, v) => u - v);
    const validIntervals: Array<[number, number]> = [];
    for (let i = 0; i < candidates.length - 1; i++) {
        const x0 = candidates[i];
        const x1 = candidates[i + 1];
        if (x1 - x0 < 1e-4) continue;
        const ym = k * ((x0 + x1) / 2) + b;
        if (ym >= yMin - 1e-4 && ym <= yMax + 1e-4) {
            validIntervals.push([x0, x1]);
        }
    }
    if (validIntervals.length === 0) return null;
    const x0 = validIntervals[0][0];
    const x1 = validIntervals[validIntervals.length - 1][1];
    return [
        { x: x0, y: k * x0 + b },
        { x: x1, y: k * x1 + b },
    ];
}

/**
 * 在坐标系可视范围内生成精确的抛物线（以 SVG 二次贝塞尔 Q 严格表达 y = ax² + bx + c）或直线
 */
export function buildParabolaCurvesInAxes(
    a: number,
    b: number,
    c: number,
    axes: FigureAxes,
    style: 'solid' | 'dashed' = 'solid'
): FigureCurve[] {
    const { xMin, xMax, yMin, yMax } = getAxesBounds(axes);

    if (Math.abs(a) < 1e-6) {
        const seg = clipLinearToBounds(b, c, xMin, xMax, yMin, yMax);
        if (!seg) return [];
        return [
            {
                points: [
                    mathPointToCanvas(seg[0].x, seg[0].y, axes),
                    mathPointToCanvas(seg[1].x, seg[1].y, axes),
                ],
                mode: 'smooth',
                style,
            },
        ];
    }

    const evalY = (x: number) => a * x * x + b * x + c;
    const criticalX: number[] = [xMin, xMax];

    for (const yBound of [yMin, yMax]) {
        const disc = b * b - 4 * a * (c - yBound);
        if (disc >= 0) {
            const sqrtDisc = Math.sqrt(disc);
            const r1 = (-b - sqrtDisc) / (2 * a);
            const r2 = (-b + sqrtDisc) / (2 * a);
            for (const r of [r1, r2]) {
                if (r > xMin + 1e-6 && r < xMax - 1e-6) {
                    criticalX.push(r);
                }
            }
        }
    }

    criticalX.sort((u, v) => u - v);
    const uniqueX: number[] = [];
    for (const x of criticalX) {
        if (uniqueX.length === 0 || x - uniqueX[uniqueX.length - 1] > 1e-5) {
            uniqueX.push(x);
        }
    }

    const intervals: Array<[number, number]> = [];
    for (let i = 0; i < uniqueX.length - 1; i++) {
        const x0 = uniqueX[i];
        const x1 = uniqueX[i + 1];
        if (x1 - x0 < 1e-4) continue;
        const yMid = evalY((x0 + x1) / 2);
        if (yMid >= yMin - 1e-4 && yMid <= yMax + 1e-4) {
            const last = intervals[intervals.length - 1];
            if (last && Math.abs(last[1] - x0) < 1e-4) {
                last[1] = x1;
            } else {
                intervals.push([x0, x1]);
            }
        }
    }

    return intervals.map(([x0, x1]) => {
        const y0 = evalY(x0);
        const y1 = evalY(x1);
        const xc = (x0 + x1) / 2;
        const yc = y0 + (2 * a * x0 + b) * ((x1 - x0) / 2);
        return {
            points: [
                mathPointToCanvas(x0, y0, axes),
                mathPointToCanvas(xc, yc, axes),
                mathPointToCanvas(x1, y1, axes),
            ],
            mode: 'quadratic' as const,
            style,
        };
    });
}

export function pickFunctionLabelPosition(
    curves: FigureCurve[],
    axes: FigureAxes,
    formulaText: string
): FigureLabel | null {
    if (curves.length === 0) return null;
    const { step, originX, originY, xMin, xMax, yMin, yMax } = getAxesBounds(axes);
    const primary = curves[curves.length - 1];
    const pts = primary.points;
    if (pts.length === 0) return null;

    const endPt = pts[pts.length - 1];
    const minCanvasX = originX + xMin * step + 18;
    const maxCanvasX = originX + xMax * step - 12;
    const minCanvasY = originY - yMax * step + 14;
    const maxCanvasY = originY - yMin * step - 10;

    const nearRight = endPt.x >= originX + (xMax - 0.8) * step;
    const nearTop = endPt.y <= originY - (yMax - 0.6) * step;

    const rawX = nearRight ? endPt.x - 10 : endPt.x + 12;
    const rawY = nearTop ? endPt.y + 16 : endPt.y - 8;

    return {
        text: formulaText,
        x: roundCoord(Math.max(minCanvasX, Math.min(maxCanvasX, rawX))),
        y: roundCoord(Math.max(minCanvasY, Math.min(maxCanvasY, rawY))),
        fontSize: 13,
        anchor: nearRight ? 'end' : 'start',
    };
}

/**
 * 基于坐标系与画布点序列，通过最小二乘法拟合二次函数 y = ax² + bx + c（≥3 个点）
 */
export function fitParabolaFromCanvasPoints(
    canvasPoints: FigureCurvePoint[],
    axes: FigureAxes,
    style: 'solid' | 'dashed' = 'solid'
): QuadraticFitSuccess | QuadraticFitFailure {
    if (canvasPoints.length < 3) {
        return { ok: false, reason: 'need-3-points' };
    }

    const mathPts = canvasPoints.map((pt) => canvasPointToMath(pt, axes));
    const distinctX: number[] = [];
    for (const p of mathPts) {
        if (!distinctX.some((vx) => Math.abs(vx - p.x) < 1e-3)) {
            distinctX.push(p.x);
        }
    }
    if (distinctX.length < 3) {
        return { ok: false, reason: 'need-3-distinct-x' };
    }

    const n = mathPts.length;
    const meanX = mathPts.reduce((sum, p) => sum + p.x, 0) / n;

    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    let t0 = 0;
    let t1 = 0;
    let t2 = 0;

    for (const p of mathPts) {
        const u = p.x - meanX;
        const u2 = u * u;
        s0 += 1;
        s1 += u;
        s2 += u2;
        s3 += u2 * u;
        s4 += u2 * u2;
        t0 += p.y;
        t1 += u * p.y;
        t2 += u2 * p.y;
    }

    const solved = solveLinear3x3(
        [
            [s4, s3, s2],
            [s3, s2, s1],
            [s2, s1, s0],
        ],
        [t2, t1, t0]
    );

    if (!solved) {
        return { ok: false, reason: 'singular' };
    }

    const [alpha, beta, gamma] = solved;
    const a = snapCleanCoeff(alpha);
    const b = snapCleanCoeff(beta - 2 * alpha * meanX);
    const c = snapCleanCoeff(gamma - beta * meanX + alpha * meanX * meanX);

    const isLinear = Math.abs(a) < 1e-6;
    const formulaText = formatPolynomialExpression(a, b, c);
    const curves = buildParabolaCurvesInAxes(a, b, c, axes, style);
    const suggestedLabel = pickFunctionLabelPosition(curves, axes, formulaText);

    return {
        ok: true,
        a,
        b,
        c,
        isLinear,
        formulaText,
        curves,
        suggestedLabel,
    };
}

// ===== 安全数学表达式解析器（无 eval / Function） =====

type Token =
    | { type: 'num'; value: number }
    | { type: 'ident'; value: string }
    | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
    | { type: 'lparen' }
    | { type: 'rparen' };

type ExprNode =
    | { kind: 'num'; value: number }
    | { kind: 'var' }
    | { kind: 'unary'; op: '-'; arg: ExprNode }
    | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: ExprNode; right: ExprNode }
    | { kind: 'call'; fn: 'abs' | 'sqrt'; arg: ExprNode };

function normalizeFormulaInput(raw: string): string {
    return raw
        .trim()
        .replace(/^(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, '')
        .replace(/²/g, '^2')
        .replace(/³/g, '^3')
        .replace(/[−–—]/g, '-')
        .replace(/[×·]/g, '*')
        .replace(/÷/g, '/')
        .replace(/（/g, '(')
        .replace(/）/g, ')');
}

function tokenizeMathExpr(input: string): Token[] | null {
    const rawTokens: Token[] = [];
    let i = 0;

    while (i < input.length) {
        const ch = input[i];
        if (/\s/.test(ch)) {
            i++;
            continue;
        }
        if ((ch >= '0' && ch <= '9') || ch === '.') {
            let j = i;
            let dotCount = 0;
            while (j < input.length && ((input[j] >= '0' && input[j] <= '9') || input[j] === '.')) {
                if (input[j] === '.') dotCount++;
                j++;
            }
            if (dotCount > 1) return null;
            const num = Number(input.slice(i, j));
            if (!Number.isFinite(num)) return null;
            rawTokens.push({ type: 'num', value: num });
            i = j;
            continue;
        }
        if (/[a-zA-Zπ]/.test(ch)) {
            let j = i;
            while (j < input.length && /[a-zA-Zπ]/.test(input[j])) j++;
            const ident = input.slice(i, j).toLowerCase();
            // 将形如 "ax" 的隐式乘法拆开仅允许已知符号 x / pi / abs / sqrt
            if (ident === 'x' || ident === 'pi' || ident === 'π' || ident === 'abs' || ident === 'sqrt') {
                rawTokens.push({ type: 'ident', value: ident === 'π' ? 'pi' : ident });
            } else {
                return null;
            }
            i = j;
            continue;
        }
        if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
            rawTokens.push({ type: 'op', value: ch });
            i++;
            continue;
        }
        if (ch === '(') {
            rawTokens.push({ type: 'lparen' });
            i++;
            continue;
        }
        if (ch === ')') {
            rawTokens.push({ type: 'rparen' });
            i++;
            continue;
        }
        return null;
    }

    // 补充隐式乘法：如 2x、2(x-1)、(x-1)(x+2)、x(x-2)
    const tokens: Token[] = [];
    for (let idx = 0; idx < rawTokens.length; idx++) {
        const cur = rawTokens[idx];
        const prev = tokens[tokens.length - 1];
        if (prev) {
            const prevIsValue =
                prev.type === 'num' ||
                prev.type === 'rparen' ||
                (prev.type === 'ident' && (prev.value === 'x' || prev.value === 'pi'));
            const curStartsFactor =
                cur.type === 'num' || cur.type === 'ident' || cur.type === 'lparen';
            if (prevIsValue && curStartsFactor) {
                tokens.push({ type: 'op', value: '*' });
            }
        }
        tokens.push(cur);
    }

    return tokens;
}

function parseMathAst(tokens: Token[]): ExprNode | null {
    let pos = 0;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseAddSub = (): ExprNode | null => {
        let left = parseMulDiv();
        if (!left) return null;
        while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
            const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
            const right = parseMulDiv();
            if (!right) return null;
            left = { kind: 'binary', op, left, right };
        }
        return left;
    };

    const parseMulDiv = (): ExprNode | null => {
        let left = parseUnary();
        if (!left) return null;
        while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*/]$/)) {
            const op = (consume() as { type: 'op'; value: '*' | '/' }).value;
            const right = parseUnary();
            if (!right) return null;
            left = { kind: 'binary', op, left, right };
        }
        return left;
    };

    const parseUnary = (): ExprNode | null => {
        const t = peek();
        if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
            consume();
            const arg = parseUnary();
            if (!arg) return null;
            return t.value === '-' ? { kind: 'unary', op: '-', arg } : arg;
        }
        return parsePower();
    };

    const parsePower = (): ExprNode | null => {
        const base = parsePrimary();
        if (!base) return null;
        const t = peek();
        if (t?.type === 'op' && t.value === '^') {
            consume();
            const exp = parseUnary();
            if (!exp) return null;
            return { kind: 'binary', op: '^', left: base, right: exp };
        }
        return base;
    };

    const parsePrimary = (): ExprNode | null => {
        const t = peek();
        if (!t) return null;
        if (t.type === 'num') {
            consume();
            return { kind: 'num', value: t.value };
        }
        if (t.type === 'ident') {
            consume();
            if (t.value === 'x') return { kind: 'var' };
            if (t.value === 'pi') return { kind: 'num', value: Math.PI };
            if (t.value === 'abs' || t.value === 'sqrt') {
                if (peek()?.type !== 'lparen') return null;
                consume();
                const arg = parseAddSub();
                if (!arg || peek()?.type !== 'rparen') return null;
                consume();
                return { kind: 'call', fn: t.value, arg };
            }
            return null;
        }
        if (t.type === 'lparen') {
            consume();
            const inner = parseAddSub();
            if (!inner || peek()?.type !== 'rparen') return null;
            consume();
            return inner;
        }
        return null;
    };

    const root = parseAddSub();
    if (!root || pos !== tokens.length) return null;
    return root;
}

function evalExprAst(node: ExprNode, x: number): number {
    switch (node.kind) {
        case 'num':
            return node.value;
        case 'var':
            return x;
        case 'unary':
            return -evalExprAst(node.arg, x);
        case 'call': {
            const v = evalExprAst(node.arg, x);
            return node.fn === 'abs' ? Math.abs(v) : v < 0 ? NaN : Math.sqrt(v);
        }
        case 'binary': {
            const l = evalExprAst(node.left, x);
            const r = evalExprAst(node.right, x);
            switch (node.op) {
                case '+':
                    return l + r;
                case '-':
                    return l - r;
                case '*':
                    return l * r;
                case '/':
                    return Math.abs(r) < 1e-9 ? NaN : l / r;
                case '^':
                    return Math.pow(l, r);
            }
        }
    }
}

type Poly2 = [number, number, number]; // a*x^2 + b*x + c

function extractPoly2FromAst(node: ExprNode): Poly2 | null {
    switch (node.kind) {
        case 'num':
            return [0, 0, node.value];
        case 'var':
            return [0, 1, 0];
        case 'unary': {
            const sub = extractPoly2FromAst(node.arg);
            return sub ? [-sub[0], -sub[1], -sub[2]] : null;
        }
        case 'call':
            return null;
        case 'binary': {
            const l = extractPoly2FromAst(node.left);
            const r = extractPoly2FromAst(node.right);
            if (!l || !r) return null;
            if (node.op === '+') return [l[0] + r[0], l[1] + r[1], l[2] + r[2]];
            if (node.op === '-') return [l[0] - r[0], l[1] - r[1], l[2] - r[2]];
            if (node.op === '*') {
                // 仅允许乘积总次数 ≤ 2
                const degL = Math.abs(l[0]) > 1e-9 ? 2 : Math.abs(l[1]) > 1e-9 ? 1 : 0;
                const degR = Math.abs(r[0]) > 1e-9 ? 2 : Math.abs(r[1]) > 1e-9 ? 1 : 0;
                if (degL + degR > 2) return null;
                return [
                    l[0] * r[2] + l[1] * r[1] + l[2] * r[0],
                    l[1] * r[2] + l[2] * r[1],
                    l[2] * r[2],
                ];
            }
            if (node.op === '/') {
                if (Math.abs(r[0]) > 1e-9 || Math.abs(r[1]) > 1e-9 || Math.abs(r[2]) < 1e-9) {
                    return null;
                }
                return [l[0] / r[2], l[1] / r[2], l[2] / r[2]];
            }
            if (node.op === '^') {
                if (Math.abs(r[0]) > 1e-9 || Math.abs(r[1]) > 1e-9) return null;
                const exp = r[2];
                if (Math.abs(exp - 2) < 1e-9) {
                    if (Math.abs(l[0]) > 1e-9) return null;
                    return [l[1] * l[1], 2 * l[1] * l[2], l[2] * l[2]];
                }
                if (Math.abs(exp - 1) < 1e-9) return l;
                if (Math.abs(exp) < 1e-9) return [0, 0, 1];
                return null;
            }
            return null;
        }
    }
}

function formatReadableFormula(raw: string): string {
    const body = normalizeFormulaInput(raw)
        .replace(/\^2\b/g, '²')
        .replace(/\^3\b/g, '³')
        .replace(/\*/g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s*([+-])\s*/g, ' $1 ')
        .trim()
        .replace(/^\+\s*/, '')
        .replace(/^-\s+/, '-');
    return `y = ${body}`;
}

function sampleGeneralFunctionCurves(
    evaluate: (x: number) => number,
    axes: FigureAxes,
    style: 'solid' | 'dashed'
): FigureCurve[] {
    const { xMin, xMax, yMin, yMax } = getAxesBounds(axes);
    const steps = 280;
    const dx = (xMax - xMin) / steps;
    const ySpan = Math.max(1, yMax - yMin);

    const branches: MathPoint[][] = [];
    let current: MathPoint[] = [];

    const pushPoint = (pt: MathPoint) => {
        const prev = current[current.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 1e-4) {
            current.push(pt);
        }
    };

    const flushBranch = () => {
        if (current.length >= 2) {
            branches.push(current);
        }
        current = [];
    };

    const isInsideY = (y: number) => Number.isFinite(y) && y >= yMin - 1e-4 && y <= yMax + 1e-4;

    const findBoundaryCrossing = (xA: number, yA: number, xB: number, yB: number, targetY: number): number => {
        let lo = xA;
        let hi = xB;
        let yLo = yA;
        for (let iter = 0; iter < 14; iter++) {
            const mid = (lo + hi) / 2;
            const yMid = evaluate(mid);
            if (!Number.isFinite(yMid)) break;
            if ((yLo - targetY) * (yMid - targetY) <= 0) {
                hi = mid;
            } else {
                lo = mid;
                yLo = yMid;
            }
        }
        return (lo + hi) / 2;
    };

    let prevX = xMin;
    let prevY = evaluate(prevX);
    if (isInsideY(prevY)) {
        pushPoint({ x: prevX, y: prevY });
    }

    for (let i = 1; i <= steps; i++) {
        const curX = xMin + i * dx;
        const curY = evaluate(curX);
        const prevIn = isInsideY(prevY);
        const curIn = isInsideY(curY);

        // 检出渐近线跳变（如 y = 6/x 跨过 x = 0）
        const hasJumpDiscontinuity =
            !Number.isFinite(prevY) ||
            !Number.isFinite(curY) ||
            (Math.abs(curY - prevY) > ySpan * 1.4 && (prevY - yMin) * (curY - yMin) <= 0);

        if (hasJumpDiscontinuity) {
            if (prevIn) {
                const edgeY = Number.isFinite(curY) && curY > prevY ? yMax : yMin;
                if (Number.isFinite(curY)) {
                    const cx = findBoundaryCrossing(prevX, prevY, curX, curY, edgeY);
                    const cy = evaluate(cx);
                    if (isInsideY(cy)) pushPoint({ x: cx, y: cy });
                }
            }
            flushBranch();
            if (curIn) {
                pushPoint({ x: curX, y: curY });
            }
        } else if (prevIn && curIn) {
            pushPoint({ x: curX, y: curY });
        } else if (prevIn && !curIn) {
            const boundY = curY > yMax ? yMax : yMin;
            const cx = findBoundaryCrossing(prevX, prevY, curX, curY, boundY);
            pushPoint({ x: cx, y: boundY });
            flushBranch();
        } else if (!prevIn && curIn) {
            const boundY = prevY > yMax ? yMax : yMin;
            const cx = findBoundaryCrossing(prevX, prevY, curX, curY, boundY);
            flushBranch();
            pushPoint({ x: cx, y: boundY });
            pushPoint({ x: curX, y: curY });
        }

        prevX = curX;
        prevY = curY;
    }
    flushBranch();

    return branches.map((branch) => {
        const targetCount = Math.min(15, Math.max(4, Math.ceil(branch.length / 8)));
        const sampled: MathPoint[] = [];
        if (branch.length <= targetCount) {
            sampled.push(...branch);
        } else {
            for (let k = 0; k < targetCount; k++) {
                const idx = Math.round((k * (branch.length - 1)) / (targetCount - 1));
                sampled.push(branch[idx]);
            }
        }
        return {
            points: sampled.map((pt) => mathPointToCanvas(pt.x, pt.y, axes)),
            mode: 'smooth' as const,
            style,
        };
    });
}

/**
 * 解析数学函数表达式并在指定坐标系内生成对应曲线与标注（无 eval，纯语法树解析）
 */
export function buildFunctionPlotFromFormula(
    rawFormula: string,
    axes: FigureAxes,
    style: 'solid' | 'dashed' = 'solid'
): FunctionPlotSuccess | FunctionPlotFailure {
    const normalized = normalizeFormulaInput(rawFormula);
    if (!normalized) {
        return { ok: false, error: '请输入函数表达式，如 y = x² - 2x' };
    }

    const tokens = tokenizeMathExpr(normalized);
    if (!tokens || tokens.length === 0) {
        return { ok: false, error: '包含不支持的符号，请使用 x、数字、+ - * / ^、()、abs()、sqrt()' };
    }

    const ast = parseMathAst(tokens);
    if (!ast) {
        return { ok: false, error: '表达式语法不完整，请检查括号或运算符' };
    }

    const poly2 = extractPoly2FromAst(ast);
    if (poly2) {
        const a = snapCleanCoeff(poly2[0]);
        const b = snapCleanCoeff(poly2[1]);
        const c = snapCleanCoeff(poly2[2]);
        const isLinear = Math.abs(a) < 1e-6;
        const formulaText = formatPolynomialExpression(a, b, c);
        const curves = buildParabolaCurvesInAxes(a, b, c, axes, style);
        if (curves.length === 0) {
            return { ok: false, error: '当前坐标系范围内没有可见图像，请扩大坐标刻度范围' };
        }
        return {
            ok: true,
            kind: isLinear ? 'linear' : 'quadratic',
            formulaText,
            curves,
            suggestedLabel: pickFunctionLabelPosition(curves, axes, formulaText),
        };
    }

    const curves = sampleGeneralFunctionCurves((x) => evalExprAst(ast, x), axes, style);
    if (curves.length === 0) {
        return { ok: false, error: '当前坐标系范围内没有可见图像，请检查定义域或刻度范围' };
    }
    const formulaText = formatReadableFormula(rawFormula);
    return {
        ok: true,
        kind: 'general',
        formulaText,
        curves,
        suggestedLabel: pickFunctionLabelPosition(curves, axes, formulaText),
    };
}
