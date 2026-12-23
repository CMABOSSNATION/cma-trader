# CMA CryptoTrader (Cloudflare, Binance DEMO only)
1. Upload every file here to the GitHub repository `cma-trader`.
2. Cloudflare: Workers & Pages, import the repository, deploy.
3. Worker Settings, Variables and Secrets: PASSWORD (16+), BINANCE_KEY, BINANCE_SECRET.
4. Check `/health`, then open the main link.

Files: index.js (web, login, schedule), bot.js (orders and risk),
strategy.js (signals), binance.js, page.js, test.mjs.

Limits: 100 USDT per buy, 3 positions, 2% daily loss, pause after 3 losses,
1 hour cooldown. Signals use closed 1h candles, checked every 5 minutes.
