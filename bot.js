// The trading engine: one Durable Object, so only one action runs at a time.
import { api, floor, hmac } from "./binance.js";
import { signal, FILTERS } from "./strategy.js";
import { backtest } from "./backtest.js";
import { trendSignal } from "./rules.js";
import { history, study } from "./research.js";
const COINS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT"];
const CHOICES = ["breakout", "sma100", "cross", "classic"];

export const SYMBOLS = ["BTCUSDT", "ETHUSDT", "BNBUSDT"];
const LIMITS = { losses: 3, cooldown: 3600e3 };
// [default, min, max] for settings edited on the dashboard
const RANGES = { risk: [0.5, 0.1, 2], maxUsdt: [100, 10, 1000], maxOpen: [3, 1, 3], dailyLoss: [2, 0.5, 5] };
const defaults = () => ({ ...Object.fromEntries(Object.entries(RANGES).map(([k, v]) => [k, v[0]])),
  pairs: SYMBOLS, strategies: FILTERS, rule: "breakout" });
const FEE = 0.001;
const fresh = () => ({ mode: "off", halted: "", positions: {}, history: [], signals: {},
  seen: {}, log: [], failures: [] });

export class Bot {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.queue = Promise.resolve();
  }

  fetch(request) {
    const job = this.queue.then(() => this.handle(request));
    this.queue = job.catch(() => {});
    return job;
  }

  save() { return this.storage.put("s", this.s); }
  note(text) {
    this.s.log = [`${new Date().toISOString().slice(5, 16)} ${text}`, ...this.s.log].slice(0, 30);
  }
  halt(reason) { this.s.halted = reason; this.note(`HALTED: ${reason}`); }
  call(path, params, method) { return api(this.env, path, params, method, true); }

  async handle(request) {
    this.s = (await this.storage.get("s")) || fresh();
    this.s.cfg = { ...defaults(), ...this.s.cfg };
    const path = new URL(request.url).pathname;
    const body = request.method === "POST" ? await request.json() : {};
    try {
      return Response.json(await this.route(path, body));
    } catch (e) {
      this.note(e.message);
      return Response.json({ error: e.message }, { status: 400 });
    } finally {
      await this.save();
    }
  }

  async route(path, body) {
    if (path === "/login") {
      this.s.failures = this.s.failures.filter((t) => Date.now() - t < 900e3);
      if (this.s.failures.length >= 5) throw new Error("Locked for 15 minutes");
      if (body.password !== this.env.PASSWORD) {
        this.s.failures.push(Date.now());
        throw new Error("Wrong password");
      }
      const expires = String(Date.now() + 8 * 3600e3);
      return { token: `${expires}.${await hmac(this.env.PASSWORD, expires)}` };
    }
    if (path === "/tick") { await this.tick(); return { ok: true }; }
    if (path === "/data") return this.data();
    if (path === "/research") {
      if (!COINS.includes(body.symbol)) throw new Error("Unknown coin");
      return study(await history(body.symbol));
    }
    if (path === "/settings") return this.settings(body);
    if (path === "/candles" || path === "/backtest") {
      if (!SYMBOLS.includes(body.symbol) || !["15m", "1h", "4h", "1d"].includes(body.interval))
        throw new Error("Unknown pair or interval");
      const rows = (await api(this.env, "/api/v3/klines", { symbol: body.symbol,
        interval: body.interval, limit: path === "/candles" ? 80 : 1000 }));
      if (path === "/candles") return { rows: rows.map((r) => [r[0], +r[1], +r[2], +r[3], +r[4]]) };
      return backtest(rows.filter((r) => r[6] < Date.now()), this.s.cfg);
    }
    if (path === "/mode") {
      if (!["off", "semi", "auto"].includes(body.mode)) throw new Error("Unknown mode");
      this.s.mode = body.mode;
      return { message: `Mode: ${body.mode}` };
    }
    if (path === "/stop") {
      this.s.mode = "off";
      this.halt("emergency stop");
      return { message: "Stopped. Stop-loss orders stay on Binance." };
    }
    if (path === "/resume") { this.s.halted = ""; return { message: "Resumed" }; }
    if (!SYMBOLS.includes(body.symbol)) throw new Error("Unknown pair");
    if (path === "/buy") return this.buy(body.symbol, +body.stop, +body.target);
    if (path === "/approve") {
      const found = this.s.signals[body.symbol];
      if (found?.action !== "BUY" || Date.now() - found.time > 3600e3)
        throw new Error("No current BUY signal");
      return this.buy(body.symbol, found.stop, found.target);
    }
    if (path === "/close") return this.close(body.symbol);
    throw new Error("Not found");
  }

  settings(body) {
    const cfg = { ...this.s.cfg };
    for (const [key, [, min, max]] of Object.entries(RANGES)) {
      const value = +body[key];
      if (!(value >= min && value <= max)) throw new Error(`${key} must be ${min} to ${max}`);
      cfg[key] = value;
    }
    cfg.pairs = SYMBOLS.filter((x) => body.pairs?.includes(x));
    cfg.strategies = FILTERS.filter((x) => body.strategies?.includes(x));
    if (!cfg.strategies.includes("trend") && !cfg.strategies.includes("momentum"))
      throw new Error("Keep trend or momentum switched on");
    if (!CHOICES.includes(body.rule)) throw new Error("Unknown strategy");
    cfg.rule = body.rule;
    this.s.cfg = cfg;
    this.s.signals = {};
    this.s.seen = {}; // re-evaluate signals with the new settings
    this.note("settings changed");
    return { message: "Settings saved" };
  }

  async usdt() {
    const account = await this.call("/api/v3/account", { omitZeroBalances: "true" });
    return account.balances.find((b) => b.asset === "USDT") || { free: "0", locked: "0" };
  }

  async buy(symbol, stop, target) {
    const s = this.s, now = Date.now();
    if (s.halted) throw new Error(`Halted: ${s.halted}`);
    if (!(stop >= 0.5 && stop <= 10 && target >= 0.5 && target <= 30))
      throw new Error("Stop 0.5-10%, target 0.5-30%");
    if (s.positions[symbol]) throw new Error(`${symbol} already open`);
    if (Object.keys(s.positions).length >= s.cfg.maxOpen) throw new Error("Max positions open");
    const balance = await this.usdt();
    const equity = +balance.free + +balance.locked +
      Object.values(s.positions).reduce((a, p) => a + (p.cost || 0), 0);
    const day = new Date().setUTCHours(0, 0, 0, 0);
    const today = s.history.filter((t) => t.time >= day).reduce((a, t) => a + t.net, 0);
    if (today <= (-equity * s.cfg.dailyLoss) / 100) throw new Error("Daily loss limit reached");
    const recent = s.history.slice(-LIMITS.losses);
    if (recent.length === LIMITS.losses && recent.every((t) => t.net < 0) && now - recent.at(-1).time < 86400e3)
      throw new Error("Paused after 3 losses in a row");
    if (s.history.some((t) => t.symbol === symbol && now - t.time < LIMITS.cooldown))
      throw new Error(`${symbol} cooling down`);
    const size = Math.min(s.cfg.maxUsdt, +balance.free * 0.99,
      ((equity * s.cfg.risk) / 100) / (stop / 100 + 0.005 + 2 * FEE));
    if (size < 10) throw new Error("Order would be under 10 USDT");

    const p = { symbol, stop, target, status: "buying", id: `cma${now}${symbol.slice(0, 3)}` };
    s.positions[symbol] = p;
    await this.save(); // recorded before sending
    try {
      await this.call("/api/v3/order", { symbol, side: "BUY", type: "MARKET",
        quoteOrderQty: size.toFixed(2), newClientOrderId: p.id }, "POST");
    } catch (e) {
      if (e.rejected) { delete s.positions[symbol]; throw e; }
    }
    await this.finishEntry(p); // looks the order up; never resends
    return { message: `${symbol} bought: ${p.status}` };
  }

  async finishEntry(p) {
    const { symbol } = p;
    let order;
    try {
      order = await this.call("/api/v3/order", { symbol, origClientOrderId: p.id });
    } catch (e) {
      return this.halt(`cannot confirm ${symbol} buy; check Binance`);
    }
    if (+order.executedQty === 0) { delete this.s.positions[symbol]; return; }
    const trades = await this.call("/api/v3/myTrades", { symbol, orderId: order.orderId });
    const base = symbol.replace("USDT", "");
    const fee = trades.reduce((a, t) => a + (t.commissionAsset === base ? +t.commission : 0), 0);
    const info = await api(this.env, "/api/v3/exchangeInfo", { symbol });
    const f = Object.fromEntries(info.symbols[0].filters.map((x) => [x.filterType, x]));
    const tick = f.PRICE_FILTER.tickSize;
    const price = +order.cummulativeQuoteQty / +order.executedQty;
    Object.assign(p, { status: "unprotected", cost: +order.cummulativeQuoteQty,
      qty: floor(+order.executedQty - fee, f.LOT_SIZE.stepSize),
      stopPrice: floor(price * (1 - p.stop / 100), tick),
      targetPrice: floor(price * (1 + p.target / 100), tick) });
    await this.save();
    try {
      await this.call("/api/v3/orderList/oco", { symbol, side: "SELL", quantity: p.qty,
        listClientOrderId: `${p.id}L`,
        aboveType: "LIMIT_MAKER", abovePrice: p.targetPrice, aboveClientOrderId: `${p.id}T`,
        belowType: "STOP_LOSS_LIMIT", belowStopPrice: p.stopPrice,
        belowPrice: floor(p.stopPrice * 0.995, tick), belowTimeInForce: "GTC",
        belowClientOrderId: `${p.id}S` }, "POST");
    } catch (e) {
      if (e.rejected) {
        this.halt(`stop-loss rejected for ${symbol}; selling`);
        return this.sell(p);
      }
      try {
        await this.call("/api/v3/orderList", { origClientOrderId: `${p.id}L` });
      } catch {
        return this.halt(`${symbol} stop-loss unconfirmed; check Binance`);
      }
    }
    p.status = "open";
    this.note(`${symbol} bought, stop ${p.stopPrice}, target ${p.targetPrice}`);
  }

  record(p, order) {
    const net = +order.cummulativeQuoteQty * (1 - FEE) - p.cost;
    this.s.history = [...this.s.history, { symbol: p.symbol, net, time: Date.now() }].slice(-200);
    delete this.s.positions[p.symbol];
    this.note(`${p.symbol} closed, net ${net.toFixed(2)} USDT`);
  }

  async sell(p) {
    p.status = "selling";
    p.exit = `${p.id}X${Date.now() % 1000}`;
    await this.save();
    try {
      await this.call("/api/v3/order", { symbol: p.symbol, side: "SELL", type: "MARKET",
        quantity: p.qty, newClientOrderId: p.exit }, "POST");
    } catch (e) {
      if (e.rejected) { p.status = "unprotected"; return this.halt(`sell of ${p.symbol} rejected: ${e.message}`); }
    }
    await this.check(p);
  }

  async check(p) { // make our record match Binance
    const get = (id) => this.call("/api/v3/order", { symbol: p.symbol, origClientOrderId: id });
    if (p.status === "buying") return this.finishEntry(p);
    if (p.status === "unprotected") return this.halt(`${p.symbol} has no stop-loss; press Sell`);
    if (p.status === "selling") {
      const order = await get(p.exit);
      return order.status === "FILLED" ? this.record(p, order) : this.halt(`${p.symbol} sell not filled`);
    }
    const list = await this.call("/api/v3/orderList", { origClientOrderId: `${p.id}L` });
    if (list.listOrderStatus !== "ALL_DONE") return;
    for (const id of [`${p.id}T`, `${p.id}S`]) {
      const order = await get(id);
      if (order.status === "FILLED") return this.record(p, order);
    }
    p.status = "unprotected";
    this.halt(`${p.symbol} stop-loss cancelled or part-filled; check Binance`);
  }

  async close(symbol) {
    let p = this.s.positions[symbol];
    if (!p) throw new Error("No position");
    if (p.status !== "unprotected") await this.check(p); // may already be closed
    p = this.s.positions[symbol];
    if (p?.status === "open") {
      await this.call("/api/v3/orderList", { symbol, listClientOrderId: `${p.id}L` }, "DELETE");
      p.status = "unprotected";
    }
    if (p?.status === "unprotected") await this.sell(p);
    return { message: this.s.positions[symbol] ? "Not closed; see log" : `${symbol} closed` };
  }

  async tick() { // runs every 5 minutes
    for (const p of Object.values(this.s.positions)) {
      try { await this.check(p); } catch (e) { this.note(e.message); }
    }
    for (const symbol of SYMBOLS) {
      try {
        const rows = (await api(this.env, "/api/v3/klines", { symbol, interval: this.s.cfg.rule === "classic" ? "1h" : "1d", limit: 300 }))
          .filter((r) => r[6] < Date.now());
        if (this.s.seen[symbol] === rows.at(-1)[0]) continue;
        const found = this.s.cfg.rule === "classic"
          ? signal(rows.slice(-200), this.s.cfg.strategies) : trendSignal(rows, this.s.cfg.rule);
        this.s.signals[symbol] = { ...found, time: Date.now() };
        this.s.seen[symbol] = rows.at(-1)[0];
        if (this.s.mode !== "auto" || this.s.halted) continue;
        if (found.action === "BUY" && !this.s.positions[symbol] && this.s.cfg.pairs.includes(symbol))
          await this.buy(symbol, found.stop, found.target);
        else if (found.action === "SELL" && this.s.positions[symbol]) await this.close(symbol);
      } catch (e) {
        this.note(`${symbol}: ${e.message}`);
      }
    }
  }

  async data() { // market data works without API keys
    let usdt = null, problem = "API key not added yet";
    if (this.env.BINANCE_KEY && this.env.BINANCE_SECRET) {
      try {
        for (const p of Object.values(this.s.positions)) await this.check(p);
        usdt = +(await this.usdt()).free;
        problem = "";
      } catch (e) { problem = e.message; }
    }
    const tickers = await Promise.all(SYMBOLS.map((symbol) =>
      api(this.env, "/api/v3/ticker/24hr", { symbol })));
    const { mode, halted, positions, history, log, signals, cfg } = this.s;
    return { mode, halted, usdt, problem, cfg, log, history,
      positions: Object.values(positions),
      markets: tickers.map((t, i) => ({ symbol: SYMBOLS[i], price: +t.lastPrice,
        change: +t.priceChangePercent, volume: +t.quoteVolume, signal: signals[SYMBOLS[i]] || null })) };
  }
}
