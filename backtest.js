// Replay: decide on a closed candle, fill at the next open, include costs.
import { signal } from "./strategy.js";

export function backtest(rows, cfg) {
  const FEE = 0.001, SLIP = 0.0005, start = 10000;
  let cash = start, pos = null, next = null, peak = start, drawdown = 0;
  const trades = [];
  const sell = (price) => {
    const out = pos.qty * price * (1 - SLIP) * (1 - FEE);
    cash += out;
    trades.push(out - pos.cost);
    pos = null;
  };
  for (let i = 150; i < rows.length; i++) {
    const [open, high, low, close] = rows[i].slice(1, 5).map(Number);
    if (next?.action === "SELL" && pos) sell(open);
    if (next?.action === "BUY" && !pos) {
      const price = open * (1 + SLIP);
      const size = Math.min(cfg.maxUsdt, (cash * cfg.risk) / 100 / (next.stop / 100 + 0.005 + 2 * FEE));
      pos = { qty: size / price, cost: size * (1 + FEE), stop: price * (1 - next.stop / 100),
        target: price * (1 + next.target / 100) };
      cash -= pos.cost;
    }
    if (pos && low <= pos.stop) sell(Math.min(open, pos.stop));
    else if (pos && high >= pos.target) sell(Math.max(open, pos.target));
    next = signal(rows.slice(Math.max(0, i - 199), i + 1), cfg.strategies);
    const equity = cash + (pos ? pos.qty * close : 0);
    peak = Math.max(peak, equity);
    drawdown = Math.max(drawdown, (peak - equity) / peak);
  }
  if (pos) sell(+rows.at(-1)[4]);
  return { from: rows[150]?.[0], candles: Math.max(0, rows.length - 150), trades, drawdown: 100 * drawdown };
}
