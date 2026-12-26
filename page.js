export const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CMA CryptoTrader</title>
<style>
*{box-sizing:border-box}body{background:radial-gradient(circle at 50% -10%,#1d2a44,#0b0e11 45%) fixed;color:#eaecef;font:15px system-ui,sans-serif;max-width:640px;margin:auto;padding:12px 12px 90px}
.hero{background:linear-gradient(135deg,#f0b90b,#f8d56b);color:#111;border-radius:18px;padding:18px}.hero b{display:block;font-size:34px}
[hidden]{display:none!important}h1{font-size:19px}h3{font-size:13px;color:#848e9c;text-transform:uppercase;margin:0 0 8px}
.card{background:#181a20;border:1px solid #2b3139;border-radius:12px;padding:14px;margin:10px 0}
input,select,button{font:inherit;width:100%;padding:11px;margin:4px 0;border-radius:8px;border:1px solid #2b3139;background:#0b0e11;color:inherit}
button{background:#f0b90b;color:#111;font-weight:600;border:0}.red{background:#f6465d;color:#fff}.green{background:#0ecb81}
nav{display:flex;position:fixed;left:0;right:0;bottom:0;background:#11151b;border-top:1px solid #2b3139;padding:8px 4px calc(8px + env(safe-area-inset-bottom));z-index:2;justify-content:center}
nav button{background:none;color:#848e9c;font-size:11px;padding:10px 2px;flex:1;max-width:90px}nav button.on{color:#f0b90b;background:#1e2329}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.stat b{display:block;font-size:19px}.stat span,small{color:#848e9c}
.row{display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid #2b3139}
.up{color:#0ecb81}.down{color:#f6465d}canvas{width:100%;height:220px}label input[type=checkbox]{width:auto;margin-right:8px}label{display:block}
</style>
<h1>CMA CryptoTrader <small>DEMO</small></h1>
<div id="login" class="card"><input id="password" type="password" placeholder="Password"><button id="enter">Log in</button></div>
<p id="msg" role="status"></p>
<main id="app" hidden>
<nav></nav>
<section data-tab="Home"><div class="hero"><span>Available Demo USDT</span><b id="balance">-</b><span id="state"></span></div><div class="grid" id="stats"></div><div class="card"><h3>Markets</h3><div id="markets"></div></div>
<button class="red" id="stop">EMERGENCY STOP</button><button id="resume">Resume after stop</button></section>
<section data-tab="Market"><div class="card"><select id="pair"></select>
<select id="interval"><option>15m<option selected>1h<option>4h<option>1d</select><canvas id="chart"></canvas><small id="range"></small></div>
<div class="card"><h3>Bot signal</h3><div id="signal"></div></div></section>
<section data-tab="Trade"><div class="card"><h3>Order for the pair chosen under Market</h3><b id="picked"></b>
<label>Stop-loss %<input id="sl" type="number" value="2"></label><label>Take-profit %<input id="tp" type="number" value="4"></label>
<button class="green" id="buy">Market buy</button><button id="approve">Approve BUY signal</button><button class="red" id="close">Sell position</button></div></section>
<section data-tab="Bot"><div class="card"><h3>Mode</h3><select id="mode"><option value="off">Manual<option value="semi">Semi-automatic<option value="auto">Fully automatic</select></div>
<div class="card"><h3>Risk limits</h3>
<label>Risk per trade %<input id="risk" type="number"></label><label>Max USDT per trade<input id="maxUsdt" type="number"></label>
<label>Max open positions<input id="maxOpen" type="number"></label><label>Max daily loss %<input id="dailyLoss" type="number"></label>
<h3>Strategy the bot trades</h3><select id="rule"><option value="breakout">Daily breakout 55/20<option value="sma100">Daily SMA 100 trend<option value="cross">Daily SMA 50/200<option value="classic">1h multi-indicator (lost in backtest)</select><h3>Automated pairs</h3><div id="pairs"></div><h3>Entry filters</h3><div id="strategies"></div><button id="save">Save settings</button></div>
<div class="card"><h3>Backtest the saved filters</h3><button id="test">Run on pair and interval from Market</button><div id="result"></div></div></section>
<section data-tab="Lab"><div class="card"><h3>Strategy research</h3><p>Daily rules on 5 coins, 2018 to now, after costs. PASS needs a profit that beats holding on 4 of 5 coins and 30+ trades, in both periods.</p><button id="study">Run research</button><div id="verdict"></div></div><div class="card"><h3>Detail: rule return / worst drop (hold)</h3><div id="detail"></div></div></section>
<section data-tab="Portfolio"><div class="card"><h3>Realised profit curve</h3><canvas id="curve"></canvas></div><div class="card"><h3>Open positions</h3><div id="positions"></div></div>
<div class="grid" id="analytics"></div><div class="card"><h3>Trade history</h3><div id="history"></div></div></section>
<section data-tab="Security"><div class="card"><h3>Connection</h3><div id="security"></div><button id="logout">Log out on this phone</button></div>
<div class="card"><h3>Activity log</h3><div id="log"></div></div></section>
</main>
<script>
const $ = (id) => document.getElementById(id);
const FILTERS = ["trend", "momentum", "volume", "bollinger", "volatility"];
let state, loadedForm = false;
async function call(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "X-CMA": "1" }, body: JSON.stringify(body) } : {});
  const data = await r.json();
  if (!r.ok) { if (r.status === 401) { $("app").hidden = true; $("login").hidden = false; } throw new Error(data.error); }
  return data;
}
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text, className: cls || "" });
const rows = (id, list) => $(id).replaceChildren(...(list.length ? list : [["None", ""]]).map(([a, b, cls]) => {
  const d = el("div", "", "row"); d.append(el("span", a), el("span", b, cls)); return d; }));
const cards = (id, list) => $(id).replaceChildren(...list.map(([a, b, cls]) => {
  const d = el("div", "", "card stat"); d.append(el("span", a), el("b", b, cls)); return d; }));
function stats(nets) {
  const won = nets.filter((n) => n > 0), lost = -nets.filter((n) => n <= 0).reduce((a, n) => a + n, 0);
  const total = nets.reduce((a, n) => a + n, 0), gain = won.reduce((a, n) => a + n, 0);
  return [["Net profit", total.toFixed(2), total < 0 ? "down" : "up"], ["Trades", nets.length],
    ["Win rate", nets.length ? (100 * won.length / nets.length).toFixed(1) + "%" : "-"],
    ["Profit factor", lost ? (gain / lost).toFixed(2) : "-"]];
}
function checks(id, all, on) {
  $(id).replaceChildren(...all.map((v) => { const l = el("label", ""), c = document.createElement("input");
    c.type = "checkbox"; c.value = v; c.checked = on.includes(v); l.append(c, v); return l; }));
}
const picked = (id) => [...$(id).querySelectorAll(":checked")].map((c) => c.value);
function show() {
  const d = state, day = new Date().setUTCHours(0, 0, 0, 0);
  const today = d.history.filter((t) => t.time >= day).reduce((a, t) => a + t.net, 0);
  $("balance").textContent = d.usdt === null ? "Add API key" : d.usdt.toFixed(2);
  $("state").textContent = d.positions.length + " open position(s), strategy: " + d.cfg.rule;
  cards("stats", [["Closed profit", d.history.reduce((a, t) => a + t.net, 0).toFixed(2)], ["Today", today.toFixed(2), today < 0 ? "down" : "up"],
    ["Status", d.halted ? "HALTED" : "Ready", d.halted ? "down" : "up"], ["Mode", { off: "Manual", semi: "Semi", auto: "Auto" }[d.mode]]]);
  rows("markets", d.markets.map((m) => [m.symbol.replace("USDT", "") + "  $" + m.price.toLocaleString() + "  · " + (m.signal?.action || "…"), (m.change > 0 ? "+" : "") + m.change.toFixed(2) + "%", m.change < 0 ? "down" : "up"]));
  let sum = 0; line($("curve"), [0, ...d.history.map((t) => (sum += t.net))]);
  if (!loadedForm) {
    for (const m of d.markets) $("pair").add(new Option(m.symbol));
    for (const k of ["risk", "maxUsdt", "maxOpen", "dailyLoss"]) $(k).value = d.cfg[k];
    checks("pairs", d.markets.map((m) => m.symbol), d.cfg.pairs); checks("strategies", FILTERS, d.cfg.strategies); $("rule").value = d.cfg.rule;
    loadedForm = true; chart();
  }
  $("mode").value = d.mode; picks();
  rows("positions", d.positions.map((p) => [p.symbol + " " + p.status + " " + (p.qty || ""), "SL " + (p.stopPrice || "-") + " / TP " + (p.targetPrice || "-")]));
  cards("analytics", stats(d.history.map((t) => t.net)));
  rows("history", d.history.slice(-20).reverse().map((t) => [t.symbol + " " + new Date(t.time).toLocaleString(), t.net.toFixed(2), t.net < 0 ? "down" : "up"]));
  rows("security", [["Environment", "Binance Demo"], ["Account API", d.problem || "Connected", d.problem ? "down" : "up"],
    ["Halt reason", d.halted || "None"], ["Last sync", new Date().toLocaleTimeString()]]);
  rows("log", d.log.map((t) => [t, ""]));
}
function picks() {
  const m = state.markets.find((x) => x.symbol === $("pair").value), s = m?.signal;
  $("picked").textContent = m ? m.symbol + " at " + m.price : "";
  rows("signal", s ? [["Action", s.action, s.action === "BUY" ? "up" : s.action === "SELL" ? "down" : ""], ["Why", s.reasons.join(", ")],
    ["Stop / target", s.stop ? s.stop + "% / " + s.target + "%" : "-"]] : [["Waiting for the next 5-minute check", ""]]);
}
async function chart() {
  try {
    const { rows: k } = await call("/candles", { symbol: $("pair").value, interval: $("interval").value });
    const c = $("chart"), w = c.width = 600, h = c.height = 300, g = c.getContext("2d");
    const hi = Math.max(...k.map((r) => r[2])), lo = Math.min(...k.map((r) => r[3]));
    const y = (v) => 8 + (hi - v) / (hi - lo || 1) * (h - 16), step = w / k.length;
    k.forEach(([, o, high, low, close], i) => { const x = i * step + step / 2;
      g.fillStyle = close >= o ? "#0ecb81" : "#f6465d";
      g.fillRect(x, y(high), 1, y(low) - y(high));
      g.fillRect(x - step / 3, y(Math.max(o, close)), step * 0.66, Math.max(1, Math.abs(y(o) - y(close)))); });
    g.fillStyle = "#848e9c"; g.font = "18px system-ui"; g.fillText(hi.toLocaleString(), 4, 20); g.fillText(lo.toLocaleString(), 4, h - 6);
    $("range").textContent = "Last " + k.length + " candles. Close " + k.at(-1)[4].toLocaleString();
  } catch (e) { $("msg").textContent = e.message; }
}
function line(c, v) {
  const w = c.width = 600, h = c.height = 300, g = c.getContext("2d"), hi = Math.max(...v, 1), lo = Math.min(...v, -1);
  g.strokeStyle = "#f0b90b"; g.lineWidth = 3; g.beginPath();
  v.forEach((x, i) => g.lineTo(i * w / (v.length - 1 || 1), 8 + (hi - x) / (hi - lo) * (h - 16))); g.stroke();
}
async function research() {
  const coins = ["BTC", "ETH", "BNB", "SOL", "XRP"], score = {}, lines = [];
  $("study").disabled = true;
  try {
    for (const coin of coins) {
      $("msg").textContent = "Testing " + coin + "...";
      const result = await call("/research", { symbol: coin + "USDT" });
      for (const [name, periods] of Object.entries(result)) periods.forEach((p, i) => {
        const s = (score[name] ||= [{ wins: 0, trades: 0 }, { wins: 0, trades: 0 }])[i];
        if (!p) return;
        s.trades += p.trades; if (p.ret > 0 && p.ret > p.hold.ret) s.wins++;
        lines.push([coin + " " + name + (i ? " 2023+" : " 2018-22"), p.ret + "% / " + p.drop + "% (" + p.hold.ret + "% / " + p.hold.drop + "%)", p.ret < 0 ? "down" : "up"]);
      });
    }
    rows("verdict", Object.entries(score).map(([name, s]) => { const ok = s.every((p) => p.wins >= 4 && p.trades >= 30);
      return [name + " (wins " + s[0].wins + " and " + s[1].wins + " of 5)", ok ? "PASS" : "FAIL", ok ? "up" : "down"]; }));
    rows("detail", lines); $("msg").textContent = "Research finished";
  } catch (e) { $("msg").textContent = e.message; }
  $("study").disabled = false;
}
async function load() { state = await call("/data"); $("login").hidden = true; $("app").hidden = false; show(); }
async function run(path, body) {
  $("msg").textContent = "Working...";
  try { const r = path && await call(path, body); await load(); $("msg").textContent = r?.message || ""; return r; }
  catch (e) { $("msg").textContent = e.message; }
}
document.querySelectorAll("section").forEach((s, i) => {
  const b = el("button", s.dataset.tab); s.hidden = i > 0; if (!i) b.className = "on";
  b.onclick = () => { document.querySelectorAll("section").forEach((x) => (x.hidden = x !== s));
    document.querySelectorAll("nav button").forEach((x) => (x.className = x === b ? "on" : "")); };
  document.querySelector("nav").append(b);
});
$("study").onclick = research;
$("enter").onclick = () => run("/login", { password: $("password").value });
$("stop").onclick = () => run("/stop", {});
$("resume").onclick = () => confirm("Resume trading?") && run("/resume", {});
$("mode").onchange = () => ($("mode").value !== "auto" || confirm("Let the bot trade Demo funds by itself?")) ? run("/mode", { mode: $("mode").value }) : show();
for (const id of ["buy", "approve", "close"]) $(id).onclick = () => confirm("DEMO " + id + " " + $("pair").value + "?") &&
  run("/" + id, { symbol: $("pair").value, stop: $("sl").value, target: $("tp").value });
$("save").onclick = () => run("/settings", { risk: $("risk").value, maxUsdt: $("maxUsdt").value, maxOpen: $("maxOpen").value,
  dailyLoss: $("dailyLoss").value, rule: $("rule").value, pairs: picked("pairs"), strategies: picked("strategies") });
$("pair").onchange = () => { picks(); chart(); };
$("interval").onchange = chart;
$("test").onclick = async () => {
  const r = await run("/backtest", { symbol: $("pair").value, interval: $("interval").value });
  if (!r) return;
  rows("result", [...stats(r.trades), ["Max drawdown", r.drawdown.toFixed(2) + "%"], ["Candles tested", r.candles],
    ["From", new Date(r.from).toLocaleDateString()]].map(([a, b, c]) => [a, String(b), c]));
};
$("logout").onclick = () => { fetch("/logout", { method: "POST", headers: { "X-CMA": "1" } }).then(() => location.reload()); };
setInterval(() => { if (!$("app").hidden) load().catch((e) => ($("msg").textContent = e.message)); }, 20000);
load().then(() => ($("msg").textContent = "")).catch(() => {});
</script>`;
