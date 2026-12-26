// Web routes, login cookie and the 5-minute schedule.
import { api, hmac } from "./binance.js";
import { Bot } from "./bot.js";
import { PAGE } from "./page.js";
export { Bot };

const bot = (env) => env.BOT.get(env.BOT.idFromName("main"));
const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

async function loggedIn(request, env) {
  const [, expires, sig] = (request.headers.get("Cookie") || "").match(/s=(\d+)\.([0-9a-f]+)/) || [];
  return Boolean(expires) && +expires > Date.now() && sig === (await hmac(env.PASSWORD, expires));
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/") return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    if (pathname === "/health") {
      try { await api(env, "/api/v3/time"); return json({ binance: "reachable" }); }
      catch (e) { return json({ error: e.message }, 502); }
    }
    if (pathname === "/logout" && request.method === "POST")
      return json({ ok: true }, 200, { "Set-Cookie": "s=; Max-Age=0; HttpOnly; Secure; SameSite=Strict; Path=/" });
    if (!env.PASSWORD || env.PASSWORD.length < 16) return json({ error: "Set a PASSWORD secret of 16+ characters" }, 500);
    if (request.method === "POST" && request.headers.get("X-CMA") !== "1") return json({ error: "Bad origin" }, 403);
    if (pathname === "/tick") return json({ error: "Not found" }, 404); // schedule only
    if (pathname !== "/login" && !(await loggedIn(request, env))) return json({ error: "Please log in" }, 401);
    const reply = await bot(env).fetch(request);
    if (pathname !== "/login" || !reply.ok) return reply;
    const { token } = await reply.json();
    return json({ ok: true }, 200, { "Set-Cookie": `s=${token}; HttpOnly; Secure; SameSite=Strict; Path=/` });
  },
  async scheduled(event, env) {
    await bot(env).fetch(new Request("https://bot/tick"));
  },
};
