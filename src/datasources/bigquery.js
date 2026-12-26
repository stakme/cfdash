import { compileForBigQuery } from "../sql/parameters.js";

const PROJECT_ID_RE = /^[a-z][a-z0-9-]{4,29}$/;
const RESOURCE_ID_RE = /^[a-zA-Z0-9_]+$/;
const MAX_RESULTS_DEFAULT = 2000;
const MAX_POLL_ATTEMPTS = 3;

const GCP_ERROR_HINTS = {
  gcp_identity_provider_invalid:
    "Check workload_identity_provider in wrangler.jsonc (must use the numeric GCP project number).",
  gcp_exchange_denied:
    "Google STS rejected the Cloudflare OIDC token. Verify the WIF provider issuer uses .../federated and attribute-condition matches worker:<WORKER_ID> && execution == 'deployed'.",
  gcp_impersonation_denied:
    "IAM Credentials rejected impersonation. Grant roles/iam.workloadIdentityUser on the service account to the Worker principal.",
  gcp_delegation_denied:
    "Google OAuth2 rejected delegation. Verify Workspace delegation scopes and active subject.",
  gcp_unavailable:
    "Google Cloud STS or BigQuery was temporarily unavailable or timed out.",
  gcp_host_not_allowed:
    "Blocked host or URL format for the GCP federated credential binding.",
  authorization_error:
    "Cloudflare federated_credentials binding configuration failed validation.",
};

function classifyBindingError(err) {
  const message = err instanceof Error ? err.message : String(err);
  const match = /^([a-z0-9_]+):/.exec(message);
  const code = match?.[1] ?? "";
  if (code && GCP_ERROR_HINTS[code]) {
    return {
      status: code === "gcp_host_not_allowed" || code === "authorization_error" ? 400 : 502,
      code,
      error: message,
      hint: GCP_ERROR_HINTS[code],
    };
  }
  return {
    status: 502,
    code: "bigquery_request_failed",
    error: message,
    hint: "Verify the env.GCP federated_credentials binding and BigQuery IAM permissions.",
  };
}

function resolveProjectId(env, options = {}) {
  const raw = (options.projectId || env?.CFDASH_GCP_PROJECT || "").trim();
  if (!raw) {
    throw Object.assign(
      new Error("Missing GCP project ID. Configure CFDASH_GCP_PROJECT or specify a project ID."),
      { status: 400 },
    );
  }
  if (!PROJECT_ID_RE.test(raw)) {
    throw Object.assign(new Error(`Invalid GCP project ID "${raw}".`), { status: 400 });
  }
  return raw;
}

function decodeBqValue(value, field) {
  if (value === null || value === undefined) {
    return null;
  }
  if (field.mode === "REPEATED") {
    if (!Array.isArray(value)) {
      return [];
    }
    const itemField = { ...field, mode: "NULLABLE" };
    return value.map((entry) => decodeBqValue(entry?.v, itemField));
  }

  const type = String(field.type || "STRING").toUpperCase();
  if (type === "RECORD" || type === "STRUCT") {
    const subFields = Array.isArray(field.fields) ? field.fields : [];
    const cells = Array.isArray(value?.f) ? value.f : [];
    const obj = {};
    for (let i = 0; i < subFields.length; i += 1) {
      obj[subFields[i].name] = decodeBqValue(cells[i]?.v, subFields[i]);
    }
    return obj;
  }

  if (type === "BOOL" || type === "BOOLEAN") {
    return value === true || String(value).toLowerCase() === "true";
  }

  if (type === "INTEGER" || type === "INT64") {
    const str = String(value);
    if (/^-?\d+$/.test(str)) {
      const num = Number(str);
      if (Number.isSafeInteger(num)) {
        return num;
      }
    }
    return str;
  }

  if (type === "FLOAT" || type === "FLOAT64") {
    const num = Number(value);
    return Number.isFinite(num) ? num : String(value);
  }

  if (type === "NUMERIC" || type === "BIGNUMERIC") {
    const num = Number(value);
    if (Number.isFinite(num) && Math.abs(num) < 1e12 && String(num) === String(value).replace(/\.?0+$/, "")) {
      return num;
    }
    return String(value);
  }

  if (type === "TIMESTAMP") {
    const epochSeconds = Number(value);
    if (Number.isFinite(epochSeconds)) {
      return new Date(Math.round(epochSeconds * 1000)).toISOString();
    }
    return String(value);
  }

  return typeof value === "string" ? value : String(value);
}

