import { normalizeParameterDefinitions } from "../sql/parameters.js";

const MAX_CACHED_ROWS = 500;
const MAX_CACHED_BYTES = 512 * 1024;
const VALID_DATASOURCES = new Set(["bigquery", "cloudflare_sql", "cloudflare_log_explorer"]);
const VALID_VIZ_TYPES = new Set(["table", "counter", "bar", "line", "area", "pie"]);

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== "string") {
    return fallback;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function slugify(name) {
  const base = String(name || "dashboard")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return base || "dashboard";
}

function defaultTableVisualization(id = "viz_table_default") {
  return {
    id,
    name: "Table",
    type: "table",
    options: {},
  };
}

function normalizeVisualizations(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const type = VALID_VIZ_TYPES.has(item?.type) ? item.type : "table";
    const id = typeof item?.id === "string" && item.id.trim() ? item.id.trim() : makeId("viz");
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push({
      id,
      name: typeof item?.name === "string" && item.name.trim() ? item.name.trim().slice(0, 80) : type.toUpperCase(),
      type,
      options: item?.options && typeof item.options === "object" && !Array.isArray(item.options) ? item.options : {},
    });
  }
  if (out.length === 0) {
    out.push(defaultTableVisualization());
  }
  return out;
}

function capResultSnapshot(result) {
  if (!result || typeof result !== "object") {
    return null;
  }
  const columns = Array.isArray(result.columns) ? result.columns : [];
  const allRows = Array.isArray(result.rows) ? result.rows : [];
  let rows = allRows.slice(0, MAX_CACHED_ROWS);
  const meta = {
    ...(result.meta && typeof result.meta === "object" ? result.meta : {}),
    snapshotTruncated: allRows.length > MAX_CACHED_ROWS,
  };

  let serialized = JSON.stringify({ columns, rows, meta });
  while (serialized.length > MAX_CACHED_BYTES && rows.length > 0) {
    rows = rows.slice(0, Math.floor(rows.length / 2));
    meta.snapshotTruncated = true;
    serialized = JSON.stringify({ columns, rows, meta });
  }
  return serialized.length <= MAX_CACHED_BYTES ? serialized : null;
}

function serializeQueryRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    datasource: row.datasource,
    datasourceOptions: safeJsonParse(row.datasource_options_json, {}),
    sql: row.sql_text,
    parameters: normalizeParameterDefinitions(safeJsonParse(row.parameters_json, [])),
    visualizations: normalizeVisualizations(safeJsonParse(row.visualizations_json, [])),
    lastResult: safeJsonParse(row.last_result_json, null),
    lastRunAt: row.last_run_at ?? null,
    lastRunBy: row.last_run_by ?? null,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archived: Boolean(row.archived),
  };
}

function serializeDashboardRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    tags: safeJsonParse(row.tags_json, []),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archived: Boolean(row.archived),
  };
}

function serializeWidgetRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    dashboardId: row.dashboard_id,
    widgetType: row.widget_type,
    queryId: row.query_id ?? null,
    visualizationId: row.visualization_id ?? null,
    titleOverride: row.title_override ?? null,
    textMarkdown: row.text_markdown ?? "",
    layout: safeJsonParse(row.layout_json, { colSpan: 6, height: "normal", order: 0 }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeLayout(layout, fallbackOrder = 0) {
  const allowedCols = new Set([4, 6, 8, 12]);
  const allowedHeights = new Set(["compact", "normal", "tall"]);
  const colSpan = allowedCols.has(Number(layout?.colSpan)) ? Number(layout.colSpan) : 6;
  const height = allowedHeights.has(layout?.height) ? layout.height : "normal";
  const order = Number.isFinite(Number(layout?.order)) ? Number(layout.order) : fallbackOrder;
  return { colSpan, height, order };
}

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

const MIGRATIONS = [
  {
    id: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS queries (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        datasource TEXT NOT NULL,
        datasource_options_json TEXT NOT NULL DEFAULT '{}',
        sql_text TEXT NOT NULL,
        parameters_json TEXT NOT NULL DEFAULT '[]',
        visualizations_json TEXT NOT NULL DEFAULT '[]',
        last_result_json TEXT,
        last_run_at TEXT,
        last_run_by TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS dashboards (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS dashboard_widgets (
        id TEXT PRIMARY KEY,
        dashboard_id TEXT NOT NULL,
        widget_type TEXT NOT NULL,
        query_id TEXT,
        visualization_id TEXT,
        title_override TEXT,
        text_markdown TEXT NOT NULL DEFAULT '',
        layout_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_widgets_dashboard ON dashboard_widgets (dashboard_id)`,
    ],
  },
];

export function createCfdashStoreClass(BaseDurableObject) {
  return class CfdashStore extends BaseDurableObject {
    constructor(ctx, env) {
      super(ctx, env);
      this.sql = ctx.storage.sql;
      ctx.blockConcurrencyWhile(async () => {
        this.migrate();
      });
    }

    migrate() {
      this.sql.exec(
        `CREATE TABLE IF NOT EXISTS _cfdash_migrations (
          id INTEGER PRIMARY KEY,
          applied_at TEXT NOT NULL
        )`,
      );
      const appliedRows = this.sql.exec(`SELECT id FROM _cfdash_migrations`).toArray();
      const applied = new Set(appliedRows.map((row) => Number(row.id)));

      for (const migration of MIGRATIONS) {
        if (applied.has(migration.id)) {
          continue;
        }
        for (const stmt of migration.statements) {
          this.sql.exec(stmt);
        }
        this.sql.exec(
          `INSERT INTO _cfdash_migrations (id, applied_at) VALUES (?, ?)`,
          migration.id,
          nowIso(),
        );
      }
    }

    ensureUniqueSlug(desiredSlug, excludeId = null) {
      let slug = desiredSlug;
      let suffix = 2;
      while (true) {
        const existing = excludeId
          ? this.sql.exec(`SELECT id FROM dashboards WHERE slug = ? AND id != ?`, slug, excludeId).toArray()
          : this.sql.exec(`SELECT id FROM dashboards WHERE slug = ?`, slug).toArray();
        if (existing.length === 0) {
          return slug;
        }
        slug = `${desiredSlug}-${suffix}`;
        suffix += 1;
      }
    }

    async fetch(request) {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method.toUpperCase();

      try {
        // Queries
        if (path === "/queries" && method === "GET") {
          const includeArchived = url.searchParams.get("includeArchived") === "true";
          const rows = includeArchived
            ? this.sql.exec(`SELECT * FROM queries ORDER BY updated_at DESC`).toArray()
            : this.sql.exec(`SELECT * FROM queries WHERE archived = 0 ORDER BY updated_at DESC`).toArray();
          const queries = rows.map((row) => {
            const q = serializeQueryRow(row);
            // Omit full cached row arrays on list endpoint for speed.
            return {
              ...q,
              lastResult: q.lastResult
                ? {
                    meta: q.lastResult.meta ?? null,
                    columns: q.lastResult.columns ?? [],
                  }
                : null,
            };
          });
          return jsonRes({ queries });
        }

        if (path === "/queries" && method === "POST") {
          const body = await request.json();
          const name = typeof body?.name === "string" ? body.name.trim() : "";
          const datasource = VALID_DATASOURCES.has(body?.datasource) ? body.datasource : "bigquery";
          const sqlText = typeof body?.sql === "string" ? body.sql : "";
          if (!name) {
            return jsonRes({ error: "Query name is required." }, 400);
          }
          const id = typeof body?.id === "string" && /^q_[a-zA-Z0-9_-]+$/.test(body.id) ? body.id : makeId("q");
          const createdBy = typeof body?.actor === "string" ? body.actor : "unknown";
          const ts = nowIso();
          const datasourceOptions =
            body?.datasourceOptions && typeof body.datasourceOptions === "object" ? body.datasourceOptions : {};
          const parameters = normalizeParameterDefinitions(body?.parameters ?? []);
          const visualizations = normalizeVisualizations(body?.visualizations ?? []);
          const snapshot = body?.lastResult ? capResultSnapshot(body.lastResult) : null;

          this.sql.exec(
            `INSERT INTO queries (
              id, name, description, datasource, datasource_options_json, sql_text,
              parameters_json, visualizations_json, last_result_json, last_run_at, last_run_by,
              created_by, created_at, updated_at, archived
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            id,
            name.slice(0, 140),
            typeof body?.description === "string" ? body.description.slice(0, 2000) : "",
            datasource,
            JSON.stringify(datasourceOptions),
            sqlText,
            JSON.stringify(parameters),
            JSON.stringify(visualizations),
            snapshot,
            snapshot ? ts : null,
            snapshot ? createdBy : null,
            createdBy,
            ts,
            ts,
          );
          const created = this.sql.exec(`SELECT * FROM queries WHERE id = ?`, id).toArray()[0];
          return jsonRes({ query: serializeQueryRow(created) }, 201);
        }

        const queryResultMatch = /^\/queries\/([^/]+)\/result$/.exec(path);
        if (queryResultMatch && method === "PUT") {
          const id = decodeURIComponent(queryResultMatch[1]);
          const existing = this.sql.exec(`SELECT id FROM queries WHERE id = ?`, id).toArray()[0];
          if (!existing) {
            return jsonRes({ error: "Query not found." }, 404);
          }
          const body = await request.json();
          const snapshot = capResultSnapshot(body?.result);
          const ts = nowIso();
          const actor = typeof body?.actor === "string" ? body.actor : "unknown";
          this.sql.exec(
            `UPDATE queries SET last_result_json = ?, last_run_at = ?, last_run_by = ? WHERE id = ?`,
            snapshot,
            ts,
            actor,
            id,
          );
          return jsonRes({ ok: true, lastRunAt: ts });
        }

        const queryMatch = /^\/queries\/([^/]+)$/.exec(path);
        if (queryMatch) {
          const id = decodeURIComponent(queryMatch[1]);
          if (method === "GET") {
            const row = this.sql.exec(`SELECT * FROM queries WHERE id = ?`, id).toArray()[0];
            if (!row) {
              return jsonRes({ error: "Query not found." }, 404);
            }
            return jsonRes({ query: serializeQueryRow(row) });
          }

          if (method === "PUT") {
            const existing = this.sql.exec(`SELECT * FROM queries WHERE id = ?`, id).toArray()[0];
            if (!existing) {
              return jsonRes({ error: "Query not found." }, 404);
            }
            const body = await request.json();
            const current = serializeQueryRow(existing);
            const name = typeof body?.name === "string" ? body.name.trim() : current.name;
            if (!name) {
              return jsonRes({ error: "Query name is required." }, 400);
            }
            const datasource = VALID_DATASOURCES.has(body?.datasource) ? body.datasource : current.datasource;
            const datasourceOptions =
              body?.datasourceOptions && typeof body.datasourceOptions === "object"
                ? body.datasourceOptions
                : current.datasourceOptions;
            const sqlText = typeof body?.sql === "string" ? body.sql : current.sql;
            const parameters = Array.isArray(body?.parameters)
              ? normalizeParameterDefinitions(body.parameters)
              : current.parameters;
            const visualizations = Array.isArray(body?.visualizations)
              ? normalizeVisualizations(body.visualizations)
              : current.visualizations;
            const description =
              typeof body?.description === "string" ? body.description.slice(0, 2000) : current.description;
            const archived = typeof body?.archived === "boolean" ? (body.archived ? 1 : 0) : existing.archived;
            const ts = nowIso();

            this.sql.exec(
              `UPDATE queries SET
                name = ?, description = ?, datasource = ?, datasource_options_json = ?,
                sql_text = ?, parameters_json = ?, visualizations_json = ?,
                archived = ?, updated_at = ?
              WHERE id = ?`,
              name.slice(0, 140),
              description,
              datasource,
              JSON.stringify(datasourceOptions),
              sqlText,
              JSON.stringify(parameters),
              JSON.stringify(visualizations),
              archived,
              ts,
              id,
            );
            const updated = this.sql.exec(`SELECT * FROM queries WHERE id = ?`, id).toArray()[0];
            return jsonRes({ query: serializeQueryRow(updated) });
          }

          if (method === "DELETE") {
            const existing = this.sql.exec(`SELECT id FROM queries WHERE id = ?`, id).toArray()[0];
            if (!existing) {
              return jsonRes({ error: "Query not found." }, 404);
            }
            const hard = url.searchParams.get("hard") === "true";
            if (hard) {
              this.sql.exec(`DELETE FROM dashboard_widgets WHERE query_id = ?`, id);
              this.sql.exec(`DELETE FROM queries WHERE id = ?`, id);
            } else {
              this.sql.exec(`UPDATE queries SET archived = 1, updated_at = ? WHERE id = ?`, nowIso(), id);
            }
            return jsonRes({ ok: true, id, deleted: hard });
          }
        }

        // Dashboards
        if (path === "/dashboards" && method === "GET") {
          const rows = this.sql
            .exec(`SELECT * FROM dashboards WHERE archived = 0 ORDER BY updated_at DESC`)
            .toArray();
          const widgetCounts = new Map();
          for (const r of this.sql
            .exec(`SELECT dashboard_id, COUNT(*) AS cnt FROM dashboard_widgets GROUP BY dashboard_id`)
            .toArray()) {
            widgetCounts.set(r.dashboard_id, Number(r.cnt));
          }
          return jsonRes({
            dashboards: rows.map((row) => ({
              ...serializeDashboardRow(row),
              widgetCount: widgetCounts.get(row.id) ?? 0,
            })),
          });
        }

        if (path === "/dashboards" && method === "POST") {
          const body = await request.json();
          const name = typeof body?.name === "string" ? body.name.trim() : "";
          if (!name) {
            return jsonRes({ error: "Dashboard name is required." }, 400);
          }
          const id = makeId("dash");
          const slug = this.ensureUniqueSlug(slugify(body?.slug || name));
          const tags = Array.isArray(body?.tags)
            ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)
            : [];
          const actor = typeof body?.actor === "string" ? body.actor : "unknown";
          const ts = nowIso();
          this.sql.exec(
            `INSERT INTO dashboards (
              id, name, slug, description, tags_json, created_by, created_at, updated_at, archived
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            id,
            name.slice(0, 140),
            slug,
            typeof body?.description === "string" ? body.description.slice(0, 2000) : "",
            JSON.stringify(tags),
            actor,
            ts,
            ts,
          );
          const created = this.sql.exec(`SELECT * FROM dashboards WHERE id = ?`, id).toArray()[0];
          return jsonRes({ dashboard: { ...serializeDashboardRow(created), widgets: [] } }, 201);
        }

        const widgetMatch = /^\/dashboards\/([^/]+)\/widgets\/([^/]+)$/.exec(path);
        if (widgetMatch) {
          const dashboardId = decodeURIComponent(widgetMatch[1]);
          const widgetId = decodeURIComponent(widgetMatch[2]);
          const existing = this.sql
            .exec(`SELECT * FROM dashboard_widgets WHERE id = ? AND dashboard_id = ?`, widgetId, dashboardId)
            .toArray()[0];
          if (!existing) {
            return jsonRes({ error: "Widget not found." }, 404);
          }
          if (method === "PUT") {
            const body = await request.json();
            const current = serializeWidgetRow(existing);
            const titleOverride =
              body?.titleOverride === null
                ? null
                : typeof body?.titleOverride === "string"
                  ? body.titleOverride.slice(0, 140)
                  : current.titleOverride;
            const textMarkdown =
              typeof body?.textMarkdown === "string" ? body.textMarkdown.slice(0, 10000) : current.textMarkdown;
            const visualizationId =
              typeof body?.visualizationId === "string" ? body.visualizationId : current.visualizationId;
            const layout = body?.layout ? normalizeLayout({ ...current.layout, ...body.layout }, current.layout.order) : current.layout;
            const ts = nowIso();
            this.sql.exec(
              `UPDATE dashboard_widgets SET
                visualization_id = ?, title_override = ?, text_markdown = ?, layout_json = ?, updated_at = ?
              WHERE id = ? AND dashboard_id = ?`,
              visualizationId,
              titleOverride,
              textMarkdown,
              JSON.stringify(layout),
              ts,
              widgetId,
              dashboardId,
            );
            this.sql.exec(`UPDATE dashboards SET updated_at = ? WHERE id = ?`, ts, dashboardId);
            const updated = this.sql.exec(`SELECT * FROM dashboard_widgets WHERE id = ?`, widgetId).toArray()[0];
            return jsonRes({ widget: serializeWidgetRow(updated) });
          }
          if (method === "DELETE") {
            this.sql.exec(
              `DELETE FROM dashboard_widgets WHERE id = ? AND dashboard_id = ?`,
              widgetId,
              dashboardId,
            );
            this.sql.exec(`UPDATE dashboards SET updated_at = ? WHERE id = ?`, nowIso(), dashboardId);
            return jsonRes({ ok: true, id: widgetId });
          }
        }

        const widgetsListMatch = /^\/dashboards\/([^/]+)\/widgets$/.exec(path);
        if (widgetsListMatch && method === "POST") {
          const dashboardId = decodeURIComponent(widgetsListMatch[1]);
          const dashExists = this.sql.exec(`SELECT id FROM dashboards WHERE id = ?`, dashboardId).toArray()[0];
          if (!dashExists) {
            return jsonRes({ error: "Dashboard not found." }, 404);
          }
          const body = await request.json();
          const widgetType = body?.widgetType === "text" ? "text" : "visualization";
          let queryId = null;
          let visualizationId = null;
          if (widgetType === "visualization") {
            queryId = typeof body?.queryId === "string" ? body.queryId.trim() : "";
            const qRow = this.sql.exec(`SELECT * FROM queries WHERE id = ?`, queryId).toArray()[0];
            if (!qRow) {
              return jsonRes({ error: "Referenced query not found." }, 404);
            }
            const q = serializeQueryRow(qRow);
            const requestedViz = typeof body?.visualizationId === "string" ? body.visualizationId.trim() : "";
            const matchViz = q.visualizations.find((v) => v.id === requestedViz) ?? q.visualizations[0];
            visualizationId = matchViz.id;
          }
          const existingCount = this.sql
            .exec(`SELECT COUNT(*) AS cnt FROM dashboard_widgets WHERE dashboard_id = ?`, dashboardId)
            .toArray()[0];
          const layout = normalizeLayout(body?.layout, Number(existingCount?.cnt ?? 0));
          const id = makeId("w");
          const ts = nowIso();
          this.sql.exec(
            `INSERT INTO dashboard_widgets (
              id, dashboard_id, widget_type, query_id, visualization_id,
              title_override, text_markdown, layout_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            id,
            dashboardId,
            widgetType,
            queryId,
            visualizationId,
            typeof body?.titleOverride === "string" && body.titleOverride.trim()
              ? body.titleOverride.trim().slice(0, 140)
              : null,
            typeof body?.textMarkdown === "string" ? body.textMarkdown.slice(0, 10000) : "",
            JSON.stringify(layout),
            ts,
            ts,
          );
          this.sql.exec(`UPDATE dashboards SET updated_at = ? WHERE id = ?`, ts, dashboardId);
          const created = this.sql.exec(`SELECT * FROM dashboard_widgets WHERE id = ?`, id).toArray()[0];
          return jsonRes({ widget: serializeWidgetRow(created) }, 201);
        }

        const dashMatch = /^\/dashboards\/([^/]+)$/.exec(path);
        if (dashMatch) {
          const idOrSlug = decodeURIComponent(dashMatch[1]);
          const row = this.sql
            .exec(`SELECT * FROM dashboards WHERE id = ? OR slug = ?`, idOrSlug, idOrSlug)
            .toArray()[0];
          if (!row) {
            return jsonRes({ error: "Dashboard not found." }, 404);
          }

          if (method === "GET") {
            const dash = serializeDashboardRow(row);
            const widgetRows = this.sql
              .exec(`SELECT * FROM dashboard_widgets WHERE dashboard_id = ?`, dash.id)
              .toArray();
            const widgets = widgetRows
              .map(serializeWidgetRow)
              .sort((a, b) => (a.layout.order ?? 0) - (b.layout.order ?? 0));

            const queryIds = [...new Set(widgets.map((w) => w.queryId).filter(Boolean))];
            const queriesById = {};
            for (const qId of queryIds) {
              const qRow = this.sql.exec(`SELECT * FROM queries WHERE id = ?`, qId).toArray()[0];
              if (qRow) {
                queriesById[qId] = serializeQueryRow(qRow);
              }
            }
            return jsonRes({ dashboard: { ...dash, widgets, queriesById } });
          }

          if (method === "PUT") {
            const current = serializeDashboardRow(row);
            const body = await request.json();
            const name = typeof body?.name === "string" ? body.name.trim() : current.name;
            if (!name) {
              return jsonRes({ error: "Dashboard name is required." }, 400);
            }
            const slug =
              typeof body?.slug === "string" && body.slug.trim()
                ? this.ensureUniqueSlug(slugify(body.slug), current.id)
                : current.slug;
            const description =
              typeof body?.description === "string" ? body.description.slice(0, 2000) : current.description;
            const tags = Array.isArray(body?.tags)
              ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)
              : current.tags;
            const ts = nowIso();
            this.sql.exec(
              `UPDATE dashboards SET name = ?, slug = ?, description = ?, tags_json = ?, updated_at = ? WHERE id = ?`,
              name.slice(0, 140),
              slug,
              description,
              JSON.stringify(tags),
              ts,
              current.id,
            );
            const updated = this.sql.exec(`SELECT * FROM dashboards WHERE id = ?`, current.id).toArray()[0];
            return jsonRes({ dashboard: serializeDashboardRow(updated) });
          }

          if (method === "DELETE") {
            this.sql.exec(`DELETE FROM dashboard_widgets WHERE dashboard_id = ?`, row.id);
            this.sql.exec(`DELETE FROM dashboards WHERE id = ?`, row.id);
            return jsonRes({ ok: true, id: row.id });
          }
        }

        // Export / Import
        if (path === "/export" && method === "GET") {
          const queries = this.sql.exec(`SELECT * FROM queries WHERE archived = 0 ORDER BY created_at ASC`).toArray().map((row) => {
            const q = serializeQueryRow(row);
            return {
              id: q.id,
              name: q.name,
              description: q.description,
              datasource: q.datasource,
              datasourceOptions: q.datasourceOptions,
              sql: q.sql,
              parameters: q.parameters,
              visualizations: q.visualizations,
            };
          });
          const dashboards = this.sql.exec(`SELECT * FROM dashboards WHERE archived = 0 ORDER BY created_at ASC`).toArray().map((row) => {
            const d = serializeDashboardRow(row);
            const widgets = this.sql
              .exec(`SELECT * FROM dashboard_widgets WHERE dashboard_id = ?`, d.id)
              .toArray()
              .map((wRow) => {
                const w = serializeWidgetRow(wRow);
                return {
                  id: w.id,
                  widgetType: w.widgetType,
                  queryId: w.queryId,
                  visualizationId: w.visualizationId,
                  titleOverride: w.titleOverride,
                  textMarkdown: w.textMarkdown,
                  layout: w.layout,
                };
              });
            return {
              id: d.id,
              name: d.name,
              slug: d.slug,
              description: d.description,
              tags: d.tags,
              widgets,
            };
          });
          return jsonRes({
            schemaVersion: 1,
            exportedAt: nowIso(),
            queries,
            dashboards,
          });
        }

        if (path === "/import" && method === "POST") {
          const body = await request.json();
          const actor = typeof body?.actor === "string" ? body.actor : "import";
          const incomingQueries = Array.isArray(body?.queries) ? body.queries : [];
          const incomingDashboards = Array.isArray(body?.dashboards) ? body.dashboards : [];
          const ts = nowIso();
          let importedQueries = 0;
          let importedDashboards = 0;
          let importedWidgets = 0;

          for (const raw of incomingQueries) {
            if (!raw?.name || typeof raw.name !== "string") {
              continue;
            }
            const id = typeof raw.id === "string" && /^q_[a-zA-Z0-9_-]+$/.test(raw.id) ? raw.id : makeId("q");
            const datasource = VALID_DATASOURCES.has(raw.datasource) ? raw.datasource : "bigquery";
            const parameters = normalizeParameterDefinitions(raw.parameters ?? []);
            const visualizations = normalizeVisualizations(raw.visualizations ?? []);
            const existing = this.sql.exec(`SELECT id FROM queries WHERE id = ?`, id).toArray()[0];
            if (existing) {
              this.sql.exec(
                `UPDATE queries SET name = ?, description = ?, datasource = ?, datasource_options_json = ?, sql_text = ?, parameters_json = ?, visualizations_json = ?, archived = 0, updated_at = ? WHERE id = ?`,
                raw.name.slice(0, 140),
                typeof raw.description === "string" ? raw.description.slice(0, 2000) : "",
                datasource,
                JSON.stringify(raw.datasourceOptions && typeof raw.datasourceOptions === "object" ? raw.datasourceOptions : {}),
                typeof raw.sql === "string" ? raw.sql : "",
                JSON.stringify(parameters),
                JSON.stringify(visualizations),
                ts,
                id,
              );
            } else {
              this.sql.exec(
                `INSERT INTO queries (id, name, description, datasource, datasource_options_json, sql_text, parameters_json, visualizations_json, created_by, created_at, updated_at, archived) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
                id,
                raw.name.slice(0, 140),
                typeof raw.description === "string" ? raw.description.slice(0, 2000) : "",
                datasource,
                JSON.stringify(raw.datasourceOptions && typeof raw.datasourceOptions === "object" ? raw.datasourceOptions : {}),
                typeof raw.sql === "string" ? raw.sql : "",
                JSON.stringify(parameters),
                JSON.stringify(visualizations),
                actor,
                ts,
                ts,
              );
            }
            importedQueries += 1;
          }

          for (const raw of incomingDashboards) {
            if (!raw?.name || typeof raw.name !== "string") {
              continue;
            }
            const id = typeof raw.id === "string" && /^dash_[a-zA-Z0-9_-]+$/.test(raw.id) ? raw.id : makeId("dash");
            const slug = this.ensureUniqueSlug(slugify(raw.slug || raw.name), id);
            const tags = Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20) : [];
            const existing = this.sql.exec(`SELECT id FROM dashboards WHERE id = ?`, id).toArray()[0];
            if (existing) {
              this.sql.exec(
                `UPDATE dashboards SET name = ?, slug = ?, description = ?, tags_json = ?, archived = 0, updated_at = ? WHERE id = ?`,
                raw.name.slice(0, 140),
                slug,
                typeof raw.description === "string" ? raw.description.slice(0, 2000) : "",
                JSON.stringify(tags),
                ts,
                id,
              );
            } else {
              this.sql.exec(
                `INSERT INTO dashboards (id, name, slug, description, tags_json, created_by, created_at, updated_at, archived) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
                id,
                raw.name.slice(0, 140),
                slug,
                typeof raw.description === "string" ? raw.description.slice(0, 2000) : "",
                JSON.stringify(tags),
                actor,
                ts,
                ts,
              );
            }
            importedDashboards += 1;

            if (Array.isArray(raw.widgets)) {
              for (const w of raw.widgets) {
                const wId = typeof w?.id === "string" && /^w_[a-zA-Z0-9_-]+$/.test(w.id) ? w.id : makeId("w");
                const widgetType = w?.widgetType === "text" ? "text" : "visualization";
                const layout = normalizeLayout(w?.layout, importedWidgets);
                const wExisting = this.sql.exec(`SELECT id FROM dashboard_widgets WHERE id = ?`, wId).toArray()[0];
                if (wExisting) {
                  this.sql.exec(
                    `UPDATE dashboard_widgets SET dashboard_id = ?, widget_type = ?, query_id = ?, visualization_id = ?, title_override = ?, text_markdown = ?, layout_json = ?, updated_at = ? WHERE id = ?`,
                    id,
                    widgetType,
                    widgetType === "visualization" ? w.queryId ?? null : null,
                    widgetType === "visualization" ? w.visualizationId ?? null : null,
                    typeof w.titleOverride === "string" ? w.titleOverride.slice(0, 140) : null,
                    typeof w.textMarkdown === "string" ? w.textMarkdown.slice(0, 10000) : "",
                    JSON.stringify(layout),
                    ts,
                    wId,
                  );
                } else {
                  this.sql.exec(
                    `INSERT INTO dashboard_widgets (id, dashboard_id, widget_type, query_id, visualization_id, title_override, text_markdown, layout_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    wId,
                    id,
                    widgetType,
                    widgetType === "visualization" ? w.queryId ?? null : null,
                    widgetType === "visualization" ? w.visualizationId ?? null : null,
                    typeof w.titleOverride === "string" ? w.titleOverride.slice(0, 140) : null,
                    typeof w.textMarkdown === "string" ? w.textMarkdown.slice(0, 10000) : "",
                    JSON.stringify(layout),
                    ts,
                    ts,
                  );
                }
                importedWidgets += 1;
              }
            }
          }

          return jsonRes({ ok: true, importedQueries, importedDashboards, importedWidgets });
        }

        return jsonRes({ error: `Store endpoint not found: ${method} ${path}` }, 404);
      } catch (err) {
        return jsonRes({ error: err instanceof Error ? err.message : String(err) }, 500);
      }
    }
  };
}
