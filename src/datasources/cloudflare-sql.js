import { compileForCloudflareSql, compileForLogExplorerSql } from "../sql/parameters.js";

const ZONE_OR_ACCOUNT_ID_RE = /^[a-f0-9]{32}$/i;

const BUILTIN_DATASETS = [
  {
    name: "events.httpRequests",
    title: "HTTP Requests (Adaptive Sampled)",
    category: "HTTP Traffic",
    description: "Edge HTTP request metrics aggregated with automatic sample weighting.",
    columns: [
      { name: "timestamp", data_type: "DateTime" },
      { name: "edgeResponseStatus", data_type: "UInt16" },
      { name: "clientRequestHTTPHost", data_type: "String" },
      { name: "clientRequestPath", data_type: "String" },
      { name: "clientCountryName", data_type: "String" },
      { name: "cacheCacheStatus", data_type: "String" },
      { name: "edgeResponseBytes", data_type: "UInt64" },
    ],
  },
  {
    name: "logs.workersLogs",
    title: "Workers Logs",
    category: "Developer Platform",
    description: "Structured Worker log entries and invocation outcomes.",
    columns: [
      { name: "timestamp", data_type: "DateTime" },
      { name: "scriptName", data_type: "String" },
      { name: "outcome", data_type: "String" },
      { name: "logType", data_type: "String" },
      { name: "eventType", data_type: "String" },
    ],
  },
  {
    name: "states.d1Storage",
    title: "D1 Storage State",
    category: "Storage",
    description: "Point-in-time D1 database storage observations.",
    columns: [
      { name: "timestamp", data_type: "DateTime" },
      { name: "databaseId", data_type: "String" },
      { name: "databaseSizeBytes", data_type: "UInt64" },
    ],
  },
  {
    name: 'events.analyticsEngine."example-dataset"',
    title: "Workers Analytics Engine",
    category: "Custom Telemetry",
    description: "Custom event streams written via Analytics Engine bindings.",
    columns: [
      { name: "timestamp", data_type: "DateTime" },
      { name: "index1", data_type: "String" },
      { name: "blob1", data_type: "String" },
      { name: "double1", data_type: "Float64" },
    ],
  },
];

const STARTER_TEMPLATES = [
  {
    name: "HTTP status breakdown (last N hours)",
    datasource: "cloudflare_sql",
    sql: "SELECT\n  edgeResponseStatus AS status,\n  COUNT(*) AS requests\nFROM events.httpRequests\nWHERE timestamp >= NOW() - INTERVAL '24' HOUR\nGROUP BY edgeResponseStatus\nORDER BY requests DESC\nLIMIT {{ limit }}",
    parameters: [{ name: "limit", label: "Limit", type: "number", defaultValue: "10", required: true }],
  },
  {
    name: "Recent Workers logs",
    datasource: "cloudflare_sql",
    sql: "SELECT\n  timestamp,\n  scriptName,\n  outcome,\n  logType\nFROM logs.workersLogs\nWHERE timestamp >= {{ since }}\nORDER BY timestamp DESC\nLIMIT 50",
    parameters: [
      {
        name: "since",
        label: "Since (ISO-8601)",
        type: "datetime",
        defaultValue: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        required: true,
      },
    ],
  },
  {
    name: "Log Explorer: Access requests (optional API token)",
    datasource: "cloudflare_log_explorer",
    sql: "SELECT CreatedAt, AppDomain, Action, Allowed, Country, Email\nFROM access_requests\nWHERE Date >= {{ start_date }}\nLIMIT 50",
    parameters: [
      {
        name: "start_date",
        label: "Start Date",
        type: "date",
        defaultValue: new Date().toISOString().slice(0, 10),
        required: true,
      },
    ],
  },
];

