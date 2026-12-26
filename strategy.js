// Indicators and the combined signal. Uses closed candles only.
const sma = (x, n) => x.slice(-n).reduce((a, b) => a + b, 0) / n;

function ema(x, n) {
  let prev = sma(x.slice(0, n), n);
  return x.map((v, i) => (i < n ? prev : (prev += ((v - prev) * 2) / (n + 1))));
}

function rsi(x, n = 14) {
  let gain = 0, loss = 0;
  for (let i = 1; i < x.length; i++) {
    const up = Math.max(x[i] - x[i - 1], 0), down = Math.max(x[i - 1] - x[i], 0);
    if (i <= n) { gain += up / n; loss += down / n; }
    else { gain = (gain * (n - 1) + up) / n; loss = (loss * (n - 1) + down) / n; }
  }
  return gain + loss ? (100 * gain) / (gain + loss) : 50;
}

export const FILTERS = ["trend", "momentum", "volume", "bollinger", "volatility"];

export function signal(rows, use = FILTERS) { // Binance klines
  const close = rows.map((r) => +r[4]), volume = rows.map((r) => +r[5]);
  if (close.length < 150) return { action: "HOLD", reasons: ["not enough history"] };
  const price = close.at(-1);
  const fast = ema(close, 12), slow = ema(close, 26);
  const line = fast.map((v, i) => v - slow[i]).slice(26);
  const hist = line.at(-1) - ema(line, 9).at(-1);
  const avg = sma(close, 100), avgBefore = sma(close.slice(0, -10), 100);
  const strength = rsi(close);
  const range = rows.map((r, i) => Math.max(+r[2] - +r[3],
    i ? Math.abs(+r[2] - close[i - 1]) : 0, i ? Math.abs(+r[3] - close[i - 1]) : 0));
  const atr = sma(range, 14);
  const mid = sma(close, 20);
  const sd = Math.sqrt(sma(close.slice(-20).map((v) => (v - mid) ** 2), 20));

  const up = fast.at(-1) > slow.at(-1) || (price > avg && avg > avgBefore);
  const momentum = (strength > 50 && strength < 70) || hist > 0;
  const reasons = [];
  if (use.includes("trend") && !up) reasons.push("no trend support");
  if (use.includes("momentum") && !momentum) reasons.push("no momentum");
  if (use.includes("volume") && volume.at(-1) <= sma(volume, 20)) reasons.push("low volume");
  if (use.includes("bollinger") && price > mid + 2 * sd) reasons.push("above upper Bollinger band");
  if (use.includes("volatility") && atr > 2 * sma(range, 100)) reasons.push("volatility too high");
  if (fast.at(-1) < slow.at(-1) && price < avg && strength < 45 && hist < 0)
    return { action: "SELL", reasons: ["all direction indicators negative"] };
  if (reasons.length) return { action: "HOLD", reasons };
  const stop = (Math.min(Math.max(2 * atr, price * 0.01), price * 0.08) / price) * 100;
  return { action: "BUY", reasons: ["entry conditions met"], stop: +stop.toFixed(2),
    target: +(stop * 2).toFixed(2), rsi: Math.round(strength) };
}
