// node test.mjs  (fake Binance, for tests only)
import assert from "node:assert";
import w, { Bot } from "./index.js";

const orders = {}, lists = {};
globalThis.fetch = async (url, o) => {
  const u = new URL(url), q = Object.fromEntries(u.searchParams), p = u.pathname;
  let d = {};
  if (p.endsWith("account")) d = { balances: [{ asset: "USDT", free: "10000", locked: "0" }] };
  else if (p.endsWith("exchangeInfo")) d = { symbols: [{ filters: [{ filterType: "PRICE_FILTER", tickSize: "0.01000000" }, { filterType: "LOT_SIZE", stepSize: "0.00001000" }] }] };
  else if (p.endsWith("myTrades")) d = [];
  else if (p.endsWith("price")) d = { price: "100" };
  else if (p.endsWith("/oco")) {
    lists[q.listClientOrderId] = "EXECUTING";
    for (const k of ["aboveClientOrderId", "belowClientOrderId"]) orders[q[k]] = { status: "NEW" };
  } else if (p.endsWith("orderList")) {
    if (o.method === "DELETE") lists[q.listClientOrderId] = "ALL_DONE";
    else d = { listOrderStatus: lists[q.origClientOrderId] };
  } else if (p.endsWith("/order")) {
    if (o.method === "POST") orders[q.newClientOrderId] = { orderId: 1, status: "FILLED",
      executedQty: q.quantity || "1", cummulativeQuoteQty: q.quoteOrderQty || "99" };
    else d = orders[q.origClientOrderId];
  }
  return Response.json(d);
};
const memory = new Map();
const env = { PASSWORD: "p".repeat(16), BINANCE_KEY: "k", BINANCE_SECRET: "s" };
const object = new Bot({ storage: { get: async (k) => structuredClone(memory.get(k)), put: async (k, v) => memory.set(k, structuredClone(v)) } }, env);
env.BOT = { idFromName: () => 1, get: () => object };
let cookie = "";
const req = (path, body) => w.fetch(new Request("https://x" + path, body
  ? { method: "POST", headers: { "X-CMA": "1", Cookie: cookie }, body: JSON.stringify(body) }
  : { headers: { Cookie: cookie } }), env);

assert.equal((await req("/data")).status, 401);
assert.equal((await req("/login", { password: "bad" })).status, 400);
cookie = (await req("/login", { password: env.PASSWORD })).headers.get("Set-Cookie").split(";")[0];
const order = { symbol: "BTCUSDT", stop: 2, target: 4 };
assert.match((await (await req("/buy", order)).json()).message, /open/);
assert.equal((await req("/buy", order)).status, 400); // no duplicate
assert.match((await (await req("/close", order)).json()).message, /closed/);
assert.equal((await req("/buy", order)).status, 400); // cooldown
await req("/stop", {});
assert.equal((await req("/buy", { ...order, symbol: "ETHUSDT" })).status, 400);
const data = await (await req("/data")).json();
assert.equal(data.trades, 1);
const script = (await (await req("/")).text()).split("<script>")[1].split("</script>")[0];
new Function(script);
console.log("All tests passed");
