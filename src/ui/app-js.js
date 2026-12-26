export const APP_JS = `import { renderVisualization } from "/assets/charts.js";

const state = {
  me: null,
  theme: localStorage.getItem("cfdash_theme") || "dark",
  route: { view: "dashboards" },
  dashboards: [],
  queries: [],
  currentDashboard: null,
  dashboardEditMode: false,
  dashboardParamValues: {},
  currentQuery: null,
  activeVizId: null,
  showParamDefs: false,
  showVizConfig: false,
  schemaCache: {},
  expandedDatasets: {},
};

const DS_LABELS = {
  bigquery: "BigQuery (OIDC)",
  cloudflare_sql: "Cloudflare SQL",
  cloudflare_log_explorer: "Log Explorer",
};

const DS_SHORT = {
  bigquery: "BQ",
  cloudflare_sql: "CF SQL",
  cloudflare_log_explorer: "LogExp",
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

function toast(message, kind = "ok") {
  const root = document.getElementById("toast-root");
  const item = el("div", { class: "toast " + kind, text: message });
  root.appendChild(item);
  setTimeout(() => item.remove(), 3800);
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(Number(bytes))) return null;
  const n = Number(bytes);
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + " MB";
  return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

function formatRelTime(iso) {
  if (!iso) return "Never";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return sec + "s ago";
  const min = Math.floor(sec / 60);
  if (min < 60) return min + "m ago";
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + "h ago";
  const day = Math.floor(hr / 24);
  return day + "d ago";
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderSafeMarkdown(container, markdown) {
  const wrap = el("div", { class: "md-content" });
  const lines = String(markdown || "").split(/\\r?\\n/);
  let listEl = null;
  const inlineFmt = (raw) => {
    let out = escapeHtml(raw);
    out = out.replace(/\`([^\`]+)\`/g, "<code>$1</code>");
    out = out.replace(/\\*\\*([^*]+)\\*\\*/g, "<strong>$1</strong>");
    out = out.replace(/\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+|\\/[^\\s)]*)\\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return out;
  };
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      listEl = null;
      continue;
    }
    if (trimmed.startsWith("### ")) {
      listEl = null;
      const h = document.createElement("h3");
      h.innerHTML = inlineFmt(trimmed.slice(4));
      wrap.appendChild(h);
    } else if (trimmed.startsWith("## ")) {
      listEl = null;
      const h = document.createElement("h2");
      h.innerHTML = inlineFmt(trimmed.slice(3));
      wrap.appendChild(h);
    } else if (trimmed.startsWith("# ")) {
      listEl = null;
      const h = document.createElement("h1");
      h.innerHTML = inlineFmt(trimmed.slice(2));
      wrap.appendChild(h);
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      if (!listEl) {
        listEl = document.createElement("ul");
        wrap.appendChild(listEl);
      }
      const li = document.createElement("li");
      li.innerHTML = inlineFmt(trimmed.slice(2));
      listEl.appendChild(li);
    } else {
      listEl = null;
      const p = document.createElement("p");
      p.innerHTML = inlineFmt(trimmed);
      wrap.appendChild(p);
    }
  }
  container.appendChild(wrap);
}

async function api(path, opts = {}) {
  const headers = new Headers(opts.headers || {});
  let body = opts.body;
  if (body !== undefined && typeof body !== "string") {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }
  const res = await fetch(path, { ...opts, headers, body });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || "Unexpected response" };
  }
  if (!res.ok) {
    const err = new Error(data?.error || ("HTTP " + res.status));
    err.hint = data?.hint;
    err.code = data?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

function applyTheme() {
  document.documentElement.setAttribute("data-theme", state.theme);
  localStorage.setItem("cfdash_theme", state.theme);
  const btn = document.getElementById("btn-theme");
  if (btn) btn.textContent = state.theme === "dark" ? "Light" : "Dark";
}

function renderTopbar() {
  const emailEl = document.getElementById("user-email");
  if (emailEl && state.me) {
    emailEl.textContent = state.me.bypass ? (state.me.email + " (local)") : state.me.email;
  }
  const pills = document.getElementById("ds-status");
  if (pills && state.me?.datasources) {
    pills.innerHTML = "";
    const ds = state.me.datasources;
    pills.appendChild(
      el("span", { class: "pill " + (ds.bigquery?.enabled ? "ok" : ""), title: ds.bigquery?.enabled ? "BigQuery OIDC binding ready" : "BigQuery binding not configured" },
        el("span", { class: "pill-dot" }),
        "BQ",
      ),
    );
    pills.appendChild(
      el("span", { class: "pill " + (ds.cloudflare_sql?.enabled ? "ok" : ""), title: ds.cloudflare_sql?.enabled ? "Cloudflare ANALYTICS_SQL binding ready" : "Cloudflare SQL binding not configured" },
        el("span", { class: "pill-dot" }),
        "CF SQL",
      ),
    );
    if (ds.cloudflare_log_explorer?.enabled) {
      pills.appendChild(
        el("span", { class: "pill ok", title: "Cloudflare Log Explorer API enabled" },
          el("span", { class: "pill-dot" }),
          "LogExp",
        ),
      );
    }
  }
  document.querySelectorAll(".nav-link").forEach((link) => {
    const tab = link.getAttribute("data-tab");
    const active =
      (tab === "dashboards" && (state.route.view === "dashboards" || state.route.view === "dashboard")) ||
      (tab === "queries" && (state.route.view === "queries" || state.route.view === "query"));
    link.classList.toggle("active", active);
  });
}

function parseRoute(pathname) {
  if (pathname === "/" || pathname === "/dashboards") return { view: "dashboards" };
  const dMatch = /^\\/dashboards\\/([^/]+)$/.exec(pathname);
  if (dMatch) return { view: "dashboard", id: decodeURIComponent(dMatch[1]) };
  if (pathname === "/queries") return { view: "queries" };
  if (pathname === "/queries/new") return { view: "query", id: null };
  const qMatch = /^\\/queries\\/([^/]+)$/.exec(pathname);
  if (qMatch) return { view: "query", id: decodeURIComponent(qMatch[1]) };
  return { view: "dashboards" };
}

function navigate(pathname) {
  if (window.location.pathname !== pathname) {
    window.history.pushState({}, "", pathname);
  }
  state.route = parseRoute(pathname);
  renderCurrentView();
}

function closeModal() {
  document.getElementById("modal-root").innerHTML = "";
}

function openModal(title, contentNodes, actions) {
  const root = document.getElementById("modal-root");
  root.innerHTML = "";
  const modal = el("div", { class: "modal", role: "dialog", "aria-modal": "true" },
    el("h3", { text: title }),
    contentNodes,
    el("div", { class: "modal-actions" }, actions),
  );
  const backdrop = el("div", { class: "modal-backdrop", onclick: (e) => { if (e.target === backdrop) closeModal(); } }, modal);
  root.appendChild(backdrop);
}

function extractSqlParamNamesLocal(sql) {
  const found = [];
  const seen = new Set();
  const re = /\\{\\{\\s*([a-zA-Z_][a-zA-Z0-9_]*)\\s*\\}\\}/g;
  let match;
  while ((match = re.exec(String(sql || ""))) !== null) {
    if (!seen.has(match[1])) {
      seen.add(match[1]);
      found.push(match[1]);
    }
  }
  return found;
}

function syncParameterDefs(sql, existingDefs) {
  const names = extractSqlParamNamesLocal(sql);
  const map = new Map((existingDefs || []).map((d) => [d.name, d]));
  return names.map((name) => map.get(name) || {
    name,
    label: name,
    type: "text",
    defaultValue: "",
    options: [],
    required: true,
  });
}

function renderParamInputControl(def, value, onChange) {
  const val = value !== undefined && value !== null ? String(value) : (def.defaultValue || "");
  if (def.type === "enum") {
    const sel = el("select", { onchange: (e) => onChange(e.target.value) },
      (def.options || []).map((opt) => el("option", { value: opt, text: opt, selected: opt === val })),
    );
    return sel;
  }
  if (def.type === "number") {
    return el("input", { type: "number", step: "any", value: val, oninput: (e) => onChange(e.target.value) });
  }
  if (def.type === "date") {
    return el("input", { type: "date", value: val, onchange: (e) => onChange(e.target.value) });
  }
  if (def.type === "datetime") {
    return el("input", { type: "text", placeholder: "2026-12-01T00:00:00Z", value: val, oninput: (e) => onChange(e.target.value) });
  }
  return el("input", { type: "text", value: val, oninput: (e) => onChange(e.target.value) });
}

function downloadBlob(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resultToCsv(result) {
  const cols = (result?.columns || []).map((c) => c.name);
  const esc = (v) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\\r\\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [cols.map(esc).join(",")];
  for (const row of result?.rows || []) {
    lines.push(cols.map((c) => esc(row[c])).join(","));
  }
  return lines.join("\\n");
}

function openNewDashboardModal() {
  const nameInput = el("input", { type: "text", placeholder: "e.g. Production Traffic & Costs" });
  const descInput = el("input", { type: "text", placeholder: "Optional description" });
  const tagsInput = el("input", { type: "text", placeholder: "ops, traffic (comma-separated)" });
  openModal(
    "Create Dashboard",
    el("div", {},
      el("div", { class: "form-row" }, el("label", { text: "Name" }), nameInput),
      el("div", { class: "form-row" }, el("label", { text: "Description" }), descInput),
      el("div", { class: "form-row" }, el("label", { text: "Tags" }), tagsInput),
    ),
    [
      el("button", { class: "btn", type: "button", text: "Cancel", onclick: closeModal }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: "Create",
        onclick: async () => {
          const name = nameInput.value.trim();
          if (!name) return toast("Dashboard name is required", "err");
          try {
            const tags = tagsInput.value.split(",").map((t) => t.trim()).filter(Boolean);
            const data = await api("/api/dashboards", { method: "POST", body: { name, description: descInput.value.trim(), tags } });
            closeModal();
            toast("Dashboard created");
            navigate("/dashboards/" + encodeURIComponent(data.dashboard.slug || data.dashboard.id));
          } catch (err) {
            toast(err.message, "err");
          }
        },
      }),
    ],
  );
  setTimeout(() => nameInput.focus(), 20);
}

function openBackupModal() {
  const textArea = el("textarea", { rows: 10, placeholder: "Paste exported cfdash JSON here...", style: "width:100%;font-family:var(--font-mono);font-size:12px;" });
  const fileInput = el("input", {
    type: "file",
    accept: ".json,application/json",
    onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      textArea.value = await f.text();
    },
  });
  openModal(
    "Import / Export JSON Backup",
    el("div", {},
      el("div", { class: "form-row" },
        el("label", { text: "Export all saved queries, visualizations, and dashboards" }),
        el("button", {
          class: "btn btn-secondary",
          type: "button",
          text: "Download cfdash-export.json",
          onclick: async () => {
            try {
              const res = await fetch("/api/export");
              if (!res.ok) throw new Error("Export failed");
              downloadBlob("cfdash-export.json", await res.text(), "application/json");
              toast("Export downloaded");
            } catch (err) {
              toast(err.message, "err");
            }
          },
        }),
      ),
      el("hr", { style: "border:none;border-top:1px solid var(--border);margin:14px 0;" }),
      el("div", { class: "form-row" }, el("label", { text: "Import from JSON file" }), fileInput),
      el("div", { class: "form-row" }, el("label", { text: "Or paste JSON" }), textArea),
    ),
    [
      el("button", { class: "btn", type: "button", text: "Close", onclick: closeModal }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: "Import JSON",
        onclick: async () => {
          try {
            const payload = JSON.parse(textArea.value);
            const res = await api("/api/import", { method: "POST", body: payload });
            closeModal();
            toast(\`Imported \${res.importedQueries} queries, \${res.importedDashboards} dashboards, \${res.importedWidgets} widgets\`);
            renderCurrentView();
          } catch (err) {
            toast(err.message, "err");
          }
        },
      }),
    ],
  );
}

async function renderDashboardsList(main) {
  main.innerHTML = '<div class="loading-state">Loading dashboards...</div>';
  try {
    const data = await api("/api/dashboards");
    state.dashboards = data.dashboards || [];
  } catch (err) {
    main.innerHTML = "";
    main.appendChild(el("div", { class: "error-banner", text: err.message }));
    return;
  }

  main.innerHTML = "";
  main.appendChild(
    el("div", { class: "page-header" },
      el("div", {},
        el("h1", { class: "page-title", text: "Dashboards" }),
        el("p", { class: "page-subtitle", text: "On-demand dashboards protected by Cloudflare Access. No scheduled cron runs." }),
      ),
      el("div", { class: "header-actions" },
        el("button", { class: "btn btn-secondary", type: "button", text: "+ New Query", onclick: () => navigate("/queries/new") }),
        el("button", { class: "btn btn-primary", type: "button", text: "+ New Dashboard", onclick: openNewDashboardModal }),
      ),
    ),
  );

  if (state.dashboards.length === 0) {
    main.appendChild(
      el("div", { class: "empty-state" },
        el("h3", { text: "No dashboards yet" }),
        el("p", { text: "Create a dashboard to combine charts and tables from BigQuery and Cloudflare Logs." }),
        el("button", { class: "btn btn-primary", type: "button", text: "+ Create First Dashboard", onclick: openNewDashboardModal }),
      ),
    );
    return;
  }

  const grid = el("div", { class: "card-grid" });
  for (const d of state.dashboards) {
    const card = el("div", { class: "card clickable", onclick: () => navigate("/dashboards/" + encodeURIComponent(d.slug || d.id)) },
      el("h3", { class: "card-title", text: d.name }),
      el("p", { class: "card-desc", text: d.description || "—" }),
      el("div", { class: "card-meta" },
        el("span", { text: \`\${d.widgetCount || 0} widgets\` }),
        el("span", { text: "Updated " + formatRelTime(d.updatedAt) }),
      ),
      d.tags?.length ? el("div", { class: "tag-list" }, d.tags.map((t) => el("span", { class: "tag", text: t }))) : null,
    );
    grid.appendChild(card);
  }
  main.appendChild(grid);
}

async function openAddWidgetModal(dash) {
  let queries = [];
  try {
    const data = await api("/api/queries");
    queries = data.queries || [];
  } catch (err) {
    return toast(err.message, "err");
  }

  let widgetType = "visualization";
  const typeSel = el("select", {},
    el("option", { value: "visualization", text: "Query Visualization" }),
    el("option", { value: "text", text: "Markdown Note" }),
  );
  const querySel = el("select", {},
    queries.map((q) => el("option", { value: q.id, text: \`[\${DS_SHORT[q.datasource] || q.datasource}] \${q.name}\` })),
  );
  const vizSel = el("select", {});
  const titleInput = el("input", { type: "text", placeholder: "Optional title override" });
  const textInput = el("textarea", { rows: 6, placeholder: "## Notes\\nUse **Markdown** to document metrics." });
  const colSel = el("select", {},
    [4, 6, 8, 12].map((c) => el("option", { value: String(c), text: c + " / 12 columns", selected: c === 6 })),
  );
  const heightSel = el("select", {},
    ["compact", "normal", "tall"].map((h) => el("option", { value: h, text: h, selected: h === "normal" })),
  );

  function syncVizOptions() {
    vizSel.innerHTML = "";
    const q = queries.find((item) => item.id === querySel.value);
    for (const v of q?.visualizations || []) {
      vizSel.appendChild(el("option", { value: v.id, text: \`\${v.name} (\${v.type})\` }));
    }
  }
  querySel.addEventListener("change", syncVizOptions);
  syncVizOptions();

  const vizSection = el("div", {},
    el("div", { class: "form-row" }, el("label", { text: "Saved Query" }), querySel),
    el("div", { class: "form-row" }, el("label", { text: "Visualization" }), vizSel),
  );
  const textSection = el("div", { style: "display:none;" },
    el("div", { class: "form-row" }, el("label", { text: "Markdown Content" }), textInput),
  );
  typeSel.addEventListener("change", () => {
    widgetType = typeSel.value;
    vizSection.style.display = widgetType === "visualization" ? "" : "none";
    textSection.style.display = widgetType === "text" ? "" : "none";
  });

  openModal(
    "Add Widget to " + dash.name,
    el("div", {},
      el("div", { class: "form-row" }, el("label", { text: "Widget Type" }), typeSel),
      vizSection,
      textSection,
      el("div", { class: "form-row" }, el("label", { text: "Title Override" }), titleInput),
      el("div", { class: "inline-row" },
        el("div", { class: "form-row grow" }, el("label", { text: "Width" }), colSel),
        el("div", { class: "form-row grow" }, el("label", { text: "Height" }), heightSel),
      ),
    ),
    [
      el("button", { class: "btn", type: "button", text: "Cancel", onclick: closeModal }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: "Add Widget",
        onclick: async () => {
          try {
            const payload = {
              widgetType,
              titleOverride: titleInput.value.trim() || null,
              layout: { colSpan: Number(colSel.value), height: heightSel.value, order: (dash.widgets?.length || 0) },
            };
            if (widgetType === "visualization") {
              if (!querySel.value) return toast("Create and save a query first", "err");
              payload.queryId = querySel.value;
              payload.visualizationId = vizSel.value;
            } else {
              payload.textMarkdown = textInput.value;
            }
            await api(\`/api/dashboards/\${encodeURIComponent(dash.id)}/widgets\`, { method: "POST", body: payload });
            closeModal();
            toast("Widget added");
            renderDashboardView(document.getElementById("main"), dash.id);
          } catch (err) {
            toast(err.message, "err");
          }
        },
      }),
    ],
  );
}

function collectDashboardParams(dash) {
  const map = new Map();
  for (const w of dash.widgets || []) {
    if (w.widgetType !== "visualization") continue;
    const q = dash.queriesById?.[w.queryId];
    for (const p of q?.parameters || []) {
      if (!map.has(p.name)) {
        map.set(p.name, p);
      }
    }
  }
  return Array.from(map.values());
}

async function refreshWidgetQuery(dash, query, widgetCardBody, widgetFooter, widgetError) {
  if (!query) return;
  if (widgetError) widgetError.innerHTML = "";
  const paramValues = {};
  for (const p of query.parameters || []) {
    const val = state.dashboardParamValues[p.name];
    paramValues[p.name] = val !== undefined && val !== "" ? val : p.defaultValue;
  }
  try {
    const isDefault = (query.parameters || []).every((p) => {
      const cur = paramValues[p.name];
      return cur === undefined || cur === p.defaultValue || cur === "";
    });
    const res = await api("/api/query/execute", {
      method: "POST",
      body: {
        datasource: query.datasource,
        datasourceOptions: query.datasourceOptions,
        sql: query.sql,
        parameters: query.parameters,
        parameterValues: paramValues,
        queryId: query.id,
        persistResult: isDefault,
      },
    });
    query.lastResult = res.result;
    query.lastRunAt = new Date().toISOString();
    // Re-render all widgets using this query on the dashboard
    for (const w of dash.widgets || []) {
      if (w.queryId === query.id) {
        const container = document.getElementById("viz-body-" + w.id);
        const viz = (query.visualizations || []).find((v) => v.id === w.visualizationId) || query.visualizations?.[0];
        if (container) {
          renderVisualization(container, viz, query.lastResult, { compact: true });
        }
        const foot = document.getElementById("viz-foot-" + w.id);
        if (foot) {
          foot.textContent = \`\${res.result.meta?.rowCount ?? 0} rows · \${res.result.meta?.elapsedMs ?? 0} ms · Just now\`;
        }
      }
    }
  } catch (err) {
    if (widgetError) {
      widgetError.appendChild(
        el("div", { class: "error-banner" },
          el("div", { text: err.message }),
          err.hint ? el("div", { class: "error-hint", text: err.hint }) : null,
        ),
      );
    } else {
      toast(\`\${query.name}: \${err.message}\`, "err");
    }
  }
}

async function renderDashboardView(main, idOrSlug) {
  main.innerHTML = '<div class="loading-state">Loading dashboard...</div>';
  let dash;
  try {
    const data = await api(\`/api/dashboards/\${encodeURIComponent(idOrSlug)}\`);
    dash = data.dashboard;
    state.currentDashboard = dash;
  } catch (err) {
    main.innerHTML = "";
    main.appendChild(el("div", { class: "error-banner", text: err.message }));
    return;
  }

  const params = collectDashboardParams(dash);
  for (const p of params) {
    if (state.dashboardParamValues[p.name] === undefined) {
      state.dashboardParamValues[p.name] = p.defaultValue || (p.type === "enum" ? (p.options?.[0] || "") : "");
    }
  }

  main.innerHTML = "";
  const refreshAll = async () => {
    const uniqueQueries = Object.values(dash.queriesById || {});
    toast(\`Refreshing \${uniqueQueries.length} queries...\`);
    await Promise.all(
      uniqueQueries.map((q) => {
        const firstWidget = (dash.widgets || []).find((w) => w.queryId === q.id);
        const errSlot = firstWidget ? document.getElementById("viz-err-" + firstWidget.id) : null;
        return refreshWidgetQuery(dash, q, null, null, errSlot);
      }),
    );
    toast("Dashboard refreshed");
  };

  main.appendChild(
    el("div", { class: "page-header" },
      el("div", {},
        el("h1", { class: "page-title", text: dash.name }),
        el("p", { class: "page-subtitle", text: dash.description || "On-demand dashboard" }),
      ),
      el("div", { class: "header-actions" },
        el("button", { class: "btn btn-primary", type: "button", text: "Refresh All", onclick: refreshAll }),
        el("button", { class: "btn btn-secondary", type: "button", text: "+ Add Widget", onclick: () => openAddWidgetModal(dash) }),
        el("button", {
          class: "btn",
          type: "button",
          text: state.dashboardEditMode ? "Done Editing" : "Edit Layout",
          onclick: () => {
            state.dashboardEditMode = !state.dashboardEditMode;
            renderDashboardView(main, dash.id);
          },
        }),
        el("button", {
          class: "btn btn-danger btn-sm",
          type: "button",
          text: "Delete",
          onclick: async () => {
            if (!window.confirm(\`Delete dashboard "\${dash.name}"?\`)) return;
            await api(\`/api/dashboards/\${encodeURIComponent(dash.id)}\`, { method: "DELETE" });
            toast("Dashboard deleted");
            navigate("/dashboards");
          },
        }),
      ),
    ),
  );

  if (params.length > 0) {
    const bar = el("div", { class: "param-bar" });
    for (const p of params) {
      bar.appendChild(
        el("div", { class: "param-field" },
          el("label", { text: p.label || p.name }),
          renderParamInputControl(p, state.dashboardParamValues[p.name], (v) => {
            state.dashboardParamValues[p.name] = v;
          }),
        ),
      );
    }
    bar.appendChild(
      el("button", { class: "btn btn-primary btn-sm", type: "button", text: "Apply & Refresh All", onclick: refreshAll }),
    );
    main.appendChild(bar);
  }

  if (!dash.widgets || dash.widgets.length === 0) {
    main.appendChild(
      el("div", { class: "empty-state" },
        el("h3", { text: "This dashboard has no widgets" }),
        el("p", { text: "Add saved query charts or Markdown note cards." }),
        el("button", { class: "btn btn-primary", type: "button", text: "+ Add Widget", onclick: () => openAddWidgetModal(dash) }),
      ),
    );
    return;
  }

  const grid = el("div", { class: "dashboard-grid" });
  const widgets = dash.widgets;

  for (let idx = 0; idx < widgets.length; idx += 1) {
    const w = widgets[idx];
    const colSpan = w.layout?.colSpan || 6;
    const height = w.layout?.height || "normal";
    const card = el("section", { class: \`widget-card widget-col-\${colSpan} widget-h-\${height}\` });

    const q = w.widgetType === "visualization" ? dash.queriesById?.[w.queryId] : null;
    const viz = q ? ((q.visualizations || []).find((v) => v.id === w.visualizationId) || q.visualizations?.[0]) : null;
    const displayTitle = w.titleOverride || (w.widgetType === "text" ? "Note" : (q?.name || "Query") + (viz && viz.name !== "Table" ? " — " + viz.name : ""));

    const errSlot = el("div", { id: "viz-err-" + w.id });
    const body = el("div", { class: "widget-body", id: "viz-body-" + w.id });
    const footLeft = el("span", {
      id: "viz-foot-" + w.id,
      text: q?.lastResult?.meta
        ? \`\${q.lastResult.meta.rowCount ?? q.lastResult.rows?.length ?? 0} rows · \${q.lastResult.meta.elapsedMs ?? 0} ms · \${formatRelTime(q.lastRunAt)}\`
        : (w.widgetType === "text" ? "Markdown note" : "Not yet run"),
    });

    card.appendChild(
      el("div", { class: "widget-header" },
        el("div", { class: "widget-title-wrap" },
          q ? el("span", { class: "pill " + (q.datasource === "bigquery" ? "bq" : "cf"), text: DS_SHORT[q.datasource] || q.datasource }) : null,
          el("span", { class: "widget-title", text: displayTitle, title: displayTitle }),
        ),
        el("div", { class: "widget-actions" },
          q ? el("button", { class: "btn btn-ghost btn-xs", type: "button", text: "Refresh", onclick: () => refreshWidgetQuery(dash, q, body, footLeft, errSlot) }) : null,
          q ? el("a", { class: "btn btn-ghost btn-xs", href: "/queries/" + encodeURIComponent(q.id), "data-nav": true, text: "Edit SQL" }) : null,
        ),
      ),
    );

    if (state.dashboardEditMode) {
      const colSel = el("select", {
        onchange: async (e) => {
          await api(\`/api/dashboards/\${encodeURIComponent(dash.id)}/widgets/\${encodeURIComponent(w.id)}\`, {
            method: "PUT",
            body: { layout: { colSpan: Number(e.target.value) } },
          });
          renderDashboardView(main, dash.id);
        },
      }, [4, 6, 8, 12].map((c) => el("option", { value: String(c), text: c + " cols", selected: c === colSpan })));
      const hSel = el("select", {
        onchange: async (e) => {
          await api(\`/api/dashboards/\${encodeURIComponent(dash.id)}/widgets/\${encodeURIComponent(w.id)}\`, {
            method: "PUT",
            body: { layout: { height: e.target.value } },
          });
          renderDashboardView(main, dash.id);
        },
      }, ["compact", "normal", "tall"].map((h) => el("option", { value: h, text: h, selected: h === height })));

      const swapOrder = async (targetIdx) => {
        const other = widgets[targetIdx];
        if (!other) return;
        await Promise.all([
          api(\`/api/dashboards/\${encodeURIComponent(dash.id)}/widgets/\${encodeURIComponent(w.id)}\`, {
            method: "PUT",
            body: { layout: { order: targetIdx } },
          }),
          api(\`/api/dashboards/\${encodeURIComponent(dash.id)}/widgets/\${encodeURIComponent(other.id)}\`, {
            method: "PUT",
            body: { layout: { order: idx } },
          }),
        ]);
        renderDashboardView(main, dash.id);
      };

      card.appendChild(
        el("div", { class: "widget-edit-controls" },
          colSel,
          hSel,
          el("button", { class: "btn btn-xs", type: "button", text: "←", disabled: idx === 0, onclick: () => swapOrder(idx - 1) }),
          el("button", { class: "btn btn-xs", type: "button", text: "→", disabled: idx === widgets.length - 1, onclick: () => swapOrder(idx + 1) }),
          el("button", {
            class: "btn btn-danger btn-xs",
            type: "button",
            text: "Remove",
            onclick: async () => {
              await api(\`/api/dashboards/\${encodeURIComponent(dash.id)}/widgets/\${encodeURIComponent(w.id)}\`, { method: "DELETE" });
              renderDashboardView(main, dash.id);
            },
          }),
        ),
      );
    }

    card.appendChild(errSlot);
    card.appendChild(body);
    card.appendChild(el("div", { class: "widget-footer" }, footLeft, el("span", { text: viz ? viz.type : "" })));
    grid.appendChild(card);

    if (w.widgetType === "text") {
      renderSafeMarkdown(body, w.textMarkdown);
    } else if (q) {
      renderVisualization(body, viz, q.lastResult, { compact: true });
    } else {
      body.appendChild(el("div", { class: "muted", text: "Referenced query was deleted." }));
    }
  }

  main.appendChild(grid);
}

async function renderQueriesList(main) {
  main.innerHTML = '<div class="loading-state">Loading queries...</div>';
  try {
    const data = await api("/api/queries");
    state.queries = data.queries || [];
  } catch (err) {
    main.innerHTML = "";
    main.appendChild(el("div", { class: "error-banner", text: err.message }));
    return;
  }

  let search = "";
  const searchInput = el("input", { type: "search", placeholder: "Search queries...", style: "width:240px;" });
  const tbody = el("tbody");

  const drawRows = () => {
    tbody.innerHTML = "";
    const filtered = state.queries.filter((q) => !search || q.name.toLowerCase().includes(search) || (q.description || "").toLowerCase().includes(search) || q.sql.toLowerCase().includes(search));
    if (filtered.length === 0) {
      tbody.appendChild(el("tr", {}, el("td", { colspan: 5, class: "muted", style: "text-align:center;padding:28px;", text: "No saved queries match." })));
      return;
    }
    for (const q of filtered) {
      tbody.appendChild(
        el("tr", {},
          el("td", {},
            el("a", { href: "/queries/" + encodeURIComponent(q.id), "data-nav": true, style: "font-weight:600;", text: q.name }),
            q.description ? el("div", { class: "muted", style: "font-size:12px;", text: q.description }) : null,
          ),
          el("td", {}, el("span", { class: "pill " + (q.datasource === "bigquery" ? "bq" : "cf"), text: DS_LABELS[q.datasource] || q.datasource })),
          el("td", { text: String((q.visualizations || []).length) }),
          el("td", { class: "muted", text: formatRelTime(q.lastRunAt) }),
          el("td", {},
            el("div", { class: "inline-row" },
              el("a", { class: "btn btn-sm", href: "/queries/" + encodeURIComponent(q.id), "data-nav": true, text: "Open" }),
              el("button", {
                class: "btn btn-danger btn-sm",
                type: "button",
                text: "Delete",
                onclick: async () => {
                  if (!window.confirm(\`Archive query "\${q.name}"?\`)) return;
                  await api(\`/api/queries/\${encodeURIComponent(q.id)}\`, { method: "DELETE" });
                  state.queries = state.queries.filter((item) => item.id !== q.id);
                  drawRows();
                  toast("Query archived");
                },
              }),
            ),
          ),
        ),
      );
    }
  };
  searchInput.addEventListener("input", () => {
    search = searchInput.value.trim().toLowerCase();
    drawRows();
  });

  main.innerHTML = "";
  main.appendChild(
    el("div", { class: "page-header" },
      el("div", {},
        el("h1", { class: "page-title", text: "Saved Queries" }),
        el("p", { class: "page-subtitle", text: "SQL queries against BigQuery (via Workers OIDC) and Cloudflare Logs." }),
      ),
      el("div", { class: "header-actions" },
        searchInput,
        el("button", { class: "btn btn-primary", type: "button", text: "+ New Query", onclick: () => navigate("/queries/new") }),
      ),
    ),
  );

  main.appendChild(
    el("table", { class: "queries-table" },
      el("thead", {},
        el("tr", {},
          el("th", { text: "Name" }),
          el("th", { text: "Datasource" }),
          el("th", { text: "Viz" }),
          el("th", { text: "Last Run" }),
          el("th", { text: "Actions" }),
        ),
      ),
      tbody,
    ),
  );
  drawRows();
}

async function openAddToDashboardModal(q, activeViz) {
  let dashboards = [];
  try {
    const data = await api("/api/dashboards");
    dashboards = data.dashboards || [];
  } catch (err) {
    return toast(err.message, "err");
  }
  if (dashboards.length === 0) {
    toast("Create a dashboard first", "err");
    return openNewDashboardModal();
  }
  const dashSel = el("select", {}, dashboards.map((d) => el("option", { value: d.id, text: d.name })));
  const colSel = el("select", {}, [4, 6, 8, 12].map((c) => el("option", { value: String(c), text: c + " / 12 columns", selected: c === (activeViz?.type === "counter" ? 4 : 6) })));
  const hSel = el("select", {}, ["compact", "normal", "tall"].map((h) => el("option", { value: h, text: h, selected: h === (activeViz?.type === "counter" ? "compact" : "normal") })));
  openModal(
    "Add Visualization to Dashboard",
    el("div", {},
      el("p", { class: "muted", text: \`Query: \${q.name} · Visualization: \${activeViz?.name || "Table"} (\${activeViz?.type || "table"})\` }),
      el("div", { class: "form-row" }, el("label", { text: "Dashboard" }), dashSel),
      el("div", { class: "inline-row" },
        el("div", { class: "form-row grow" }, el("label", { text: "Width" }), colSel),
        el("div", { class: "form-row grow" }, el("label", { text: "Height" }), hSel),
      ),
    ),
    [
      el("button", { class: "btn", type: "button", text: "Cancel", onclick: closeModal }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: "Add",
        onclick: async () => {
          try {
            await api(\`/api/dashboards/\${encodeURIComponent(dashSel.value)}/widgets\`, {
              method: "POST",
              body: {
                widgetType: "visualization",
                queryId: q.id,
                visualizationId: activeViz?.id,
                layout: { colSpan: Number(colSel.value), height: hSel.value },
              },
            });
            closeModal();
            toast("Added to dashboard");
          } catch (err) {
            toast(err.message, "err");
          }
        },
      }),
    ],
  );
}

async function renderQueryEditor(main, id) {
  let q;
  if (id) {
    main.innerHTML = '<div class="loading-state">Loading query...</div>';
    try {
      const data = await api(\`/api/queries/\${encodeURIComponent(id)}\`);
      q = data.query;
    } catch (err) {
      main.innerHTML = "";
      main.appendChild(el("div", { class: "error-banner", text: err.message }));
      return;
    }
  } else {
    const defaultDs = state.me?.datasources?.bigquery?.enabled ? "bigquery" : "cloudflare_sql";
    q = {
      id: null,
      name: "Untitled Query",
      description: "",
      datasource: defaultDs,
      datasourceOptions: {},
      sql: defaultDs === "bigquery"
        ? "SELECT 1 AS ok, CURRENT_TIMESTAMP() AS checked_at"
        : "SELECT\\n  edgeResponseStatus AS status,\\n  COUNT(*) AS requests\\nFROM events.httpRequests\\nWHERE timestamp >= NOW() - INTERVAL '24' HOUR\\nGROUP BY edgeResponseStatus\\nORDER BY requests DESC\\nLIMIT {{ limit }}",
      parameters: defaultDs === "bigquery" ? [] : [{ name: "limit", label: "Limit", type: "number", defaultValue: "10", required: true }],
      visualizations: [{ id: "viz_table_default", name: "Table", type: "table", options: {} }],
      lastResult: null,
    };
  }

  state.currentQuery = q;
  state.activeVizId = q.visualizations?.[0]?.id || "viz_table_default";
  const paramValues = {};
  for (const p of q.parameters || []) {
    paramValues[p.name] = p.defaultValue || (p.type === "enum" ? (p.options?.[0] || "") : "");
  }

  let runError = null;
  let running = false;
  let schemaData = null;
  let schemaError = null;

  const loadSchema = async (force = false) => {
    const dsKey = q.datasource === "bigquery" ? "bigquery" : "cloudflare";
    const cacheKey = dsKey + ":" + (q.datasourceOptions?.projectId || "");
    if (!force && state.schemaCache[cacheKey]) {
      schemaData = state.schemaCache[cacheKey];
      return;
    }
    try {
      const qs = dsKey === "bigquery" && q.datasourceOptions?.projectId
        ? "?projectId=" + encodeURIComponent(q.datasourceOptions.projectId)
        : "";
      const res = await api(\`/api/datasources/\${dsKey}/schema\${qs}\`);
      schemaData = res;
      schemaError = null;
      state.schemaCache[cacheKey] = res;
    } catch (err) {
      schemaError = err.message + (err.hint ? " — " + err.hint : "");
    }
  };

  await loadSchema();

  const render = () => {
    main.innerHTML = "";
    const layout = el("div", { class: "editor-layout" });

    // Left: Datasource & Schema Panel
    const schemaPanel = el("aside", { class: "schema-panel" });
    const dsSelect = el("select", {
      style: "width:100%;",
      onchange: async (e) => {
        q.datasource = e.target.value;
        schemaData = null;
        await loadSchema();
        render();
      },
    },
      el("option", { value: "bigquery", text: "BigQuery (OIDC)", selected: q.datasource === "bigquery" }),
      el("option", { value: "cloudflare_sql", text: "Cloudflare SQL (Binding)", selected: q.datasource === "cloudflare_sql" }),
      el("option", { value: "cloudflare_log_explorer", text: "Cloudflare Log Explorer (REST)", selected: q.datasource === "cloudflare_log_explorer" }),
    );
    schemaPanel.appendChild(el("div", {}, el("div", { class: "panel-section-title", text: "Datasource" }), dsSelect));

    if (q.datasource === "bigquery") {
      schemaPanel.appendChild(
        el("div", { class: "form-row", style: "margin-bottom:0;" },
          el("label", { text: "Project ID (optional override)" }),
          el("input", {
            type: "text",
            placeholder: state.me?.datasources?.bigquery?.defaultProject || "my-gcp-project",
            value: q.datasourceOptions?.projectId || "",
            onchange: (e) => { q.datasourceOptions = { ...q.datasourceOptions, projectId: e.target.value.trim() }; },
          }),
        ),
      );
      schemaPanel.appendChild(
        el("div", { class: "form-row", style: "margin-bottom:0;" },
          el("label", { text: "Location (optional)" }),
          el("input", {
            type: "text",
            placeholder: state.me?.datasources?.bigquery?.location || "US / asia-northeast1",
            value: q.datasourceOptions?.location || "",
            onchange: (e) => { q.datasourceOptions = { ...q.datasourceOptions, location: e.target.value.trim() }; },
          }),
        ),
      );
    } else if (q.datasource === "cloudflare_log_explorer") {
      schemaPanel.appendChild(
        el("div", { class: "form-row", style: "margin-bottom:0;" },
          el("label", { text: "Zone ID (optional, 32 hex)" }),
          el("input", {
            type: "text",
            placeholder: "Leave blank for account-scoped",
            value: q.datasourceOptions?.zoneId || "",
            onchange: (e) => { q.datasourceOptions = { ...q.datasourceOptions, zoneId: e.target.value.trim() }; },
          }),
        ),
      );
    }

    const insertAtCursor = (text) => {
      const ta = document.getElementById("sql-textarea");
      if (!ta) return;
      const start = ta.selectionStart ?? q.sql.length;
      const end = ta.selectionEnd ?? q.sql.length;
      q.sql = q.sql.slice(0, start) + text + q.sql.slice(end);
      ta.value = q.sql;
      ta.focus();
      ta.setSelectionRange(start + text.length, start + text.length);
      updateLineNumbers();
    };

    const runQuery = async () => {
      if (running) return;
      running = true;
      runError = null;
      q.parameters = syncParameterDefs(q.sql, q.parameters);
      render();
      try {
        const res = await api("/api/query/execute", {
          method: "POST",
          body: {
            datasource: q.datasource,
            datasourceOptions: q.datasourceOptions,
            sql: q.sql,
            parameters: q.parameters,
            parameterValues: paramValues,
            queryId: q.id,
            persistResult: Boolean(q.id),
          },
        });
        q.lastResult = res.result;
        q.lastRunAt = new Date().toISOString();
      } catch (err) {
        runError = { message: err.message, hint: err.hint };
      } finally {
        running = false;
        render();
      }
    };

    const saveQuery = async () => {
      const name = (q.name || "").trim();
      if (!name) return toast("Query name is required", "err");
      q.parameters = syncParameterDefs(q.sql, q.parameters);
      try {
        if (q.id) {
          const data = await api(\`/api/queries/\${encodeURIComponent(q.id)}\`, {
            method: "PUT",
            body: {
              name,
              description: q.description,
              datasource: q.datasource,
              datasourceOptions: q.datasourceOptions,
              sql: q.sql,
              parameters: q.parameters,
              visualizations: q.visualizations,
            },
          });
          q = { ...data.query, lastResult: q.lastResult ?? data.query.lastResult };
          state.currentQuery = q;
          toast("Query saved");
        } else {
          const data = await api("/api/queries", {
            method: "POST",
            body: {
              name,
              description: q.description,
              datasource: q.datasource,
              datasourceOptions: q.datasourceOptions,
              sql: q.sql,
              parameters: q.parameters,
              visualizations: q.visualizations,
              lastResult: q.lastResult,
            },
          });
          q = data.query;
          state.currentQuery = q;
          window.history.replaceState({}, "", "/queries/" + encodeURIComponent(q.id));
          toast("Query created");
        }
        render();
      } catch (err) {
        toast(err.message, "err");
      }
    };

    schemaPanel.appendChild(
      el("div", { class: "inline-row" },
        el("button", {
          class: "btn btn-sm grow",
          type: "button",
          text: "Test Connection",
          onclick: async () => {
            try {
              const testSql = q.datasource === "bigquery"
                ? "SELECT 1 AS ok, CURRENT_TIMESTAMP() AS checked_at"
                : "SELECT edgeResponseStatus AS status, COUNT(*) AS requests FROM events.httpRequests WHERE timestamp >= NOW() - INTERVAL '1' HOUR GROUP BY edgeResponseStatus LIMIT 5";
              const res = await api("/api/query/execute", {
                method: "POST",
                body: { datasource: q.datasource, datasourceOptions: q.datasourceOptions, sql: testSql, parameters: [], parameterValues: {} },
              });
              toast(\`Connected (\${res.result.meta.elapsedMs} ms, \${res.result.meta.rowCount} rows)\`);
            } catch (err) {
              toast(err.message, "err");
            }
          },
        }),
        el("button", { class: "btn btn-sm", type: "button", text: "Reload", onclick: async () => { await loadSchema(true); render(); } }),
      ),
    );

    if (schemaError) {
      schemaPanel.appendChild(el("div", { class: "error-banner", style: "margin:0;font-size:12px;", text: schemaError }));
    } else if (schemaData?.note) {
      schemaPanel.appendChild(el("div", { class: "info-banner", style: "margin:0;", text: schemaData.note }));
    }

    // Schema tree
    const schemaList = el("div", { class: "schema-list" });
    const datasets = schemaData?.datasets || [];
    for (const ds of datasets) {
      const dsKey = ds.id || ds.name;
      const expanded = Boolean(state.expandedDatasets[dsKey]);
      const item = el("div", { class: "schema-item" });
      item.appendChild(
        el("button", {
          class: "schema-item-btn",
          type: "button",
          onclick: async () => {
            state.expandedDatasets[dsKey] = !expanded;
            if (!expanded && q.datasource === "bigquery" && !ds.tables && schemaData?.enabled) {
              try {
                const tRes = await api(\`/api/datasources/bigquery/schema?dataset=\${encodeURIComponent(ds.id)}\${schemaData.projectId ? "&projectId=" + encodeURIComponent(schemaData.projectId) : ""}\`);
                ds.tables = tRes.tables || [];
              } catch (err) {
                toast(err.message, "err");
              }
            }
            render();
          },
        },
          el("span", { text: (expanded ? "▾ " : "▸ ") + dsKey }),
          el("span", { class: "schema-type", text: ds.location || ds.category || "" }),
        ),
      );
      if (expanded) {
        const children = el("div", { class: "schema-children" });
        if (ds.columns) {
          children.appendChild(
            el("div", { class: "schema-col", title: "Insert dataset name", onclick: () => insertAtCursor(ds.name) },
              el("span", { text: "+ Insert " + ds.name, style: "color:var(--accent);" }),
            ),
          );
          for (const col of ds.columns) {
            children.appendChild(
              el("div", { class: "schema-col", onclick: () => insertAtCursor(col.name) },
                el("span", { text: col.name }),
                el("span", { class: "schema-type", text: col.data_type || col.type || "" }),
              ),
            );
          }
        } else if (ds.tables) {
          if (ds.tables.length === 0) children.appendChild(el("div", { class: "muted", style: "font-size:11px;", text: "No tables" }));
          for (const t of ds.tables) {
            const fullRef = \`\\\`\${schemaData.projectId}.\${ds.id}.\${t.id}\\\`\`;
            children.appendChild(
              el("div", { class: "schema-col", title: "Click to insert table reference", onclick: () => insertAtCursor(fullRef) },
                el("span", { text: t.id }),
                el("span", { class: "schema-type", text: t.type }),
              ),
            );
          }
        } else {
          children.appendChild(el("div", { class: "muted", style: "font-size:11px;", text: "No columns loaded" }));
        }
        item.appendChild(children);
      }
      schemaList.appendChild(item);
    }
    if (datasets.length > 0) {
      schemaPanel.appendChild(el("div", {}, el("div", { class: "panel-section-title", text: "Schema Browser" }), schemaList));
    }

    // Starter Templates
    const templates = schemaData?.starterTemplates || [];
    if (templates.length > 0) {
      const tplList = el("div", { class: "schema-list" });
      for (const tpl of templates) {
        tplList.appendChild(
          el("button", {
            class: "btn btn-sm",
            style: "justify-content:flex-start;text-align:left;",
            type: "button",
            text: tpl.name,
            onclick: () => {
              if (tpl.datasource) q.datasource = tpl.datasource;
              q.sql = tpl.sql;
              q.parameters = syncParameterDefs(tpl.sql, tpl.parameters || []);
              for (const p of q.parameters) {
                paramValues[p.name] = p.defaultValue || "";
              }
              render();
            },
          }),
        );
      }
      schemaPanel.appendChild(el("div", {}, el("div", { class: "panel-section-title", text: "Starter Templates" }), tplList));
    }

    // Right: Editor & Results
    const rightCol = el("div", { class: "editor-main" });
    const editorCard = el("div", { class: "editor-card" });

    editorCard.appendChild(
      el("div", { class: "editor-meta-bar" },
        el("input", {
          type: "text",
          class: "query-name-input",
          value: q.name,
          placeholder: "Query name...",
          oninput: (e) => { q.name = e.target.value; },
        }),
        el("button", { class: "btn btn-primary btn-sm", type: "button", text: running ? "Running..." : "Run (Cmd+Enter)", disabled: running, onclick: runQuery }),
        el("button", { class: "btn btn-secondary btn-sm", type: "button", text: "Save (Cmd+S)", onclick: saveQuery }),
        q.id ? el("button", { class: "btn btn-sm", type: "button", text: "Add to Dashboard", onclick: () => openAddToDashboardModal(q, (q.visualizations || []).find((v) => v.id === state.activeVizId) || q.visualizations?.[0]) }) : null,
      ),
    );

    const lineNums = el("div", { class: "line-numbers", id: "sql-line-numbers" });
    const textarea = el("textarea", {
      id: "sql-textarea",
      class: "sql-textarea",
      spellcheck: "false",
      value: q.sql,
    });
    textarea.value = q.sql;
    const updateLineNumbers = () => {
      const count = Math.max(1, (textarea.value || "").split("\\n").length);
      lineNums.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\\n");
    };
    updateLineNumbers();
    textarea.addEventListener("input", () => {
      q.sql = textarea.value;
      updateLineNumbers();
    });
    textarea.addEventListener("scroll", () => { lineNums.scrollTop = textarea.scrollTop; });
    textarea.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        runQuery();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveQuery();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.slice(0, start) + "  " + textarea.value.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        q.sql = textarea.value;
        updateLineNumbers();
      }
    });

    editorCard.appendChild(el("div", { class: "sql-editor-wrap" }, lineNums, textarea));

    const currentParams = syncParameterDefs(q.sql, q.parameters);
    q.parameters = currentParams;

    editorCard.appendChild(
      el("div", { class: "editor-toolbar" },
        el("div", { class: "inline-row", style: "flex-wrap:wrap;" },
          currentParams.length === 0
            ? el("span", { class: "muted", style: "font-size:12px;", text: "Tip: Use {{ param }} placeholders for dynamic parameters." })
            : currentParams.map((p) =>
                el("div", { class: "param-field", style: "min-width:130px;" },
                  el("label", { text: \`\${p.label} (\${p.type})\` }),
                  renderParamInputControl(p, paramValues[p.name], (v) => { paramValues[p.name] = v; }),
                ),
              ),
        ),
        el("div", { class: "inline-row" },
          currentParams.length > 0
            ? el("button", { class: "btn btn-ghost btn-sm", type: "button", text: state.showParamDefs ? "Hide Param Config" : "Configure Params", onclick: () => { state.showParamDefs = !state.showParamDefs; render(); } })
            : null,
          el("input", {
            type: "text",
            placeholder: "Description...",
            style: "width:180px;",
            value: q.description || "",
            oninput: (e) => { q.description = e.target.value; },
          }),
        ),
      ),
    );

    if (state.showParamDefs && currentParams.length > 0) {
      const drawer = el("div", { class: "param-defs-drawer" });
      drawer.appendChild(
        el("div", { class: "param-def-row muted", style: "font-size:11px;font-weight:700;" },
          el("span", { text: "Name" }),
          el("span", { text: "Label" }),
          el("span", { text: "Type" }),
          el("span", { text: "Default" }),
          el("span", { text: "Enum options (comma)" }),
          el("span", { text: "Req" }),
        ),
      );
      for (const p of currentParams) {
        drawer.appendChild(
          el("div", { class: "param-def-row" },
            el("span", { class: "mono", text: p.name }),
            el("input", { type: "text", value: p.label, oninput: (e) => { p.label = e.target.value; } }),
            el("select", { onchange: (e) => { p.type = e.target.value; render(); } },
              ["text", "number", "date", "datetime", "enum"].map((t) => el("option", { value: t, text: t, selected: p.type === t })),
            ),
            el("input", { type: "text", value: p.defaultValue || "", oninput: (e) => { p.defaultValue = e.target.value; } }),
            el("input", {
              type: "text",
              disabled: p.type !== "enum",
              placeholder: "a, b, c",
              value: (p.options || []).join(", "),
              oninput: (e) => { p.options = e.target.value.split(",").map((s) => s.trim()).filter(Boolean); },
            }),
            el("input", { type: "checkbox", checked: p.required !== false, onchange: (e) => { p.required = e.target.checked; } }),
          ),
        );
      }
      editorCard.appendChild(drawer);
    }

    rightCol.appendChild(editorCard);

    if (runError) {
      rightCol.appendChild(
        el("div", { class: "error-banner" },
          el("div", { text: runError.message }),
          runError.hint ? el("div", { class: "error-hint", text: runError.hint }) : null,
        ),
      );
    }

    // Results & Visualizations card
    const resultsCard = el("div", { class: "results-card" });
    const vizList = q.visualizations?.length ? q.visualizations : [{ id: "viz_table_default", name: "Table", type: "table", options: {} }];
    q.visualizations = vizList;
    let activeViz = vizList.find((v) => v.id === state.activeVizId) || vizList[0];
    state.activeVizId = activeViz.id;

    const tabsList = el("div", { class: "tabs-list" });
    for (const v of vizList) {
      tabsList.appendChild(
        el("button", {
          class: "tab-btn" + (v.id === activeViz.id ? " active" : ""),
          type: "button",
          text: v.name,
          onclick: () => { state.activeVizId = v.id; render(); },
        }),
      );
    }
    tabsList.appendChild(
      el("button", {
        class: "tab-btn",
        type: "button",
        text: "+ Add Visualization",
        onclick: () => {
          const newViz = {
            id: "viz_" + Math.random().toString(16).slice(2, 10),
            name: "Chart " + vizList.length,
            type: "bar",
            options: {},
          };
          q.visualizations.push(newViz);
          state.activeVizId = newViz.id;
          state.showVizConfig = true;
          render();
        },
      }),
    );

    const meta = q.lastResult?.meta;
    const statsParts = [];
    if (meta) {
      statsParts.push(\`\${meta.rowCount ?? 0} rows\`);
      if (meta.elapsedMs !== undefined) statsParts.push(\`\${meta.elapsedMs} ms\`);
      const bp = formatBytes(meta.totalBytesProcessed ?? meta.bytesRead);
      if (bp) statsParts.push(bp + " scanned");
      if (meta.cacheHit) statsParts.push("cache hit");
      if (meta.truncated) statsParts.push("truncated");
    }

    resultsCard.appendChild(
      el("div", { class: "tabs-bar" },
        tabsList,
        el("div", { class: "stats-bar" },
          statsParts.length ? el("span", { text: statsParts.join(" · ") }) : null,
          el("button", { class: "btn btn-ghost btn-xs", type: "button", text: state.showVizConfig ? "Hide Chart Config" : "Chart Config", onclick: () => { state.showVizConfig = !state.showVizConfig; render(); } }),
          q.lastResult ? el("button", { class: "btn btn-xs", type: "button", text: "CSV", onclick: () => downloadBlob((q.name || "query").replace(/\\W+/g, "-") + ".csv", resultToCsv(q.lastResult), "text/csv") }) : null,
          q.lastResult ? el("button", { class: "btn btn-xs", type: "button", text: "JSON", onclick: () => downloadBlob((q.name || "query").replace(/\\W+/g, "-") + ".json", JSON.stringify(q.lastResult.rows, null, 2), "application/json") }) : null,
        ),
      ),
    );

    if (state.showVizConfig) {
      const cols = (q.lastResult?.columns || []).map((c) => c.name);
      const opts = activeViz.options || (activeViz.options = {});
      const cfg = el("div", { class: "viz-config-bar" });
      cfg.appendChild(el("div", { class: "param-field", style: "min-width:120px;" }, el("label", { text: "Name" }), el("input", { type: "text", value: activeViz.name, oninput: (e) => { activeViz.name = e.target.value; } })));
      cfg.appendChild(el("div", { class: "param-field", style: "min-width:120px;" }, el("label", { text: "Type" }), el("select", { onchange: (e) => { activeViz.type = e.target.value; render(); } }, ["table", "counter", "bar", "line", "area", "pie"].map((t) => el("option", { value: t, text: t, selected: activeViz.type === t })))));

      if (activeViz.type === "counter") {
        cfg.appendChild(el("div", { class: "param-field", style: "min-width:120px;" }, el("label", { text: "Value Column" }), el("select", { onchange: (e) => { opts.valueColumn = e.target.value; render(); } }, el("option", { value: "", text: "(auto)" }), cols.map((c) => el("option", { value: c, text: c, selected: opts.valueColumn === c })))));
        cfg.appendChild(el("div", { class: "param-field", style: "min-width:100px;" }, el("label", { text: "Mode" }), el("select", { onchange: (e) => { opts.counterMode = e.target.value; render(); } }, ["first", "last", "sum", "avg", "count"].map((m) => el("option", { value: m, text: m, selected: (opts.counterMode || "first") === m })))));
        cfg.appendChild(el("div", { class: "param-field", style: "min-width:80px;" }, el("label", { text: "Prefix" }), el("input", { type: "text", value: opts.prefix || "", oninput: (e) => { opts.prefix = e.target.value; renderViz(); } })));
        cfg.appendChild(el("div", { class: "param-field", style: "min-width:80px;" }, el("label", { text: "Suffix" }), el("input", { type: "text", value: opts.suffix || "", oninput: (e) => { opts.suffix = e.target.value; renderViz(); } })));
      } else if (activeViz.type !== "table") {
        cfg.appendChild(el("div", { class: "param-field", style: "min-width:120px;" }, el("label", { text: "X / Category" }), el("select", { onchange: (e) => { opts.xColumn = e.target.value; renderViz(); } }, el("option", { value: "", text: "(auto)" }), cols.map((c) => el("option", { value: c, text: c, selected: opts.xColumn === c })))));
        cfg.appendChild(el("div", { class: "param-field", style: "min-width:120px;" }, el("label", { text: "Y / Value" }), el("select", { onchange: (e) => { opts.yColumns = e.target.value ? [e.target.value] : []; renderViz(); } }, el("option", { value: "", text: "(auto)" }), cols.map((c) => el("option", { value: c, text: c, selected: opts.yColumns?.[0] === c })))));
        if (activeViz.type === "bar" || activeViz.type === "line" || activeViz.type === "area") {
          cfg.appendChild(el("div", { class: "param-field", style: "min-width:120px;" }, el("label", { text: "Group By" }), el("select", { onchange: (e) => { opts.groupColumn = e.target.value; renderViz(); } }, el("option", { value: "", text: "(none)" }), cols.map((c) => el("option", { value: c, text: c, selected: opts.groupColumn === c })))));
        }
        if (activeViz.type === "bar") {
          cfg.appendChild(el("div", { class: "param-field", style: "min-width:100px;" }, el("label", { text: "Sort" }), el("select", { onchange: (e) => { opts.sortOrder = e.target.value; renderViz(); } }, ["none", "desc", "asc"].map((s) => el("option", { value: s, text: s, selected: (opts.sortOrder || "none") === s })))));
        }
      }

      if (vizList.length > 1) {
        cfg.appendChild(
          el("button", {
            class: "btn btn-danger btn-sm",
            type: "button",
            text: "Delete Viz",
            onclick: () => {
              q.visualizations = q.visualizations.filter((v) => v.id !== activeViz.id);
              state.activeVizId = q.visualizations[0].id;
              render();
            },
          }),
        );
      }
      resultsCard.appendChild(cfg);
    }

    const canvas = el("div", { class: "viz-canvas" });
    const renderViz = () => renderVisualization(canvas, activeViz, q.lastResult, { compact: false });
    renderViz();
    resultsCard.appendChild(canvas);
    rightCol.appendChild(resultsCard);

    layout.appendChild(schemaPanel);
    layout.appendChild(rightCol);
    main.appendChild(layout);
  };

  render();
}

async function renderCurrentView() {
  renderTopbar();
  const main = document.getElementById("main");
  if (state.route.view === "dashboards") return renderDashboardsList(main);
  if (state.route.view === "dashboard") return renderDashboardView(main, state.route.id);
  if (state.route.view === "queries") return renderQueriesList(main);
  if (state.route.view === "query") return renderQueryEditor(main, state.route.id);
}

async function boot() {
  applyTheme();
  document.getElementById("btn-theme").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
  });
  document.getElementById("btn-new-query").addEventListener("click", () => navigate("/queries/new"));
  document.getElementById("btn-new-dashboard").addEventListener("click", openNewDashboardModal);
  document.getElementById("btn-import-export").addEventListener("click", openBackupModal);

  document.addEventListener("click", (e) => {
    const link = e.target.closest("a[data-nav]");
    if (!link) return;
    const href = link.getAttribute("href");
    if (href && href.startsWith("/")) {
      e.preventDefault();
      navigate(href);
    }
  });
  window.addEventListener("popstate", () => {
    state.route = parseRoute(window.location.pathname);
    renderCurrentView();
  });

  try {
    state.me = await api("/api/me");
  } catch (err) {
    document.getElementById("main").innerHTML = "";
    document.getElementById("main").appendChild(
      el("div", { class: "error-banner" },
        el("strong", { text: "Authentication required: " }),
        err.message,
      ),
    );
    return;
  }

  state.route = parseRoute(window.location.pathname);
  renderCurrentView();
}

boot();
`;
