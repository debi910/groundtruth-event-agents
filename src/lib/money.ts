export interface Allocation {
  category: string;
  percent: number;
}
export interface BudgetLine {
  category: string;
  percent: number;
  amount: number;
}

/**
 * Convert percentages to whole-rupee amounts that sum EXACTLY to the total,
 * using the largest-remainder method. Percentages are normalised first.
 * "AI explains, code computes": the model never does the arithmetic.
 */
export function allocate(total: number, items: Allocation[]): BudgetLine[] {
  if (!Number.isInteger(total) || total < 0) throw new Error("total must be a non-negative integer");
  const clean = items.map((i) => ({ ...i, percent: Math.max(0, Number.isFinite(i.percent) ? i.percent : 0) }));
  const sum = clean.reduce((s, i) => s + i.percent, 0);
  if (clean.length === 0 || sum === 0) return [];
  const raw = clean.map((i) => (total * i.percent) / sum);
  const floors = raw.map(Math.floor);
  let remainder = total - floors.reduce((s, v) => s + v, 0);
  const order = raw.map((v, idx) => ({ idx, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  for (const { idx } of order) {
    if (remainder <= 0) break;
    floors[idx] = (floors[idx] ?? 0) + 1;
    remainder--;
  }
  return clean.map((i, idx) => ({
    category: i.category,
    percent: Math.round(((i.percent / sum) * 100) * 10) / 10,
    amount: floors[idx] ?? 0,
  }));
}

export function formatINR(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}
