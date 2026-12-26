import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  CfdashStore,
  createCfdashWorker,
  createNodeDurableObjectNamespace,
} from "../src/node-entry.js";

describe("Durable Object SQLite store and REST API", () => {
  let storeNs;

  afterEach(() => {
    storeNs?.closeAll();
  });

  function makeEnv() {
    storeNs = createNodeDurableObjectNamespace(CfdashStore, ":memory:");
    return {
      CFDASH_STORE: storeNs,
      CFDASH_DEV_BYPASS_ACCESS: "true",
      CFDASH_DEV_EMAIL: "tester@example.com",
      ANALYTICS_SQL: {
        async query({ params }) {
          return {
            data: [{ status: "200", requests: Number(params?.limit || 10) * 10 }],
            rows: 1,
            statistics: { elapsed_ms: 9, rows_read: 100, bytes_read: 2048 },
          };
        },
      },
    };
  }

  async function apiCall(worker, env, method, path, body, extraHeaders = {}) {
    const req = new Request(`http://127.0.0.1:8787${path}`, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...extraHeaders,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await worker.fetch(req, env);
    return { status: res.status, json: await res.json(), headers: res.headers };
  }

  it("supports query CRUD, execution with snapshot persistence, dashboard widgets, and export/import", async () => {
    const worker = createCfdashWorker();
    const env = makeEnv();

    // Serve SPA HTML and static assets with security headers.
    const htmlRes = await worker.fetch(new Request("http://127.0.0.1:8787/"), env);
    assert.equal(htmlRes.status, 200);
    assert.ok(htmlRes.headers.get("content-security-policy").includes("default-src 'self'"));

    // Create query.
    const createdQ = await apiCall(worker, env, "POST", "/api/queries", {
      name: "Edge 200s",
      datasource: "cloudflare_sql",
      sql: "SELECT status, requests FROM events.httpRequests LIMIT {{ limit }}",
      parameters: [{ name: "limit", label: "Limit", type: "number", defaultValue: "5" }],
      visualizations: [
        { id: "viz_tbl", name: "Table", type: "table", options: {} },
        { id: "viz_kpi", name: "200 Count", type: "counter", options: { valueColumn: "requests" } },
      ],
    });
    assert.equal(createdQ.status, 201);
    const qId = createdQ.json.query.id;

    // Execute and persist result.
    const exec = await apiCall(worker, env, "POST", "/api/query/execute", {
      datasource: "cloudflare_sql",
      sql: createdQ.json.query.sql,
      parameters: createdQ.json.query.parameters,
      parameterValues: { limit: "5" },
      queryId: qId,
      persistResult: true,
    });
    assert.equal(exec.status, 200);
    assert.equal(exec.json.result.rows[0].requests, 50);

    // Create dashboard & add widgets.
    const createdD = await apiCall(worker, env, "POST", "/api/dashboards", {
      name: "Main Overview",
      tags: ["ops"],
    });
    assert.equal(createdD.status, 201);
    const dId = createdD.json.dashboard.id;

    const w1 = await apiCall(worker, env, "POST", `/api/dashboards/${dId}/widgets`, {
      widgetType: "visualization",
      queryId: qId,
      visualizationId: "viz_kpi",
      layout: { colSpan: 4, height: "compact", order: 0 },
    });
    assert.equal(w1.status, 201);

    const w2 = await apiCall(worker, env, "POST", `/api/dashboards/${dId}/widgets`, {
      widgetType: "text",
      textMarkdown: "# Hello",
      layout: { colSpan: 8, height: "compact", order: 1 },
    });
    assert.equal(w2.status, 201);

    // Read full dashboard with joined query snapshots.
    const fullD = await apiCall(worker, env, "GET", `/api/dashboards/${dId}`);
    assert.equal(fullD.status, 200);
    assert.equal(fullD.json.dashboard.widgets.length, 2);
    assert.equal(fullD.json.dashboard.queriesById[qId].lastResult.rows[0].requests, 50);

    // Export and re-import into a fresh store.
    const exported = await apiCall(worker, env, "GET", "/api/export");
    assert.equal(exported.status, 200);
    assert.equal(exported.json.queries.length, 1);
    assert.equal(exported.json.dashboards.length, 1);

    const freshNs = createNodeDurableObjectNamespace(CfdashStore, ":memory:");
    const freshEnv = { ...env, CFDASH_STORE: freshNs };
    try {
      const imp = await apiCall(worker, freshEnv, "POST", "/api/import", exported.json);
      assert.equal(imp.status, 200);
      assert.equal(imp.json.importedQueries, 1);
      assert.equal(imp.json.importedDashboards, 1);
      assert.equal(imp.json.importedWidgets, 2);
    } finally {
      freshNs.closeAll();
    }
  });

  it("rejects cross-origin and non-JSON mutations", async () => {
    const worker = createCfdashWorker();
    const env = makeEnv();

    const crossOrigin = await apiCall(
      worker,
      env,
      "POST",
      "/api/dashboards",
      { name: "Evil" },
      { Origin: "https://attacker.example.com" },
    );
    assert.equal(crossOrigin.status, 403);

    const wrongCt = await worker.fetch(
      new Request("http://127.0.0.1:8787/api/dashboards", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: '{"name":"x"}',
      }),
      env,
    );
    assert.equal(wrongCt.status, 415);
  });
});
