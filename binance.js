// Signed requests to Binance Spot DEMO. The base URL is fixed on purpose.
const BASE = "https://demo-api.binance.com";
const enc = new TextEncoder();

export async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function api(env, path, params = {}, method = "GET", signed = false) {
  let query = new URLSearchParams(params).toString();
  const headers = {};
  if (signed) {
    query += `${query ? "&" : ""}recvWindow=5000&timestamp=${Date.now()}`;
    query += `&signature=${await hmac(env.BINANCE_SECRET, query)}`;
    headers["X-MBX-APIKEY"] = env.BINANCE_KEY;
  }
  const r = await fetch(`${BASE}${path}?${query}`, { method, headers });
  const data = await r.json().catch(() => null);
  if (!r.ok || data === null) {
    const e = new Error(`Binance ${r.status}: ${data?.msg || "no message"}`);
    e.rejected = r.status >= 400 && r.status < 500; // definitely not executed
    throw e;
  }
  return data;
}

export const floor = (value, step) => {
  const places = Math.max(0, step.indexOf("1") - step.indexOf("."));
  return (Math.floor(value / +step + 1e-9) * +step).toFixed(places);
};