export function normalizeBigQueryResult(payload, elapsedMs, maxResults = MAX_RESULTS_DEFAULT) {
  const fields = Array.isArray(payload?.schema?.fields) ? payload.schema.fields : [];
  const columns = fields.map((field) => ({
    name: field.name,
    type: String(field.type || "STRING").toUpperCase(),
  }));
  const rawRows = Array.isArray(payload?.rows) ? payload.rows : [];
  const rows = rawRows.map((row) => {
    const cells = Array.isArray(row?.f) ? row.f : [];
    const obj = {};
    for (let i = 0; i < fields.length; i += 1) {
      obj[fields[i].name] = decodeBqValue(cells[i]?.v, fields[i]);
    }
    return obj;
  });

  const totalRows = payload?.totalRows !== undefined ? Number(payload.totalRows) : rows.length;
  return {
    columns,
    rows,
    meta: {
      datasource: "bigquery",
      rowCount: rows.length,
      totalRows: Number.isFinite(totalRows) ? totalRows : rows.length,
      truncated: Boolean(payload?.pageToken) || (Number.isFinite(totalRows) && totalRows > rows.length) || rows.length >= maxResults,
      elapsedMs,
      totalBytesProcessed: payload?.totalBytesProcessed !== undefined ? Number(payload.totalBytesProcessed) : null,
      cacheHit: Boolean(payload?.cacheHit),
      jobId: payload?.jobReference?.jobId ?? null,
    },
  };
}

export async function executeBigQuery(env, request) {
  if (!env?.GCP || typeof env.GCP.fetch !== "function") {
    return {
      ok: false,
      status: 400,
      error: "BigQuery binding env.GCP is not configured.",
      hint: "Add a federated_credentials binding named GCP with provider: \"gcp\" to wrangler.jsonc.",
    };
  }

  let projectId;
  try {
    projectId = resolveProjectId(env, request.datasourceOptions);
  } catch (err) {
    return { ok: false, status: err.status ?? 400, error: err.message };
  }

  let compiled;
  try {
    compiled = compileForBigQuery(
      request.sql,
      request.parameters ?? [],
      request.parameterValues ?? {},
    );
  } catch (err) {
    return { ok: false, status: 400, error: err instanceof Error ? err.message : String(err) };
  }

  const maxResults = Math.min(
    Math.max(Number(request.maxResults) || MAX_RESULTS_DEFAULT, 1),
    MAX_RESULTS_DEFAULT,
  );
  const location = (request.datasourceOptions?.location || env.CFDASH_BQ_LOCATION || "").trim() || undefined;
  const maxBytesBilled = (env.CFDASH_BQ_MAX_BYTES_BILLED || "").trim();

  const body = {
    query: compiled.query,
    useLegacySql: false,
    maxResults,
    timeoutMs: 25000,
  };
  if (compiled.parameterMode) {
    body.parameterMode = compiled.parameterMode;
    body.queryParameters = compiled.queryParameters;
  }
  if (location) {
    body.location = location;
  }
  if (/^\d+$/.test(maxBytesBilled)) {
    body.maximumBytesBilled = maxBytesBilled;
  }

  const startedAt = Date.now();
  const baseUrl = `https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(projectId)}/queries`;

  let response;
  try {
    response = await env.GCP.fetch(baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    return { ok: false, ...classifyBindingError(err) };
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: `BigQuery returned a non-JSON response (HTTP ${response.status}).`,
    };
  }

  if (!response.ok) {
    const apiMessage = payload?.error?.message || `BigQuery HTTP ${response.status}`;
    return {
      ok: false,
      status: response.status >= 400 && response.status < 600 ? response.status : 502,
      error: apiMessage,
      code: payload?.error?.errors?.[0]?.reason ?? "bigquery_api_error",
    };
  }

  // Poll up to 3 times if BigQuery didn't finish within timeoutMs.
  let pollAttempt = 0;
  while (payload && payload.jobComplete === false && pollAttempt < MAX_POLL_ATTEMPTS) {
    const jobId = payload?.jobReference?.jobId;
    if (!jobId) {
      break;
    }
    pollAttempt += 1;
    const pollParams = new URLSearchParams({
      timeoutMs: "10000",
      maxResults: String(maxResults),
    });
    const jobLocation = payload?.jobReference?.location || location;
    if (jobLocation) {
      pollParams.set("location", jobLocation);
    }
    try {
      const pollRes = await env.GCP.fetch(
        `${baseUrl}/${encodeURIComponent(jobId)}?${pollParams.toString()}`,
        { method: "GET" },
      );
      payload = await pollRes.json();
      if (!pollRes.ok) {
        return {
          ok: false,
          status: pollRes.status,
          error: payload?.error?.message || `BigQuery poll failed (HTTP ${pollRes.status})`,
        };
      }
    } catch (err) {
      return { ok: false, ...classifyBindingError(err) };
    }
  }

  if (payload?.jobComplete === false) {
    return {
      ok: false,
      status: 504,
      error: "BigQuery query did not complete within the Worker request budget.",
      hint: "Narrow your time range or add a LIMIT clause, then re-run.",
    };
  }

  const elapsedMs = Date.now() - startedAt;
  return {
    ok: true,
    result: normalizeBigQueryResult(payload, elapsedMs, maxResults),
  };
}

