# Shadowing Practice — Cloudflare Worker API

Lightweight Cloudflare Worker gateway serving the Shadowing Practice lesson catalog and audio metadata from Supabase.

## Endpoints

- `GET /health` — Public health check
- `GET /v1/shadowing/topics` (alias: `/shadowing/topics`) — Active topics with published `passage_count` (requires `x-api-key`)
- `GET /v1/shadowing/passages?topic_id=&level=` (alias: `/shadowing/passages`) — Published passages with audio metadata and `sentence_count` (requires `x-api-key`)
- `GET /v1/shadowing/passages/:id` (alias: `/shadowing/passages/:id`) — Full passage detail with ordered sentences and per-sentence WAV URLs (requires `x-api-key`)

## Development & Verification

```bash
cd shadowing-backend/cloudflare-worker
npm install
npm run check   # Generate types, format check, Workers lint, typecheck
npm test        # Run contract tests inside Cloudflare Workers runtime
npm run build   # Build Worker bundle & source maps
```

## Deploy to Cloudflare

1. Sign in with the Cloudflare CLI:
   ```bash
   npx cf auth login
   ```
2. Create a local secrets file `.dev.vars` (gitignored; see `.dev.vars.example`) containing:
   - `API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
3. Deploy the Worker and upload secrets in one step:
   ```bash
   npx cf deploy --secrets-file .dev.vars
   ```
   *(Or deploy first with `npm run deploy` and set individual secrets via `npx wrangler secret put <NAME> --name shadowing-practice-api`.)*

## CI/CD with GitHub Actions

The workflow at `../.github/workflows/deploy-cloudflare-worker.yml` automatically runs `npm run check`, `npm test`, `npm run build`, and `npx cf deploy` on every push to `develop` or `main` affecting `cloudflare-worker/**` (and supports manual runs via `workflow_dispatch`).

Configure these repository secrets in GitHub (**Settings → Secrets and variables → Actions**):
- `CLOUDFLARE_API_TOKEN` *(required)* — API token with **Edit Cloudflare Workers** permission.
- `CLOUDFLARE_ACCOUNT_ID` *(optional if your token has access to a single account)* — Your Cloudflare Account ID.

> Runtime Worker secrets (`API_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`) remain stored directly on Cloudflare and are preserved across CI deployments.

> **Observability Note:** `cloudflare.config.ts` enables Workers Logs, Issues, and Traces (`headSamplingRate: 0.05`). Usage beyond your Cloudflare plan's included allowance may incur charges — see [Cloudflare Observability Pricing](https://developers.cloudflare.com/observability/pricing/).
