# Jptedori

2026年・2027年の税制改正・協会けんぽ料率に対応した無料の手取り計算シミュレーター。年収200万〜2,000万円の手取り・所得税・住民税・社会保険料・ふるさと納税上限を登録不要で瞬時に算出。

**Live Web App:** [https://jptedori.com/](https://jptedori.com/)

## Key Highlights
- **Free & Browser-First**: Runs directly in the browser with zero signup required.
- **Fast Edge Delivery**: Built with Astro static generation and Cloudflare Workers.
- **Read-Only MCP Server**: Exposes a public Streamable HTTP Model Context Protocol endpoint at `https://jptedori.com/mcp` (server card: `https://jptedori.com/mcp/server-card`).

## Local Development
```bash
npm install
npm run dev
npm run build
```

## Configuration
Copy `wrangler.toml` / `wrangler.jsonc` placeholders (`YOUR_CLOUDFLARE_ACCOUNT_ID`, `YOUR_D1_DATABASE_ID`) to your own Cloudflare account before deploying.

---
Website: https://jptedori.com/
