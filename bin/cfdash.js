#!/usr/bin/env node
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  CFDASH_VERSION,
  CfdashStore,
  createCfdashWorker,
  createNodeDurableObjectNamespace,
} from "../src/node-entry.js";

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      flags.help = true;
    } else if (arg === "--version" || arg === "-v") {
      flags.version = true;
    } else if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags[arg.slice(2)] = next;
          i += 1;
        } else {
          flags[arg.slice(2)] = "true";
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function printHelp() {
  console.log(`cfdash v${CFDASH_VERSION}

Usage:
  cfdash init [dir] [options]
  cfdash preview [--port 8787] [--host 127.0.0.1]
  cfdash print-gcp-wif [options]
  cfdash --version
  cfdash --help

Commands:
  init [dir]             Scaffold a Cloudflare Worker project using cfdash.
    --name <name>          Worker name (default: my-cfdash)
    --gcp-project <id>     Default BigQuery GCP project ID
    --gcp-location <loc>   Default BigQuery location (e.g. US, asia-northeast1)
    --gcp-provider <res>   Full WIF provider resource name
    --gcp-service-account  Optional SA email for WIF impersonation (55m token cache)
    --team-domain <url>    Cloudflare Access team domain (https://<team>.cloudflareaccess.com)
    --access-aud <aud>     Cloudflare Access Application Audience (AUD) tag
    --allowed-emails <csv> Optional comma-separated email allowlist

  preview                Run a local preview server with Node 22 SQLite and demo bindings.
    --port <port>          Listen port (default: 8787)
    --host <host>          Listen host (default: 127.0.0.1)

  print-gcp-wif          Print gcloud commands to trust a deployed Worker via OIDC.
    --account-id <id>      32-char Cloudflare account ID
    --worker-id <id>       Immutable Cloudflare Worker script ID
    --gcp-project <id>     GCP project ID
    --gcp-project-number   Numeric GCP project number
    --pool <id>            WIF pool ID (default: workers)
    --provider <id>        WIF provider ID (default: cloudflare)
    --gcp-service-account  Optional SA email for WIF impersonation
    --dataset <id>         Optional BigQuery dataset ID for roles/bigquery.dataViewer
`);
}

function runInit(positionals, flags) {
  const targetDir = path.resolve(positionals[0] || ".");
  const workerName = flags.name || path.basename(targetDir) || "my-cfdash";
  const gcpProject = flags["gcp-project"] || "";
  const gcpLocation = flags["gcp-location"] || "";
  const gcpProvider = flags["gcp-provider"] || "";
  const gcpServiceAccount = flags["gcp-service-account"] || "";
  const teamDomain = flags["team-domain"] || "https://your-team.cloudflareaccess.com";
  const accessAud = flags["access-aud"] || "REPLACE_WITH_ACCESS_AUD";
  const allowedEmails = flags["allowed-emails"] || "";

  fs.mkdirSync(path.join(targetDir, "src"), { recursive: true });

  const pkgPath = path.join(targetDir, "package.json");
  if (!fs.existsSync(pkgPath)) {
    fs.writeFileSync(
      pkgPath,
      JSON.stringify(
        {
          name: workerName,
          version: "0.1.0",
          private: true,
          type: "module",
          scripts: {
            deploy: "wrangler deploy",
            dev: "cfdash preview",
          },
          dependencies: {
            cfdash: `^${CFDASH_VERSION}`,
          },
        },
        null,
        2,
      ) + "\n",
    );
  }

  const vars = {
    CFDASH_ACCESS_TEAM_DOMAIN: teamDomain,
    CFDASH_ACCESS_AUD: accessAud,
  };
  if (allowedEmails) vars.CFDASH_ALLOWED_EMAILS = allowedEmails;
  if (gcpProject) vars.CFDASH_GCP_PROJECT = gcpProject;
  if (gcpLocation) vars.CFDASH_BQ_LOCATION = gcpLocation;

  const wranglerLines = [
    "{",
    '  "$schema": "./node_modules/wrangler/config-schema.json",',
    `  "name": ${JSON.stringify(workerName)},`,
    '  "main": "src/index.js",',
    '  "compatibility_date": "2026-12-24",',
    '  "workers_dev": false,',
    '  "durable_objects": {',
    '    "bindings": [',
    '      { "name": "CFDASH_STORE", "class_name": "CfdashStore" }',
    "    ]",
    "  },",
    '  "migrations": [',
    '    { "tag": "v1", "new_sqlite_classes": ["CfdashStore"] }',
    "  ],",
    '  "analytics": {',
    '    "binding": "ANALYTICS_SQL"',
    "  },",
  ];

  if (gcpProvider) {
    const cred = {
      binding: "GCP",
      provider: "gcp",
      workload_identity_provider: gcpProvider,
    };
    if (gcpServiceAccount) {
      cred.service_account = gcpServiceAccount;
      cred.scopes = [
        "https://www.googleapis.com/auth/bigquery",
        "https://www.googleapis.com/auth/devstorage.read_only",
      ];
    }
    wranglerLines.push(
      `  "federated_credentials": ${JSON.stringify([cred], null, 2).replace(/\n/g, "\n  ")},`,
    );
  } else {
    wranglerLines.push(
      "  // Uncomment after deploying once and running `cfdash print-gcp-wif`:",
      '  // "federated_credentials": [',
      "  //   {",
      '  //     "binding": "GCP",',
      '  //     "provider": "gcp",',
      '  //     "workload_identity_provider": "projects/123456789012/locations/global/workloadIdentityPools/workers/providers/cloudflare"',
      "  //   }",
      "  // ],",
    );
  }

  wranglerLines.push(`  "vars": ${JSON.stringify(vars, null, 2).replace(/\n/g, "\n  ")}`);
  wranglerLines.push("}");

  fs.writeFileSync(path.join(targetDir, "wrangler.jsonc"), wranglerLines.join("\n") + "\n");
  fs.writeFileSync(
    path.join(targetDir, "src", "index.js"),
    'export { CfdashStore, default } from "cfdash/worker";\n',
  );
  fs.writeFileSync(
    path.join(targetDir, ".gitignore"),
    "node_modules/\n.wrangler/\n.dev.vars*\n*.log\n",
  );
  fs.writeFileSync(
    path.join(targetDir, "README.md"),
    `# ${workerName}

Powered by [cfdash](https://github.com/stakme/cfdash).

## Setup

1. \`npm install\`
2. Deploy once with \`npx wrangler deploy\` (note the Worker ID via Cloudflare API or \`cf workers get ${workerName}\`).
3. Protect the custom domain with Cloudflare Access (plus a \`/health\` bypass app for smoke checks).
4. Run \`npx cfdash print-gcp-wif --account-id <CF_ACCOUNT_ID> --worker-id <WORKER_ID> --gcp-project <PROJECT_ID> --gcp-project-number <PROJECT_NUMBER>\` and apply the WIF commands to Google Cloud.
5. Enable \`federated_credentials\` in \`wrangler.jsonc\`, fill \`CFDASH_ACCESS_TEAM_DOMAIN\` and \`CFDASH_ACCESS_AUD\`, then redeploy with \`npx wrangler deploy\`.
`,
  );

  console.log(`Initialized cfdash project in ${targetDir}`);
  console.log("Generated: package.json, wrangler.jsonc, src/index.js, .gitignore, README.md");
}

function runPrintGcpWif(flags) {
  const accountId = flags["account-id"] || "<CLOUDFLARE_ACCOUNT_ID>";
  const workerId = flags["worker-id"] || "<WORKER_ID>";
  const projectId = flags["gcp-project"] || "<GCP_PROJECT_ID>";
  const projectNumber = flags["gcp-project-number"] || "<GCP_PROJECT_NUMBER>";
  const poolId = flags.pool || "workers";
  const providerId = flags.provider || "cloudflare";
  const serviceAccount = flags["gcp-service-account"] || "";
  const dataset = flags.dataset || "";

  const workerPrincipal = `principal://iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/subject/worker:${workerId}`;
  const iamMember = serviceAccount ? `serviceAccount:${serviceAccount}` : workerPrincipal;
  const providerResource = `projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`;

  const lines = [
    "# 1. Enable required APIs (if not already enabled)",
    `gcloud services enable iam.googleapis.com sts.googleapis.com${serviceAccount ? " iamcredentials.googleapis.com" : ""} bigquery.googleapis.com --project="${projectId}" --quiet`,
    "",
    "# 2. Create Workload Identity Pool",
    `gcloud iam workload-identity-pools create "${poolId}" \\`,
    `  --project="${projectId}" \\`,
    '  --location="global" \\',
    '  --display-name="Cloudflare Workers" \\',
    "  --quiet",
    "",
    "# 3. Create OIDC provider trusting ONLY the /federated issuer",
    `gcloud iam workload-identity-pools providers create-oidc "${providerId}" \\`,
    `  --project="${projectId}" \\`,
    '  --location="global" \\',
    `  --workload-identity-pool="${poolId}" \\`,
    '  --display-name="Cloudflare Workers Federated" \\',
    `  --issuer-uri="https://oidc.cloudflare.com/accounts/${accountId}/federated" \\`,
    '  --attribute-mapping="google.subject=assertion.sub" \\',
    `  --attribute-condition="assertion.sub == 'worker:${workerId}' && assertion.execution == 'deployed'" \\`,
    "  --quiet",
  ];

  if (serviceAccount) {
    lines.push(
      "",
      "# 4. Allow the deployed Worker identity to impersonate the service account",
      `gcloud iam service-accounts add-iam-policy-binding "${serviceAccount}" \\`,
      `  --project="${projectId}" \\`,
      '  --role="roles/iam.workloadIdentityUser" \\',
      `  --member="${workerPrincipal}" \\`,
      "  --quiet",
    );
  }

  lines.push(
    "",
    `# ${serviceAccount ? 5 : 4}. Grant BigQuery job creation permission`,
    `gcloud projects add-iam-policy-binding "${projectId}" \\`,
    `  --member="${iamMember}" \\`,
    '  --role="roles/bigquery.jobUser" \\',
    "  --quiet",
  );

  const stepNum = serviceAccount ? 6 : 5;
  if (dataset) {
    lines.push(
      "",
      `# ${stepNum}. Grant read-only access to BigQuery dataset ${dataset}`,
      `bq add-iam-policy-binding \\`,
      `  --member="${iamMember}" \\`,
      '  --role="roles/bigquery.dataViewer" \\',
      `  "${projectId}:${dataset}"`,
    );
  } else {
    lines.push(
      "",
      `# ${stepNum}. Grant read-only access to the target BigQuery dataset (and GCS bucket if querying external tables)`,
      `# bq add-iam-policy-binding --member="${iamMember}" --role="roles/bigquery.dataViewer" "${projectId}:<DATASET_ID>"`,
    );
  }

  const cred = {
    binding: "GCP",
    provider: "gcp",
    workload_identity_provider: providerResource,
  };
  if (serviceAccount) {
    cred.service_account = serviceAccount;
    cred.scopes = [
      "https://www.googleapis.com/auth/bigquery",
      "https://www.googleapis.com/auth/devstorage.read_only",
    ];
  }

  lines.push(
    "",
    `# ${stepNum + 1}. Add this binding to wrangler.jsonc:`,
    JSON.stringify({ federated_credentials: [cred] }, null, 2),
  );

  console.log(lines.join("\n"));
}

function createDemoBindings() {
  const days = [];
  const today = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * 86400000);
    days.push(d.toISOString().slice(0, 10));
  }

  const demoBqFetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/datasets")) {
      return new Response(JSON.stringify({
        datasets: [
          { datasetReference: { datasetId: "demo_analytics" }, location: "US" },
          { datasetReference: { datasetId: "edge_logs" }, location: "US" },
        ],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (u.pathname.includes("/datasets/") && u.pathname.endsWith("/tables")) {
      return new Response(JSON.stringify({
        tables: [
          { tableReference: { tableId: "daily_requests" }, type: "TABLE" },
          { tableReference: { tableId: "service_latency" }, type: "TABLE" },
        ],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (u.pathname.endsWith("/queries") && (init.method || "GET") === "POST") {
      const body = JSON.parse(init.body || "{}");
      const sql = String(body.query || "");
      const params = Object.fromEntries((body.queryParameters || []).map((p) => [p.name, p.parameterValue?.value]));
      if (/SELECT\s+1\b/i.test(sql) && !/FROM/i.test(sql)) {
        return new Response(JSON.stringify({
          jobComplete: true,
          jobReference: { jobId: "demo_ping_1" },
          totalRows: "1",
          totalBytesProcessed: "0",
          cacheHit: true,
          schema: { fields: [{ name: "ok", type: "INT64" }, { name: "checked_at", type: "TIMESTAMP" }] },
          rows: [{ f: [{ v: "1" }, { v: String(Date.now() / 1000) }] }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (/status/i.test(sql) || /country/i.test(sql)) {
        const items = [
          ["JP", 4820],
          ["US", 3190],
          ["DE", 1420],
          ["GB", 1180],
          ["SG", 890],
        ].slice(0, Math.min(Number(params.limit) || 5, 5));
        return new Response(JSON.stringify({
          jobComplete: true,
          jobReference: { jobId: "demo_country_1" },
          totalRows: String(items.length),
          totalBytesProcessed: "262144",
          cacheHit: false,
          schema: { fields: [{ name: "country", type: "STRING" }, { name: "requests", type: "INT64" }] },
          rows: items.map(([c, n]) => ({ f: [{ v: c }, { v: String(n) }] })),
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      const mult = params.env === "staging" ? 0.25 : 1;
      return new Response(JSON.stringify({
        jobComplete: true,
        jobReference: { jobId: "demo_bq_daily" },
        totalRows: String(days.length),
        totalBytesProcessed: "1048576",
        cacheHit: false,
        schema: {
          fields: [
            { name: "day", type: "DATE" },
            { name: "requests", type: "INT64" },
            { name: "errors", type: "INT64" },
            { name: "p95_ms", type: "FLOAT64" },
          ],
        },
        rows: days.map((day, idx) => ({
          f: [
            { v: day },
            { v: String(Math.round((12400 + idx * 1150 + (idx % 2) * 900) * mult)) },
            { v: String(Math.round((18 + (idx % 3) * 7) * mult)) },
            { v: String((42.5 + idx * 1.8 - (idx % 2) * 3.1).toFixed(1)) },
          ],
        })),
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ error: { message: "Demo endpoint not mocked" } }), { status: 404 });
  };

  const demoAnalyticsSql = {
    async query({ query, params = {} }) {
      if (/status/i.test(query)) {
        const limit = Math.min(Number(params.limit) || 10, 10);
        const rows = [
          { status: "200", requests: 18420 },
          { status: "304", requests: 4210 },
          { status: "302", requests: 1380 },
          { status: "404", requests: 412 },
          { status: "500", requests: 29 },
        ].slice(0, limit);
        return {
          data: rows,
          rows: rows.length,
          statistics: { elapsed_ms: 28, rows_read: 96500, bytes_read: 4200000 },
        };
      }
      if (/scriptName|workersLogs/i.test(query)) {
        const rows = [
          { timestamp: new Date(Date.now() - 120000).toISOString(), scriptName: "api-gateway", outcome: "ok", logType: "log" },
          { timestamp: new Date(Date.now() - 240000).toISOString(), scriptName: "edge-auth", outcome: "ok", logType: "log" },
          { timestamp: new Date(Date.now() - 390000).toISOString(), scriptName: "api-gateway", outcome: "exception", logType: "error" },
        ];
        return {
          data: rows,
          rows: rows.length,
          statistics: { elapsed_ms: 19, rows_read: 1200, bytes_read: 180000 },
        };
      }
      return {
        data: [{ count: 24451 }],
        rows: 1,
        statistics: { elapsed_ms: 12, rows_read: 24451, bytes_read: 920000 },
      };
    },
  };

  return { demoBqFetch, demoAnalyticsSql };
}

async function seedDemoData(worker, env) {
  const call = async (method, urlPath, body) => {
    const req = new Request(`http://127.0.0.1:8787${urlPath}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await worker.fetch(req, env);
    return res.json();
  };

  const existing = await call("GET", "/api/dashboards");
  if ((existing?.dashboards || []).length > 0) {
    return;
  }

  const q1 = await call("POST", "/api/queries", {
    name: "Daily Requests & Latency (BigQuery)",
    description: "7-day request volume, error count, and p95 latency.",
    datasource: "bigquery",
    sql: "SELECT\n  day,\n  requests,\n  errors,\n  p95_ms\nFROM `demo-project.demo_analytics.daily_requests`\nWHERE env = {{ env }}\nORDER BY day ASC",
    parameters: [{ name: "env", label: "Environment", type: "enum", defaultValue: "production", options: ["production", "staging"], required: true }],
    visualizations: [
      { id: "viz_table_default", name: "Table", type: "table", options: {} },
      { id: "viz_bq_area", name: "Requests Trend", type: "area", options: { xColumn: "day", yColumns: ["requests"] } },
      { id: "viz_bq_kpi", name: "Total Requests", type: "counter", options: { label: "7d Requests", valueColumn: "requests", counterMode: "sum" } },
    ],
  });

  const q2 = await call("POST", "/api/queries", {
    name: "HTTP Status Breakdown (Cloudflare SQL)",
    description: "Edge status codes via native ANALYTICS_SQL binding.",
    datasource: "cloudflare_sql",
    sql: "SELECT\n  edgeResponseStatus AS status,\n  COUNT(*) AS requests\nFROM events.httpRequests\nWHERE timestamp >= NOW() - INTERVAL '24' HOUR\nGROUP BY edgeResponseStatus\nORDER BY requests DESC\nLIMIT {{ limit }}",
    parameters: [{ name: "limit", label: "Limit", type: "number", defaultValue: "5", required: true }],
    visualizations: [
      { id: "viz_table_default", name: "Table", type: "table", options: {} },
      { id: "viz_cf_bar", name: "By Status", type: "bar", options: { xColumn: "status", yColumns: ["requests"], sortOrder: "desc" } },
      { id: "viz_cf_pie", name: "Share", type: "pie", options: { xColumn: "status", yColumns: ["requests"] } },
    ],
  });

  const q3 = await call("POST", "/api/queries", {
    name: "Top Countries (BigQuery)",
    datasource: "bigquery",
    sql: "SELECT country, requests\nFROM `demo-project.edge_logs.daily_requests`\nORDER BY requests DESC\nLIMIT {{ limit }}",
    parameters: [{ name: "limit", label: "Limit", type: "number", defaultValue: "5", required: true }],
    visualizations: [
      { id: "viz_table_default", name: "Table", type: "table", options: {} },
      { id: "viz_country_bar", name: "Country Traffic", type: "bar", options: { xColumn: "country", yColumns: ["requests"] } },
    ],
  });

  for (const q of [q1.query, q2.query, q3.query]) {
    const pv = {};
    for (const p of q.parameters) pv[p.name] = p.defaultValue;
    await call("POST", "/api/query/execute", {
      datasource: q.datasource,
      sql: q.sql,
      parameters: q.parameters,
      parameterValues: pv,
      queryId: q.id,
      persistResult: true,
    });
  }

  const d = await call("POST", "/api/dashboards", {
    name: "Edge & BigQuery Overview",
    slug: "overview",
    description: "Demo dashboard combining BigQuery (OIDC) and Cloudflare Analytics SQL.",
    tags: ["demo", "ops"],
  });

  const dashId = d.dashboard.id;
  await call("POST", `/api/dashboards/${dashId}/widgets`, {
    widgetType: "visualization",
    queryId: q1.query.id,
    visualizationId: "viz_bq_kpi",
    layout: { colSpan: 4, height: "compact", order: 0 },
  });
  await call("POST", `/api/dashboards/${dashId}/widgets`, {
    widgetType: "text",
    titleOverride: "Welcome to cfdash",
    textMarkdown: "## Zero-secret dashboards\n- **BigQuery** via Cloudflare Workers `federated_credentials` (OIDC)\n- **Cloudflare Logs** via native `ANALYTICS_SQL` binding\n- **Auth** via Cloudflare Access JWT verification\n- No cron jobs or scheduled queries.",
    layout: { colSpan: 8, height: "compact", order: 1 },
  });
  await call("POST", `/api/dashboards/${dashId}/widgets`, {
    widgetType: "visualization",
    queryId: q1.query.id,
    visualizationId: "viz_bq_area",
    layout: { colSpan: 8, height: "normal", order: 2 },
  });
  await call("POST", `/api/dashboards/${dashId}/widgets`, {
    widgetType: "visualization",
    queryId: q2.query.id,
    visualizationId: "viz_cf_pie",
    layout: { colSpan: 4, height: "normal", order: 3 },
  });
  await call("POST", `/api/dashboards/${dashId}/widgets`, {
    widgetType: "visualization",
    queryId: q2.query.id,
    visualizationId: "viz_cf_bar",
    layout: { colSpan: 6, height: "normal", order: 4 },
  });
  await call("POST", `/api/dashboards/${dashId}/widgets`, {
    widgetType: "visualization",
    queryId: q3.query.id,
    visualizationId: "viz_table_default",
    layout: { colSpan: 6, height: "normal", order: 5 },
  });
}

async function runPreview(flags) {
  const port = Number(flags.port || 8787);
  const host = flags.host || "127.0.0.1";
  const worker = createCfdashWorker();
  const storeNs = createNodeDurableObjectNamespace(CfdashStore, ":memory:");
  const { demoBqFetch, demoAnalyticsSql } = createDemoBindings();

  const env = {
    CFDASH_STORE: storeNs,
    CFDASH_DEV_BYPASS_ACCESS: "true",
    CFDASH_DEV_EMAIL: "demo@example.com",
    CFDASH_GCP_PROJECT: "demo-project",
    CFDASH_BQ_LOCATION: "US",
    GCP: { fetch: demoBqFetch },
    ANALYTICS_SQL: demoAnalyticsSql,
  };

  await seedDemoData(worker, env);

  const server = http.createServer(async (req, res) => {
    try {
      const url = `http://${host}:${port}${req.url || "/"}`;
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) {
          headers.set(k, Array.isArray(v) ? v.join(", ") : v);
        }
      }
      const request = new Request(url, {
        method: req.method || "GET",
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : rawBody,
      });
      const response = await worker.fetch(request, env);
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      const buf = Buffer.from(await response.arrayBuffer());
      res.end(buf);
    } catch (err) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
  });

  server.listen(port, host, () => {
    console.log(`cfdash preview running at http://${host}:${port}/ (demo data + mock OIDC/SQL bindings)`);
  });

  const shutdown = () => {
    storeNs.closeAll();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  if (flags.version) {
    console.log(CFDASH_VERSION);
    return;
  }
  const cmd = positionals[0];
  if (!cmd || flags.help) {
    printHelp();
    return;
  }
  if (cmd === "init") {
    runInit(positionals.slice(1), flags);
  } else if (cmd === "preview") {
    await runPreview(flags);
  } else if (cmd === "print-gcp-wif") {
    runPrintGcpWif(flags);
  } else {
    console.error(`Unknown command: ${cmd}`);
    printHelp();
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
