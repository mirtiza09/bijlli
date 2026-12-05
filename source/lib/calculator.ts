/**
 * Tiny safe arithmetic evaluator for the model's `calculate` tool:
 * numbers, + - * / %, parentheses, unary minus, and round/abs/min/max/sum/avg.
 * No eval, no identifiers beyond the listed functions.
 */
const FUNCS: Record<string, (...a: number[]) => number> = {
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  sum: (...a) => a.reduce((s, v) => s + v, 0),
  avg: (...a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN),
};

export function calculate(expr: string): number {
  const src = expr.replace(/,(?=\d{3}\b)/g, ""); // allow 1,234 thousands separators
  let i = 0;
  const peek = () => src[i];
  const skip = () => {
    while (/\s/.test(src[i] ?? "")) i++;
  };
  const fail = (msg: string): never => {
    throw new Error(`${msg} at position ${i} in "${expr}"`);
  };

  function primary(): number {
    skip();
    const c = peek();
    if (c === "(") {
      i++;
      const v = additive();
      skip();
      if (peek() !== ")") fail("expected )");
      i++;
      return v;
    }
    if (c === "-") {
      i++;
      return -primary();
    }
    if (c === "+") {
      i++;
      return primary();
    }
    const num = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(src.slice(i));
    if (num) {
      i += num[0].length;
      return parseFloat(num[0]);
    }
    const id = /^[a-z]+/i.exec(src.slice(i));
    if (id && FUNCS[id[0].toLowerCase()]) {
      i += id[0].length;
      skip();
      if (peek() !== "(") fail("expected ( after function");
      i++;
      const args: number[] = [];
      skip();
      if (peek() !== ")") {
        for (;;) {
          args.push(additive());
          skip();
          if (peek() === ",") {
            i++;
            continue;
          }
          break;
        }
      }
      if (peek() !== ")") fail("expected )");
      i++;
      return FUNCS[id[0].toLowerCase()](...args);
    }
    return fail("unexpected token");
  }

  function multiplicative(): number {
    let v = primary();
    for (;;) {
      skip();
      const c = peek();
      if (c === "*" || c === "/" || c === "%") {
        i++;
        const r = primary();
        v = c === "*" ? v * r : c === "/" ? v / r : v % r;
      } else return v;
    }
  }

  function additive(): number {
    let v = multiplicative();
    for (;;) {
      skip();
      const c = peek();
      if (c === "+" || c === "-") {
        i++;
        const r = multiplicative();
        v = c === "+" ? v + r : v - r;
      } else return v;
    }
  }

  const v = additive();
  skip();
  if (i < src.length) fail("unexpected trailing input");
  if (!Number.isFinite(v)) throw new Error(`Result is not a finite number for "${expr}"`);
  return v;
}
