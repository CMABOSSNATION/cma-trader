export const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CMA CryptoTrader</title>
<style>body{background:#0c1117;color:#e6edf3;font:16px system-ui;max-width:600px;margin:auto;padding:12px}
input,select,button{font:inherit;width:100%;box-sizing:border-box;padding:10px;margin:4px 0;border-radius:6px;border:1px solid #334;background:#161d27;color:inherit}
button{background:#1f6feb}.red{background:#c93c37}pre{white-space:pre-wrap;background:#161d27;padding:10px;border-radius:8px}</style>
<h2>CMA CryptoTrader (DEMO)</h2>
<input id="password" type="password" placeholder="Password"><button id="login">Log in</button>
<p id="msg"></p>
<button class="red" id="stop">EMERGENCY STOP</button>
<pre id="out"></pre>
<label>Bot mode<select id="mode"><option value="off">Manual<option value="semi">Semi-automatic<option value="auto">Fully automatic</select></label>
<select id="symbol"><option>BTCUSDT<option>ETHUSDT<option>BNBUSDT</select>
<label>Stop-loss %<input id="sl" type="number" value="2"></label>
<label>Take-profit %<input id="tp" type="number" value="4"></label>
<button id="buy">Buy</button><button id="approve">Approve BUY signal</button>
<button id="close">Sell position</button><button id="resume">Resume after stop</button>
<script>
const $ = (id) => document.getElementById(id);
async function call(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "X-CMA": "1" }, body: JSON.stringify(body) } : {});
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
async function load() {
  const d = await call("/data");
  $("mode").value = d.mode;
  $("out").textContent = [d.halted ? "HALTED: " + d.halted : "Ready", "USDT free: " + d.usdt,
    "Closed trades: " + d.trades + ", wins: " + d.wins + ", net: " + d.net, "", "MARKETS (1h)", ...d.markets,
    "", "POSITIONS", ...d.positions, "", "LOG", ...d.log].join("\\n");
}
async function run(path, body) {
  $("msg").textContent = "Working...";
  try { const r = path && await call(path, body); if (path !== "/login") $("msg").textContent = r?.message || "";
    await load(); if (path === "/login" || !path) $("msg").textContent = ""; }
  catch (e) { $("msg").textContent = e.message; }
}
const order = () => ({ symbol: $("symbol").value, stop: $("sl").value, target: $("tp").value });
$("login").onclick = () => run("/login", { password: $("password").value });
$("stop").onclick = () => run("/stop", {});
$("resume").onclick = () => confirm("Resume trading?") && run("/resume", {});
$("mode").onchange = () => ($("mode").value !== "auto" || confirm("Let the bot trade DEMO funds by itself?")) ? run("/mode", { mode: $("mode").value }) : run();
for (const id of ["buy", "approve", "close"]) $(id).onclick = () => confirm("DEMO " + id + " " + $("symbol").value + "?") && run("/" + id, order());
setInterval(() => load().catch(() => {}), 60000);
run();
</script>`;
