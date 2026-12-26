import {
  applySecurityHeaders,
  authenticateRequest,
  validateSameOriginAndJson,
} from "./auth/access.js";
import { executeBigQuery, getBigQuerySchema } from "./datasources/bigquery.js";
import {
  executeCloudflareLogExplorer,
  executeCloudflareSql,
  getCloudflareSchema,
} from "./datasources/cloudflare-sql.js";
import { extractParameterNames } from "./sql/parameters.js";
import { APP_JS } from "./ui/app-js.js";
import { CHARTS_JS } from "./ui/charts-js.js";
import { INDEX_HTML } from "./ui/index-html.js";
import { STYLES_CSS } from "./ui/styles-css.js";
import { CFDASH_SERVICE, CFDASH_VERSION } from "./version.js";

function jsonResponse(body, status = 200, options = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
  });
  applySecurityHeaders(headers, { noStore: options.noStore ?? true });
  return new Response(JSON.stringify(body), { status, headers });
}

function assetResponse(content, contentType) {
  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "no-cache",
  });
  applySecurityHeaders(headers);
  return new Response(content, { status: 200, headers });
}

function getStoreStub(env) {
  if (!env?.CFDASH_STORE) {
    throw new Error("Missing Durable Object binding env.CFDASH_STORE.");
  }
  const id = env.CFDASH_STORE.idFromName("default");
  return env.CFDASH_STORE.get(id);
}

async function storeFetch(env, path, init = {}) {
  const stub = getStoreStub(env);
  const req = new Request(`https://cfdash.internal${path}`, init);
  return stub.fetch(req);
}

async function readJsonBody(request) {
  try {
    return { ok: true, data: await request.json() };
  } catch {
    return { ok: false, error: "Request body must be valid JSON." };
  }
}

function datasourceCapabilities(env) {
  const hasCfToken = Boolean((env?.CFDASH_CF_API_TOKEN || "").trim() && /^[a-f0-9]{32}$/i.test((env?.CFDASH_CF_ACCOUNT_ID || "").trim()));
  return {
    bigquery: {
      enabled: Boolean(env?.GCP && typeof env.GCP.fetch === "function"),
      defaultProject: env?.CFDASH_GCP_PROJECT ?? "",
      location: env?.CFDASH_BQ_LOCATION ?? "",
    },
    cloudflare_sql: {
      enabled: Boolean(env?.ANALYTICS_SQL && typeof env.ANALYTICS_SQL.query === "function"),
    },
    cloudflare_log_explorer: {
      enabled: hasCfToken,
      introspectionEnabled: hasCfToken,
    },
  };
}

