// Slow daily trend rules. The bot and the research lab share this exact code.
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

export const RULES = {
  breakout: (c, h, l, i, holding) => holding ? c[i] >= Math.min(...l.slice(i - 20, i)) : c[i] > Math.max(...h.slice(i - 55, i)),
  sma100: (c, h, l, i) => c[i] > mean(c.slice(i - 99, i + 1)),
  cross: (c, h, l, i) => mean(c.slice(i - 49, i + 1)) > mean(c.slice(i - 199, i + 1)),
};
export const columns = (rows) => [4, 2, 3].map((k) => rows.map((r) => +r[k]));

// Initial stop: 2 daily ATRs, kept between 3% and 10%.
export function stopPct(c, h, l, i) {
  let sum = 0;
  for (let k = i - 13; k <= i; k++) sum += Math.max(h[k] - l[k], Math.abs(h[k] - c[k - 1]), Math.abs(l[k] - c[k - 1]));
  return +Math.min(10, Math.max(3, (200 * sum) / 14 / c[i])).toFixed(2);
}

export function trendSignal(rows, name) { // closed daily candles
  if (rows.length < 200) return { action: "HOLD", reasons: ["not enough history"] };
  const [c, h, l] = columns(rows), i = c.length - 1;
  if (RULES[name](c, h, l, i, false))
    return { action: "BUY", reasons: [`daily ${name} uptrend`], stop: stopPct(c, h, l, i), target: 30 };
  if (!RULES[name](c, h, l, i, true)) return { action: "SELL", reasons: [`daily ${name} exit`] };
  return { action: "HOLD", reasons: ["no new entry or exit"] };
}