function stripSqlCommentsAndLiterals(sql) {
  let out = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (!inSingle && !inDouble) {
      if (ch === "-" && next === "-") {
        while (i < sql.length && sql[i] !== "\n") i += 1;
        out += " ";
        continue;
      }
      if (ch === "/" && next === "*") {
        i += 2;
        while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) i += 1;
        i += 2;
        out += " ";
        continue;
      }
      if (ch === "'") {
        inSingle = true;
        out += "''";
        i += 1;
        continue;
      }
      if (ch === '"') {
        inDouble = true;
        out += '""';
        i += 1;
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (inSingle && ch === "'") {
      if (next === "'") {
        i += 2;
        continue;
      }
      inSingle = false;
    } else if (inDouble && ch === '"') {
      if (next === '"') {
        i += 2;
        continue;
      }
      inDouble = false;
    }
    i += 1;
  }
  return out;
}

function inferColumns(rows) {
  const seen = new Set();
  const cols = [];
  for (const row of rows.slice(0, 20)) {
    if (!row || typeof row !== "object") {
      continue;
    }
    for (const [key, value] of Object.entries(row)) {
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      let type = "STRING";
      if (typeof value === "number") {
        type = Number.isInteger(value) ? "INT64" : "FLOAT64";
      } else if (typeof value === "boolean") {
        type = "BOOL";
      }
      cols.push({ name: key, type });
    }
  }
  return cols;
}

