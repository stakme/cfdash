import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  executeBigQuery,
  executeCloudflareLogExplorer,
  executeCloudflareSql,
  getBigQuerySchema,
  getCloudflareSchema,
} from "../src/node-entry.js";

describe("BigQuery federated_credentials datasource", () => {
  it("submits parameterized query, polls incomplete job, and decodes nested/typed rows", async () => {
    const calls = [];
    const env = {
      CFDASH_GCP_PROJECT: "my-gcp-project",
      CFDASH_BQ_LOCATION: "US",
      CFDASH_BQ_MAX_BYTES_BILLED: "1000000",
      GCP: {
        async fetch(url, init = {}) {
          calls.push({ url, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });
          if (calls.length === 1) {
            return new Response(JSON.stringify({
              jobComplete: false,
              jobReference: { jobId: "job_123", location: "US" },
            }), { status: 200 });
          }
          return new Response(JSON.stringify({
            jobComplete: true,
            jobReference: { jobId: "job_123", location: "US" },
            totalRows: "1",
            totalBytesProcessed: "4096",
            cacheHit: true,
            schema: {
              fields: [
                { name: "ts", type: "TIMESTAMP" },
                { name: "cnt", type: "INT64" },
                { name: "big", type: "INT64" },
                { name: "ok", type: "BOOL" },
                { name: "meta", type: "RECORD", fields: [{ name: "env", type: "STRING" }] },
              ],
            },
            rows: [
              {
                f: [
                  { v: "1735171200.5" },
                  { v: "42" },
                  { v: "9999999999999999999" },
                  { v: "true" },
                  { v: { f: [{ v: "prod" }] } },
                ],
              },
            ],
          }), { status: 200 });
        },
      },
    };

    const res = await executeBigQuery(env, {
      sql: "SELECT ts, cnt, big, ok, meta FROM t WHERE n = {{ n }}",
      parameters: [{ name: "n", type: "number" }],
      parameterValues: { n: "7" },
    });

    assert.equal(res.ok, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body.parameterMode, "NAMED");
    assert.equal(calls[0].body.maximumBytesBilled, "1000000");
    assert.equal(calls[0].body.location, "US");
    assert.ok(calls[1].url.includes("/queries/job_123"));
    assert.equal(res.result.rows[0].ts, "2024-12-26T00:00:00.500Z");
    assert.equal(res.result.rows[0].cnt, 42);
    assert.equal(res.result.rows[0].big, "9999999999999999999");
    assert.equal(res.result.rows[0].ok, true);
    assert.deepEqual(res.result.rows[0].meta, { env: "prod" });
    assert.equal(res.result.meta.cacheHit, true);
  });

  it("classifies federated_credentials binding errors with remediation hints", async () => {
    const env = {
      CFDASH_GCP_PROJECT: "my-gcp-project",
      GCP: {
        async fetch() {
          throw new Error("gcp_exchange_denied: invalid_grant");
        },
      },
    };
    const res = await executeBigQuery(env, { sql: "SELECT 1" });
    assert.equal(res.ok, false);
    assert.equal(res.status, 502);
    assert.equal(res.code, "gcp_exchange_denied");
    assert.ok(res.hint.includes("/federated"));
  });

  it("browses datasets and tables via BigQuery REST", async () => {
    const env = {
      CFDASH_GCP_PROJECT: "my-gcp-project",
      GCP: {
        async fetch(url) {
          if (url.includes("/datasets/analytics/tables")) {
            return new Response(JSON.stringify({ tables: [{ tableReference: { tableId: "events" }, type: "TABLE" }] }), { status: 200 });
          }
          return new Response(JSON.stringify({ datasets: [{ datasetReference: { datasetId: "analytics" }, location: "US" }] }), { status: 200 });
        },
      },
    };
    const ds = await getBigQuerySchema(env);
    assert.equal(ds.ok, true);
    assert.equal(ds.datasets[0].id, "analytics");
    const tbl = await getBigQuerySchema(env, { dataset: "analytics" });
    assert.equal(tbl.ok, true);
    assert.equal(tbl.tables[0].id, "events");
  });
});

describe("Cloudflare SQL and Log Explorer datasources", () => {
  it("runs ANALYTICS_SQL query with retry on retryable errors", async () => {
    let attempts = 0;
    const env = {
      ANALYTICS_SQL: {
        async query(args) {
          attempts += 1;
          assert.equal(args.params.limit, 5);
          if (attempts === 1) {
            const err = new Error("Transient backend error");
            err.retryable = true;
            throw err;
          }
          return {
            data: [{ status: 200, requests: 120 }],
            rows: 1,
            statistics: { elapsed_ms: 15, rows_read: 500, bytes_read: 12000 },
          };
        },
      },
    };

    const res = await executeCloudflareSql(env, {
      sql: "SELECT status, COUNT(*) AS requests FROM events.httpRequests GROUP BY status LIMIT {{ limit }}",
      parameters: [{ name: "limit", type: "number" }],
      parameterValues: { limit: "5" },
    });
    assert.equal(res.ok, true);
    assert.equal(attempts, 2);
    assert.equal(res.result.meta.elapsedMs, 15);
    assert.equal(res.result.meta.bytesRead, 12000);
    assert.deepEqual(res.result.rows, [{ status: 200, requests: 120 }]);
  });

  it("rejects accountTag, zoneTag, and trailing FORMAT on native ANALYTICS_SQL binding", async () => {
    const env = { ANALYTICS_SQL: { async query() { throw new Error("should not run"); } } };
    const r1 = await executeCloudflareSql(env, {
      sql: "SELECT * FROM events.httpRequests WHERE accountTag = 'abc'",
    });
    assert.equal(r1.ok, false);
    assert.equal(r1.status, 400);

    const r2 = await executeCloudflareSql(env, {
      sql: "SELECT * FROM events.httpRequests LIMIT 5 FORMAT JSON",
    });
    assert.equal(r2.ok, false);
    assert.equal(r2.status, 400);

    // Commented or quoted mentions should not trigger false positives.
    const envOk = { ANALYTICS_SQL: { async query() { return { data: [], rows: 0, statistics: {} }; } } };
    const r3 = await executeCloudflareSql(envOk, {
      sql: "-- note: no accountTag\nSELECT 'FORMAT JSON' AS label FROM events.httpRequests LIMIT 1",
    });
    assert.equal(r3.ok, true);
  });

  it("returns built-in schema catalog when no API token is set and supports optional Log Explorer REST", async () => {
    const builtin = await getCloudflareSchema({});
    assert.equal(builtin.ok, true);
    assert.equal(builtin.introspectionEnabled, false);
    assert.ok(builtin.datasets.length >= 3);

    const accountId = "00000000000000000000000000000000";
    const mockFetch = async (url, init) => {
      assert.equal(init.headers.Authorization, "Bearer dummy-token");
      assert.ok(url.includes(`/accounts/${accountId}/logs/explorer/query/sql`));
      return new Response(JSON.stringify({ success: true, result: [{ action: "login", count: 3 }], errors: [] }), { status: 200 });
    };
    const logRes = await executeCloudflareLogExplorer(
      { CFDASH_CF_API_TOKEN: "dummy-token", CFDASH_CF_ACCOUNT_ID: accountId },
      { sql: "SELECT Action AS action, COUNT(*) AS count FROM access_requests WHERE Date >= {{ d }}", parameters: [{ name: "d", type: "date" }], parameterValues: { d: "2026-12-01" } },
      mockFetch,
    );
    assert.equal(logRes.ok, true);
    assert.deepEqual(logRes.result.rows, [{ action: "login", count: 3 }]);
  });
});