export async function getBigQuerySchema(env, params = {}) {
  const starterTemplates = [
    {
      name: "Connection check",
      sql: "SELECT 1 AS ok, CURRENT_TIMESTAMP() AS checked_at",
      parameters: [],
    },
    {
      name: "Table row preview (parameterized)",
      sql: "SELECT *\nFROM `{{ project_placeholder }}`\nLIMIT {{ limit }}".replace(
        "{{ project_placeholder }}",
        `${env?.CFDASH_GCP_PROJECT || "my-gcp-project"}.my_dataset.my_table`,
      ),
      parameters: [{ name: "limit", label: "Limit", type: "number", defaultValue: "25", required: true }],
    },
  ];

  if (!env?.GCP || typeof env.GCP.fetch !== "function") {
    return {
      ok: true,
      enabled: false,
      defaultProject: env?.CFDASH_GCP_PROJECT ?? "",
      datasets: [],
      starterTemplates,
      note: "Configure env.GCP (federated_credentials, provider: gcp) to browse live BigQuery schemas.",
    };
  }

  let projectId;
  try {
    projectId = resolveProjectId(env, params);
  } catch (err) {
    return { ok: false, status: err.status ?? 400, error: err.message };
  }

  const dataset = typeof params.dataset === "string" ? params.dataset.trim() : "";
  const table = typeof params.table === "string" ? params.table.trim() : "";

  try {
    if (dataset && table) {
      if (!RESOURCE_ID_RE.test(dataset) || !RESOURCE_ID_RE.test(table)) {
        return { ok: false, status: 400, error: "Invalid dataset or table identifier." };
      }
      const res = await env.GCP.fetch(
        `https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(projectId)}/datasets/${encodeURIComponent(dataset)}/tables/${encodeURIComponent(table)}`,
      );
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, status: res.status, error: data?.error?.message || `HTTP ${res.status}` };
      }
      return {
        ok: true,
        enabled: true,
        projectId,
        dataset,
        table,
        type: data.type ?? "TABLE",
        columns: (data?.schema?.fields ?? []).map((f) => ({
          name: f.name,
          type: f.type,
          mode: f.mode ?? "NULLABLE",
          description: f.description ?? "",
        })),
      };
    }

    if (dataset) {
      if (!RESOURCE_ID_RE.test(dataset)) {
        return { ok: false, status: 400, error: "Invalid dataset identifier." };
      }
      const res = await env.GCP.fetch(
        `https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(projectId)}/datasets/${encodeURIComponent(dataset)}/tables?maxResults=100`,
      );
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, status: res.status, error: data?.error?.message || `HTTP ${res.status}` };
      }
      return {
        ok: true,
        enabled: true,
        projectId,
        dataset,
        tables: (data?.tables ?? []).map((t) => ({
          id: t.tableReference?.tableId ?? "",
          type: t.type ?? "TABLE",
        })),
      };
    }

    const res = await env.GCP.fetch(
      `https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(projectId)}/datasets?maxResults=50`,
    );
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, status: res.status, error: data?.error?.message || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      enabled: true,
      projectId,
      location: env?.CFDASH_BQ_LOCATION ?? "",
      datasets: (data?.datasets ?? []).map((d) => ({
        id: d.datasetReference?.datasetId ?? "",
        location: d.location ?? "",
      })),
      starterTemplates,
    };
  } catch (err) {
    return { ok: false, ...classifyBindingError(err) };
  }
}
