# cfdash

A minimal, zero-dependency, Redash-inspired SQL dashboard built for **Cloudflare Workers**.

- **Authentication**: 100% delegated to **Cloudflare Access** (verifies the `Cf-Access-Jwt-Assertion` RS256 signature against your team JWKS, with optional email allowlist).
- **No scheduled runs**: Purely on-demand ad-hoc execution and dashboard refresh.
- **BigQuery via Cloudflare OIDC**: Uses Cloudflare Workers' `federated_credentials` binding (`provider: "gcp"`) — no service account JSON keys or static secrets inside your Worker.
- **Cloudflare Logs & Analytics SQL**: Uses the native keyless `ANALYTICS_SQL` binding out of the box, with optional Log Explorer REST API and live catalog introspection support.
- **SQLite Durable Object storage**: Saves queries, parameters, visualizations, and dashboards inside a single SQLite-backed Durable Object (`CfdashStore`) — no separate D1 setup required.
- **Parameters & Visualizations**: Supports `{{ param }}` placeholders (`text`, `number`, `date`, `datetime`, `enum`), compiled safely to BigQuery `@param` named parameters / Cloudflare `$param` bindings, plus built-in SVG charts (`table`, `counter`, `bar`, `line`, `area`, `pie`).

## Quick preview (no Cloudflare account required)

Requires **Node.js 22.0.0+**.

```sh
npx cfdash preview
```

Open `http://127.0.0.1:8787/` to explore a seeded demo dashboard with mock BigQuery and Cloudflare SQL bindings backed by `node:sqlite`.

## Deploy your own instance

### 1. Scaffold a Worker project

```sh
mkdir my-cfdash && cd my-cfdash
npx cfdash init --name my-cfdash
npm install
```

### 2. Deploy once to obtain your Worker ID

```sh
npx wrangler deploy
```

Find your immutable Worker script ID (you can also use `cf workers get my-cfdash` or the Cloudflare API):

```sh
curl "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/workers/my-cfdash" \
  --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" | jq -r '.result.id'
```

### 3. Protect the custom domain with Cloudflare Access

1. Attach a custom domain (e.g., `dash.example.com`) to your Worker and keep `workers_dev: false`.
2. In **Zero Trust > Access controls > Applications**:
   - Create a **self-hosted main app** for `dash.example.com` with your preferred IdP (e.g. Google + One-time PIN) and allow policy.
   - Copy the **Application Audience (AUD) Tag** and your team domain (`https://<your-team>.cloudflareaccess.com`).
   - Optionally create a **bypass app** for `dash.example.com/health` (`Everyone` -> `Bypass`) for unauthenticated deployment smoke checks.

### 4. Configure Google Cloud Workload Identity Federation (OIDC)

Generate the exact `gcloud` commands for your account and Worker ID:

```sh
npx cfdash print-gcp-wif \
  --account-id 00000000000000000000000000000000 \
  --worker-id <WORKER_ID> \
  --gcp-project my-gcp-project \
  --gcp-project-number 123456789012 \
  --dataset my_dataset
```

Notice two critical security invariants enforced by the generated commands:
- The issuer URI uses `.../federated` so only `federated_credentials` bindings can mint tokens.
- The attribute condition pins `assertion.sub == 'worker:<WORKER_ID>' && assertion.execution == 'deployed'`.

If your BigQuery dataset contains external tables backed by Google Cloud Storage, also grant `roles/storage.objectViewer` on that GCS bucket to the Worker federated principal.

### 5. Update `wrangler.jsonc` and redeploy

Enable the `federated_credentials` block (`binding: "GCP"`, `provider: "gcp"`, `workload_identity_provider`), set `CFDASH_ACCESS_TEAM_DOMAIN`, `CFDASH_ACCESS_AUD`, optional `CFDASH_ALLOWED_EMAILS`, `CFDASH_GCP_PROJECT`, and `CFDASH_BQ_LOCATION`, then run:

```sh
npx wrangler deploy
```

> **Note:** `federated_credentials` requires a current Wrangler release (4.173+). `analytics` (`ANALYTICS_SQL`) requires Wrangler 4.145.0+.

## Optional: Cloudflare Log Explorer REST API

The native `ANALYTICS_SQL` binding works with zero secrets for supported account-scoped datasets (`events.httpRequests`, `logs.workersLogs`, `states.d1Storage`, `events.analyticsEngine.*`).

To also enable live catalog introspection and legacy Log Explorer SQL queries (`access_requests`, zone-scoped `http_requests`), configure:

- `CFDASH_CF_ACCOUNT_ID` (var): 32-character Cloudflare account ID
- `CFDASH_CF_API_TOKEN` (secret): API token with Account Analytics Read / Log Explorer Read permissions

## Configuration reference

| Variable / Binding | Type | Purpose |
|---|---|---|
| `CFDASH_STORE` | SQLite Durable Object | Stores queries, visualizations, dashboards, and widgets (`CfdashStore`) |
| `ANALYTICS_SQL` | Analytics SQL binding | Keyless Cloudflare SQL API queries |
| `GCP` | Federated credential binding | Keyless Google Cloud OIDC auth for BigQuery |
| `CFDASH_ACCESS_TEAM_DOMAIN` | Var (required) | `https://<team>.cloudflareaccess.com` |
| `CFDASH_ACCESS_AUD` | Var (required) | Cloudflare Access Application AUD tag |
| `CFDASH_ALLOWED_EMAILS` | Var (optional) | Comma-separated email allowlist (enforced in addition to Access policy) |
| `CFDASH_GCP_PROJECT` | Var (optional) | Default BigQuery GCP project ID |
| `CFDASH_BQ_LOCATION` | Var (optional) | Default BigQuery job location (e.g. `US`, `asia-northeast1`) |
| `CFDASH_BQ_MAX_BYTES_BILLED` | Var (optional) | Guardrail cap for BigQuery bytes billed per query |
| `CFDASH_CF_ACCOUNT_ID` | Var (optional) | Enables Cloudflare SQL introspection & Log Explorer REST |
| `CFDASH_CF_API_TOKEN` | Secret (optional) | Token for SQL introspection & Log Explorer REST |
| `CFDASH_DEV_BYPASS_ACCESS` | Var (local only) | Only honored on `localhost` / `127.0.0.1`; rejected with `403` elsewhere |

## Parameter syntax

Use Redash-style placeholders inside SQL:

```sql
SELECT
  day,
  COUNT(*) AS events
FROM `my-gcp-project.my_dataset.events`
WHERE day >= {{ start_date }}
  AND env = {{ env }}
LIMIT {{ limit }}
```

- **BigQuery**: compiled to `@param` with `parameterMode: "NAMED"` and typed `queryParameters`.
- **Cloudflare SQL binding**: compiled to `$param` with typed `params`.
- **Log Explorer REST**: strictly validated against type/enum options and safely literal-escaped.

## Development

```sh
npm run check
npm test
npm pack --dry-run
npm run preview
```

## License

[MIT](LICENSE)