export function createCfdashWorker(workerOptions = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method.toUpperCase();

      // Unauthenticated health probe for deployment smoke checks.
      if (path === "/health" && (method === "GET" || method === "HEAD")) {
        return jsonResponse(
          { ok: true, service: CFDASH_SERVICE, version: CFDASH_VERSION },
          200,
          { noStore: true },
        );
      }

      // Every other route requires Cloudflare Access authentication.
      const auth = await authenticateRequest(request, env, {
        fetchImpl: workerOptions.fetchImpl ?? fetch,
        nowMs: workerOptions.nowMs ? workerOptions.nowMs() : Date.now(),
      });
      if (!auth.ok) {
        return jsonResponse({ error: auth.error }, auth.status ?? 403);
      }

      const csrf = validateSameOriginAndJson(request);
      if (!csrf.ok) {
        return jsonResponse({ error: csrf.error }, csrf.status ?? 403);
      }

      // Static UI routes
      if (method === "GET") {
        if (path === "/" || path === "/dashboards" || path.startsWith("/dashboards/") || path === "/queries" || path.startsWith("/queries/")) {
          return assetResponse(INDEX_HTML, "text/html; charset=utf-8");
        }
        if (path === "/assets/styles.css") {
          return assetResponse(STYLES_CSS, "text/css; charset=utf-8");
        }
        if (path === "/assets/charts.js") {
          return assetResponse(CHARTS_JS, "text/javascript; charset=utf-8");
        }
        if (path === "/assets/app.js") {
          return assetResponse(APP_JS, "text/javascript; charset=utf-8");
        }
      }

      // REST API routes
      if (!path.startsWith("/api/")) {
        return jsonResponse({ error: "Not found" }, 404);
      }

      try {
        if (path === "/api/me" && method === "GET") {
          return jsonResponse({
            email: auth.user.email,
            bypass: auth.user.bypass,
            version: CFDASH_VERSION,
            datasources: datasourceCapabilities(env),
          });
        }

        if (path === "/api/parameters/parse" && method === "POST") {
          const parsed = await readJsonBody(request);
          if (!parsed.ok) {
            return jsonResponse({ error: parsed.error }, 400);
          }
          try {
            return jsonResponse({ parameters: extractParameterNames(parsed.data?.sql ?? "") });
          } catch (err) {
            return jsonResponse({ error: err instanceof Error ? err.message : String(err) }, 400);
          }
        }

        if (path === "/api/datasources/bigquery/schema" && method === "GET") {
          const result = await getBigQuerySchema(env, {
            projectId: url.searchParams.get("projectId") ?? undefined,
            dataset: url.searchParams.get("dataset") ?? undefined,
            table: url.searchParams.get("table") ?? undefined,
          });
          return jsonResponse(result, result.ok ? 200 : result.status ?? 502);
        }

        if ((path === "/api/datasources/cloudflare/schema" || path === "/api/datasources/cloudflare_sql/schema" || path === "/api/datasources/cloudflare_log_explorer/schema") && method === "GET") {
          const result = await getCloudflareSchema(
            env,
            { dataset: url.searchParams.get("dataset") ?? undefined },
            workerOptions.fetchImpl ?? fetch,
          );
          return jsonResponse(result, result.ok ? 200 : result.status ?? 502);
        }

        if (path === "/api/query/execute" && method === "POST") {
          const parsed = await readJsonBody(request);
          if (!parsed.ok) {
            return jsonResponse({ error: parsed.error }, 400);
          }
          const body = parsed.data ?? {};
          const sql = typeof body.sql === "string" ? body.sql.trim() : "";
          if (!sql) {
            return jsonResponse({ error: "SQL query is required." }, 400);
          }
          const datasource = typeof body.datasource === "string" ? body.datasource : "bigquery";

          let execResult;
          if (datasource === "bigquery") {
            execResult = await executeBigQuery(env, {
              sql,
              datasourceOptions: body.datasourceOptions ?? {},
              parameters: body.parameters ?? [],
              parameterValues: body.parameterValues ?? {},
              maxResults: body.maxResults,
            });
          } else if (datasource === "cloudflare_sql") {
            execResult = await executeCloudflareSql(env, {
              sql,
              parameters: body.parameters ?? [],
              parameterValues: body.parameterValues ?? {},
            });
          } else if (datasource === "cloudflare_log_explorer") {
            execResult = await executeCloudflareLogExplorer(
              env,
              {
                sql,
                datasourceOptions: body.datasourceOptions ?? {},
                parameters: body.parameters ?? [],
                parameterValues: body.parameterValues ?? {},
              },
              workerOptions.fetchImpl ?? fetch,
            );
          } else {
            return jsonResponse({ error: `Unsupported datasource: ${datasource}` }, 400);
          }

          if (!execResult.ok) {
            return jsonResponse(
              {
                error: execResult.error,
                code: execResult.code,
                hint: execResult.hint,
              },
              execResult.status ?? 502,
            );
          }

          if (body.persistResult && typeof body.queryId === "string" && body.queryId.trim()) {
            await storeFetch(env, `/queries/${encodeURIComponent(body.queryId.trim())}/result`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ result: execResult.result, actor: auth.user.email }),
            });
          }

          return jsonResponse({ ok: true, result: execResult.result });
        }

        // Proxy CRUD & Import/Export endpoints to SQLite Durable Object.
        if (path === "/api/queries" || path.startsWith("/api/queries/")) {
          const storePath = path.slice("/api".length) + url.search;
          const init = { method, headers: new Headers() };
          if (method === "POST" || method === "PUT") {
            const parsed = await readJsonBody(request);
            if (!parsed.ok) {
              return jsonResponse({ error: parsed.error }, 400);
            }
            init.headers.set("Content-Type", "application/json");
            init.body = JSON.stringify({ ...(parsed.data ?? {}), actor: auth.user.email });
          }
          const res = await storeFetch(env, storePath, init);
          return jsonResponse(await res.json(), res.status);
        }

        if (path === "/api/dashboards" || path.startsWith("/api/dashboards/")) {
          const storePath = path.slice("/api".length) + url.search;
          const init = { method, headers: new Headers() };
          if (method === "POST" || method === "PUT") {
            const parsed = await readJsonBody(request);
            if (!parsed.ok) {
              return jsonResponse({ error: parsed.error }, 400);
            }
            init.headers.set("Content-Type", "application/json");
            init.body = JSON.stringify({ ...(parsed.data ?? {}), actor: auth.user.email });
          }
          const res = await storeFetch(env, storePath, init);
          return jsonResponse(await res.json(), res.status);
        }

        if (path === "/api/export" && method === "GET") {
          const res = await storeFetch(env, "/export", { method: "GET" });
          const data = await res.json();
          const headers = new Headers({
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": 'attachment; filename="cfdash-export.json"',
          });
          applySecurityHeaders(headers, { noStore: true });
          return new Response(JSON.stringify(data, null, 2), { status: res.status, headers });
        }

        if (path === "/api/import" && method === "POST") {
          const parsed = await readJsonBody(request);
          if (!parsed.ok) {
            return jsonResponse({ error: parsed.error }, 400);
          }
          const res = await storeFetch(env, "/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...(parsed.data ?? {}), actor: auth.user.email }),
          });
          return jsonResponse(await res.json(), res.status);
        }

        return jsonResponse({ error: `API endpoint not found: ${method} ${path}` }, 404);
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : String(err) }, 500);
      }
    },
  };
}