export async function executeCloudflareSql(env, request) {
  if (!env?.ANALYTICS_SQL || typeof env.ANALYTICS_SQL.query !== "function") {
    return {
      ok: false,
      status: 400,
      error: "Cloudflare Analytics SQL binding env.ANALYTICS_SQL is not configured.",
      hint: 'Add "analytics": { "binding": "ANALYTICS_SQL" } to wrangler.jsonc (requires Wrangler >= 4.145.0).',
    };
  }

  let compiled;
  try {
    compiled = compileForCloudflareSql(
      request.sql,
      request.parameters ?? [],
      request.parameterValues ?? {},
    );
  } catch (err) {
    return { ok: false, status: 400, error: err instanceof Error ? err.message : String(err) };
  }

  const sanitized = stripSqlCommentsAndLiterals(compiled.query);
  if (/\b(accountTag|zoneTag)\b/i.test(sanitized)) {
    return {
      ok: false,
      status: 400,
      error: "Remove accountTag / zoneTag predicates when using the native ANALYTICS_SQL binding.",
      hint: "The binding automatically scopes queries to the Worker's owning Cloudflare account and rejects explicit tenancy filters.",
    };
  }
  if (/\bFORMAT\s+[a-z0-9_]+\s*;?\s*$/i.test(sanitized.trim())) {
    return {
      ok: false,
      status: 400,
      error: "Remove the trailing FORMAT clause when using the native ANALYTICS_SQL binding.",
      hint: "The ANALYTICS_SQL binding expects the default JSON response with statistics.",
    };
  }

  const queryArgs = compiled.params
    ? { query: compiled.query, params: compiled.params }
    : { query: compiled.query };

  const startedAt = Date.now();
  let response;
  try {
    response = await env.ANALYTICS_SQL.query(queryArgs);
  } catch (err) {
    if (err && err.retryable === true) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        response = await env.ANALYTICS_SQL.query(queryArgs);
      } catch (retryErr) {
        return {
          ok: false,
          status: 502,
          error: retryErr instanceof Error ? retryErr.message : String(retryErr),
          hint: "Retryable Analytics SQL error persisted after one retry.",
        };
      }
    } else {
      return {
        ok: false,
        status: 400,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const rows = Array.isArray(response?.data) ? response.data : [];
  const columns = inferColumns(rows);
  const stats = response?.statistics ?? {};
  return {
    ok: true,
    result: {
      columns,
      rows,
      meta: {
        datasource: "cloudflare_sql",
        rowCount: rows.length,
        totalRows: typeof response?.rows === "number" ? response.rows : rows.length,
        truncated: false,
        elapsedMs: typeof stats.elapsed_ms === "number" ? stats.elapsed_ms : Date.now() - startedAt,
        rowsRead: typeof stats.rows_read === "number" ? stats.rows_read : null,
        bytesRead: typeof stats.bytes_read === "number" ? stats.bytes_read : null,
      },
    },
  };
}

export async function executeCloudflareLogExplorer(env, request, fetchImpl = fetch) {
  const token = (env?.CFDASH_CF_API_TOKEN || "").trim();
  const accountId = (request.datasourceOptions?.accountId || env?.CFDASH_CF_ACCOUNT_ID || "").trim();
  const zoneId = (request.datasourceOptions?.zoneId || "").trim();

  if (!token || (!accountId && !zoneId)) {
    return {
      ok: false,
      status: 400,
      error: "Cloudflare Log Explorer REST API is not configured.",
      hint: "Set CFDASH_CF_API_TOKEN and CFDASH_CF_ACCOUNT_ID secrets, or switch to the keyless Cloudflare SQL (Binding) datasource.",
    };
  }

  if (zoneId && !ZONE_OR_ACCOUNT_ID_RE.test(zoneId)) {
    return { ok: false, status: 400, error: "Invalid Cloudflare zoneId (expected 32 hex chars)." };
  }
  if (!zoneId && !ZONE_OR_ACCOUNT_ID_RE.test(accountId)) {
    return { ok: false, status: 400, error: "Invalid Cloudflare accountId (expected 32 hex chars)." };
  }

  let compiled;
  try {
    compiled = compileForLogExplorerSql(
      request.sql,
      request.parameters ?? [],
      request.parameterValues ?? {},
    );
  } catch (err) {
    return { ok: false, status: 400, error: err instanceof Error ? err.message : String(err) };
  }

  const endpoint = zoneId
    ? `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/logs/explorer/query/sql`
    : `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/logs/explorer/query/sql`;

  const url = new URL(endpoint);
  url.searchParams.set("query", compiled.query);

  const startedAt = Date.now();
  let res;
  try {
    res = await fetchImpl(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, status: res.ok ? 502 : res.status, error: `Log Explorer HTTP ${res.status}` };
  }

  if (!res.ok || data?.success === false) {
    const msg = data?.errors?.[0]?.message || `Log Explorer HTTP ${res.status}`;
    return { ok: false, status: res.status >= 400 ? res.status : 502, error: msg };
  }

  const rows = Array.isArray(data?.result) ? data.result : [];
  return {
    ok: true,
    result: {
      columns: inferColumns(rows),
      rows,
      meta: {
        datasource: "cloudflare_log_explorer",
        rowCount: rows.length,
        totalRows: rows.length,
        truncated: rows.length >= 10000,
        elapsedMs: Date.now() - startedAt,
      },
    },
  };
}

export async function getCloudflareSchema(env, params = {}, fetchImpl = fetch) {
  const token = (env?.CFDASH_CF_API_TOKEN || "").trim();
  const accountId = (env?.CFDASH_CF_ACCOUNT_ID || "").trim();
  const introspectionEnabled = Boolean(token && ZONE_OR_ACCOUNT_ID_RE.test(accountId));
  const datasetName = typeof params.dataset === "string" ? params.dataset.trim() : "";

  if (introspectionEnabled) {
    try {
      const url = new URL(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/analytics/sql/introspection`,
      );
      if (datasetName) {
        url.searchParams.set("dataset_name", datasetName);
        url.searchParams.set("include_columns", "true");
      }
      const res = await fetchImpl(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.datasets)) {
          return {
            ok: true,
            enabled: Boolean(env?.ANALYTICS_SQL),
            introspectionEnabled: true,
            datasets: data.datasets,
            starterTemplates: STARTER_TEMPLATES,
          };
        }
      }
    } catch {
      // Fall through to built-in catalog reference on introspection error.
    }
  }

  return {
    ok: true,
    enabled: Boolean(env?.ANALYTICS_SQL),
    introspectionEnabled: false,
    datasets: datasetName
      ? BUILTIN_DATASETS.filter((d) => d.name === datasetName)
      : BUILTIN_DATASETS,
    starterTemplates: STARTER_TEMPLATES,
    note: introspectionEnabled
      ? "Showing built-in dataset reference because live introspection did not succeed."
      : "Showing built-in dataset reference. Set CFDASH_CF_API_TOKEN and CFDASH_CF_ACCOUNT_ID for live catalog discovery and Log Explorer REST queries.",
  };
}
