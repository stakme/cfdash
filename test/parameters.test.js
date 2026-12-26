import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compileForBigQuery,
  compileForCloudflareSql,
  compileForLogExplorerSql,
  extractParameterNames,
} from "../src/node-entry.js";

describe("SQL parameter parsing and compilation", () => {
  it("extracts unique parameter names outside comments", () => {
    const sql = `
      -- ignored {{ commented_param }}
      /* also ignored {{ block_comment }} */
      SELECT *
      FROM events
      WHERE dt >= {{ start_date }}
        AND dt <= '{{ end_date }}'
        AND env = {{ env }}
        AND env != {{ env }}
      LIMIT {{ limit }}
    `;
    assert.deepEqual(extractParameterNames(sql), ["start_date", "end_date", "env", "limit"]);
  });

  it("compiles typed BigQuery named parameters", () => {
    const compiled = compileForBigQuery(
      "SELECT * FROM t WHERE dt >= {{ start_date }} AND ts >= {{ since }} AND n >= {{ min_count }} AND ratio > {{ ratio }} AND env = '{{ env }}' LIMIT 10",
      [
        { name: "start_date", type: "date" },
        { name: "since", type: "datetime" },
        { name: "min_count", type: "number" },
        { name: "ratio", type: "number" },
        { name: "env", type: "enum", options: ["prod", "staging"] },
      ],
      {
        start_date: "2026-12-01",
        since: "2026-12-01T12:30:00Z",
        min_count: "42",
        ratio: "0.75",
        env: "prod",
      },
    );

    assert.equal(compiled.parameterMode, "NAMED");
    assert.ok(!compiled.query.includes("{{"));
    assert.ok(compiled.query.includes("env = @env"));
    assert.deepEqual(compiled.queryParameters, [
      { name: "start_date", parameterType: { type: "DATE" }, parameterValue: { value: "2026-12-01" } },
      { name: "since", parameterType: { type: "TIMESTAMP" }, parameterValue: { value: "2026-12-01T12:30:00.000Z" } },
      { name: "min_count", parameterType: { type: "INT64" }, parameterValue: { value: "42" } },
      { name: "ratio", parameterType: { type: "FLOAT64" }, parameterValue: { value: "0.75" } },
      { name: "env", parameterType: { type: "STRING" }, parameterValue: { value: "prod" } },
    ]);
  });

  it("compiles Cloudflare ANALYTICS_SQL bound parameters", () => {
    const compiled = compileForCloudflareSql(
      "SELECT COUNT(*) FROM events.httpRequests WHERE timestamp >= {{ since }} LIMIT {{ limit }}",
      [
        { name: "since", type: "datetime" },
        { name: "limit", type: "number" },
      ],
      { since: "2026-12-20T00:00:00Z", limit: "25" },
    );
    assert.equal(
      compiled.query,
      "SELECT COUNT(*) FROM events.httpRequests WHERE timestamp >= $since LIMIT $limit",
    );
    assert.deepEqual(compiled.params, { since: "2026-12-20T00:00:00.000Z", limit: 25 });
  });

  it("strictly validates enum, number, date, and escapes Log Explorer text literals", () => {
    assert.throws(() =>
      compileForBigQuery("SELECT * FROM t WHERE env = {{ env }}", [{ name: "env", type: "enum", options: ["prod"] }], {
        env: "prod' OR '1'='1",
      }),
    );
    assert.throws(() =>
      compileForBigQuery("SELECT * FROM t LIMIT {{ n }}", [{ name: "n", type: "number" }], {
        n: "10; DROP TABLE t",
      }),
    );
    assert.throws(() =>
      compileForBigQuery("SELECT * FROM t WHERE d = {{ d }}", [{ name: "d", type: "date" }], {
        d: "2026-02-30",
      }),
    );
    assert.throws(() =>
      compileForBigQuery("SELECT * FROM t WHERE p = 'prefix_{{ x }}'", [{ name: "x", type: "text" }], {
        x: "foo",
      }),
    );

    const logCompiled = compileForLogExplorerSql(
      "SELECT * FROM access_requests WHERE Email = {{ email }} AND Date >= {{ dt }} LIMIT {{ n }}",
      [
        { name: "email", type: "text" },
        { name: "dt", type: "date" },
        { name: "n", type: "number" },
      ],
      { email: "o'brien@example.com", dt: "2026-12-01", n: "50" },
    );
    assert.equal(
      logCompiled.query,
      "SELECT * FROM access_requests WHERE Email = 'o''brien@example.com' AND Date >= '2026-12-01' LIMIT 50",
    );
  });
});
