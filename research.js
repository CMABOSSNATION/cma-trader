// Tests each rule on years of daily data, with the bot's stop, target and costs.
import { RULES, columns, stopPct } from "./rules.js";

const COST = 0.0015, SPLIT = Date.UTC(2023, 0, 1);

export async function history(symbol) {
  let start = Date.UTC(2018, 0, 1), out = [];
  for (;;) {
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&startTime=${start}&limit=1000`);
    if (!r.ok) throw new Error(`History download failed: ${r.status}`);
    const rows = await r.json();
    out = out.concat(rows);
    if (rows.length < 1000) return out.filter((x) => x[6] < Date.now());
    start = rows.at(-1)[0] + 1;
  }
}

export function run(rows, name, a, b) { // name null = buy and hold
  const [c, h, l] = columns(rows);
  let cash = 1, units = 0, stop = 0, target = 0, peak = 1, drop = 0, trades = 0;
  const sell = (price) => { cash = units * price * (1 - COST); units = 0; };
  for (let i = a; i < b; i++) {
    const open = +rows[i][1];
    const want = name ? RULES[name](c, h, l, i - 1, units > 0) : true;
    if (want && !units) {
      units = (cash * (1 - COST)) / open; cash = 0; trades++;
      stop = name ? open * (1 - stopPct(c, h, l, i - 1) / 100) : 0;
      target = name ? open * 1.3 : Infinity;
    } else if (!want && units) sell(open);
    if (units && l[i] <= stop) sell(Math.min(open, stop));
    else if (units && h[i] >= target) sell(Math.max(open, target));
    const value = cash + units * c[i] * (1 - COST);
    peak = Math.max(peak, value);
    drop = Math.max(drop, 1 - value / peak);
  }
  return { ret: Math.round(100 * (cash + units * (c[b - 1] || 0) * (1 - COST) - 1)), drop: Math.round(100 * drop), trades };
}

export function study(rows) {
  let split = rows.findIndex((r) => r[0] >= SPLIT);
  if (split < 0) split = rows.length;
  const periods = [[200, split], [Math.max(split, 200), rows.length]];
  return Object.fromEntries(Object.keys(RULES).map((name) => [name, periods.map(([a, b]) =>
    b - a < 100 ? null : { ...run(rows, name, a, b), hold: run(rows, null, a, b) })]));
}
