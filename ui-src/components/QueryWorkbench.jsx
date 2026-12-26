import { useEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  Dialog,
  Flex,
  IconButton,
  Select,
  Tabs,
  Text,
  TextField,
  Tooltip,
} from "@radix-ui/themes";
import {
  AlertCircle,
  Download,
  LayoutGrid,
  Play,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  api,
  downloadBlob,
  formatBytes,
  resultToCsv,
  syncParameterDefs,
} from "../api.js";
import { ChartRenderer } from "./ChartRenderer.jsx";
import { ParamInput } from "./ParamInput.jsx";
import { SchemaExplorer } from "./SchemaExplorer.jsx";
import { SqlEditor } from "./SqlEditor.jsx";

const DEMO_WIF_ERROR = {
  message:
    "gcp_identity_provider_invalid: projects/123456789012/locations/global/workloadIdentityPools/workers/providers/cloudflare doesn't exist or is disabled. STS said invalid_target: The target service indicated by the \"audience\" parameters is invalid. This might either be because the pool or provider is disabled or deleted or because it doesn't exist.",
  hint: "Check workload_identity_provider in wrangler.jsonc (must use the numeric GCP project number).",
};

export function QueryWorkbench({ id, me, theme, searchParams, onNavigate, onNewDashboard, toast }) {
  const editorRef = useRef(null);
  const [query, setQuery] = useState(null);
  const [loadingQuery, setLoadingQuery] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [paramValues, setParamValues] = useState({});
  const [activeVizId, setActiveVizId] = useState("viz_table_default");
  const [showVizConfig, setShowVizConfig] = useState(false);
  const [paramDialogOpen, setParamDialogOpen] = useState(false);
  const [addDashDialogOpen, setAddDashDialogOpen] = useState(false);

  const [schemaCache, setSchemaCache] = useState({});
  const [errorsByDs, setErrorsByDs] = useState({});
  const [loadingSchema, setLoadingSchema] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [expandedDatasets, setExpandedDatasets] = useState({});

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState(null);
  const [saving, setSaving] = useState(false);

  const [dashboards, setDashboards] = useState([]);
  const [targetDashId, setTargetDashId] = useState("");
  const [widgetSpan, setWidgetSpan] = useState("6");
  const [widgetHeight, setWidgetHeight] = useState("normal");

  // Load initial query (saved or new).
  useEffect(() => {
    let active = true;
    setLoadingQuery(true);
    setLoadError(null);
    setRunError(null);

    const dsOverride = searchParams.get("ds");
    const vizOverride = searchParams.get("viz");
    const demoError = searchParams.get("demoError");

    const init = async () => {
      try {
        let q;
        if (id) {
          const data = await api(`/api/queries/${encodeURIComponent(id)}`);
          q = data.query;
        } else {
          const allowed = ["bigquery", "cloudflare_sql", "cloudflare_log_explorer"];
          const defaultDs = allowed.includes(dsOverride)
            ? dsOverride
            : me?.datasources?.bigquery?.enabled
              ? "bigquery"
              : "cloudflare_sql";
          q = {
            id: null,
            name: "Untitled Query",
            description: "",
            datasource: defaultDs,
            datasourceOptions: {},
            sql:
              defaultDs === "bigquery"
                ? "SELECT 1 AS ok, CURRENT_TIMESTAMP() AS checked_at"
                : "SELECT\n  edgeResponseStatus AS status,\n  COUNT(*) AS requests\nFROM events.httpRequests\nWHERE timestamp >= NOW() - INTERVAL '24' HOUR\nGROUP BY edgeResponseStatus\nORDER BY requests DESC\nLIMIT {{ limit }}",
            parameters:
              defaultDs === "bigquery"
                ? []
                : [{ name: "limit", label: "Limit", type: "number", defaultValue: "10", required: true }],
            visualizations: [{ id: "viz_table_default", name: "Table", type: "table", options: {} }],
            lastResult: null,
          };
        }
        if (!active) return;
        setQuery(q);
        setActiveVizId(
          vizOverride && (q.visualizations || []).some((v) => v.id === vizOverride)
            ? vizOverride
            : q.visualizations?.[0]?.id || "viz_table_default",
        );
        const pv = {};
        for (const p of q.parameters || []) {
          pv[p.name] = p.defaultValue || (p.type === "enum" ? p.options?.[0] || "" : "");
        }
        setParamValues(pv);
        if (demoError === "wif") {
          setErrorsByDs((prev) => ({ ...prev, bigquery: DEMO_WIF_ERROR }));
        }
      } catch (err) {
        if (!active) return;
        setLoadError(err.message);
      } finally {
        if (active) setLoadingQuery(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [id]);

  // Fetch schema strictly scoped to the active datasource.
  const loadSchema = async (targetDs, opts = {}, force = false) => {
    const dsKey = targetDs === "bigquery" ? "bigquery" : "cloudflare";
    const cacheKey = `${dsKey}:${opts?.projectId || ""}`;
    if (!force && schemaCache[cacheKey]) {
      return schemaCache[cacheKey];
    }
    setLoadingSchema(true);
    try {
      const qs =
        dsKey === "bigquery" && opts?.projectId ? `?projectId=${encodeURIComponent(opts.projectId)}` : "";
      const res = await api(`/api/datasources/${dsKey}/schema${qs}`);
      setSchemaCache((prev) => ({ ...prev, [cacheKey]: res }));
      setErrorsByDs((prev) => {
        if (searchParams.get("demoError") === "wif" && targetDs === "bigquery" && !force) return prev;
        if (!prev[targetDs]) return prev;
        const next = { ...prev };
        delete next[targetDs];
        return next;
      });
      if (searchParams.get("expand") === "all" && Array.isArray(res?.datasets)) {
        const exp = {};
        res.datasets.forEach((d) => {
          exp[d.id || d.name] = true;
        });
        setExpandedDatasets(exp);
      }
      return res;
    } catch (err) {
      setErrorsByDs((prev) => ({
        ...prev,
        [targetDs]: { message: err.message, hint: err.hint },
      }));
      return null;
    } finally {
      setLoadingSchema(false);
    }
  };

  useEffect(() => {
    if (!query?.datasource) return;
    loadSchema(query.datasource, query.datasourceOptions, false);
  }, [query?.datasource]);

  const handleDatasourceChange = (newDs) => {
    setRunError(null);
    setQuery((prev) => ({ ...prev, datasource: newDs }));
  };

  const handleToggleDataset = async (ds) => {
    const dsKey = ds.id || ds.name;
    const nextOpen = !expandedDatasets[dsKey];
    setExpandedDatasets((prev) => ({ ...prev, [dsKey]: nextOpen }));

    if (nextOpen && query.datasource === "bigquery" && !ds.tables && activeSchema?.enabled) {
      try {
        const qs = `dataset=${encodeURIComponent(ds.id)}${activeSchema.projectId ? `&projectId=${encodeURIComponent(activeSchema.projectId)}` : ""}`;
        const tRes = await api(`/api/datasources/bigquery/schema?${qs}`);
        const cacheKey = `bigquery:${query.datasourceOptions?.projectId || ""}`;
        setSchemaCache((prev) => {
          const cur = prev[cacheKey];
          if (!cur) return prev;
          return {
            ...prev,
            [cacheKey]: {
              ...cur,
              datasets: cur.datasets.map((item) =>
                (item.id || item.name) === dsKey ? { ...item, tables: tRes.tables || [] } : item,
              ),
            },
          };
        });
      } catch (err) {
        toast(err.message, "err");
      }
    }
  };

  const handleRun = async () => {
    if (!query || running) return;
    const syncedParams = syncParameterDefs(query.sql, query.parameters);
    setQuery((prev) => ({ ...prev, parameters: syncedParams }));
    setRunning(true);
    setRunError(null);
    try {
      const res = await api("/api/query/execute", {
        method: "POST",
        body: {
          datasource: query.datasource,
          datasourceOptions: query.datasourceOptions,
          sql: query.sql,
          parameters: syncedParams,
          parameterValues: paramValues,
          queryId: query.id,
          persistResult: Boolean(query.id),
        },
      });
      setQuery((prev) => ({
        ...prev,
        lastResult: res.result,
        lastRunAt: new Date().toISOString(),
      }));
    } catch (err) {
      setRunError({ message: err.message, hint: err.hint });
    } finally {
      setRunning(false);
    }
  };

  const handleSave = async () => {
    if (!query || saving) return;
    const name = (query.name || "").trim();
    if (!name) {
      toast("Query name is required", "err");
      return;
    }
    const syncedParams = syncParameterDefs(query.sql, query.parameters);
    setSaving(true);
    try {
      if (query.id) {
        const data = await api(`/api/queries/${encodeURIComponent(query.id)}`, {
          method: "PUT",
          body: {
            name,
            description: query.description,
            datasource: query.datasource,
            datasourceOptions: query.datasourceOptions,
            sql: query.sql,
            parameters: syncedParams,
            visualizations: query.visualizations,
          },
        });
        setQuery((prev) => ({
          ...data.query,
          lastResult: prev.lastResult ?? data.query.lastResult,
        }));
        toast("Query saved");
      } else {
        const data = await api("/api/queries", {
          method: "POST",
          body: {
            name,
            description: query.description,
            datasource: query.datasource,
            datasourceOptions: query.datasourceOptions,
            sql: query.sql,
            parameters: syncedParams,
            visualizations: query.visualizations,
            lastResult: query.lastResult,
          },
        });
        setQuery(data.query);
        window.history.replaceState({}, "", `/queries/${encodeURIComponent(data.query.id)}`);
        toast("Query created");
      }
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (!query || testingConnection) return;
    setTestingConnection(true);
    setErrorsByDs((prev) => {
      const next = { ...prev };
      delete next[query.datasource];
      return next;
    });
    try {
      const testSql =
        query.datasource === "bigquery"
          ? "SELECT 1 AS ok, CURRENT_TIMESTAMP() AS checked_at"
          : "SELECT edgeResponseStatus AS status, COUNT(*) AS requests FROM events.httpRequests WHERE timestamp >= NOW() - INTERVAL '1' HOUR GROUP BY edgeResponseStatus LIMIT 5";
      const res = await api("/api/query/execute", {
        method: "POST",
        body: {
          datasource: query.datasource,
          datasourceOptions: query.datasourceOptions,
          sql: testSql,
          parameters: [],
          parameterValues: {},
        },
      });
      toast(`Connected (${res.result.meta.elapsedMs} ms, ${res.result.meta.rowCount} rows)`);
    } catch (err) {
      setErrorsByDs((prev) => ({
        ...prev,
        [query.datasource]: { message: err.message, hint: err.hint },
      }));
    } finally {
      setTestingConnection(false);
    }
  };

  const handleOpenAddToDashboard = async () => {
    try {
      const data = await api("/api/dashboards");
      const list = data.dashboards || [];
      if (list.length === 0) {
        toast("Create a dashboard first", "err");
        onNewDashboard?.();
        return;
      }
      setDashboards(list);
      setTargetDashId(list[0].id);
      const activeViz = (query.visualizations || []).find((v) => v.id === activeVizId);
      setWidgetSpan(activeViz?.type === "counter" ? "4" : "6");
      setWidgetHeight(activeViz?.type === "counter" ? "compact" : "normal");
      setAddDashDialogOpen(true);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  if (loadingQuery) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: "calc(100vh - 48px)" }}>
        <Text size="2" color="gray">Loading workbench...</Text>
      </Flex>
    );
  }

  if (loadError || !query) {
    return (
      <div className="canvas-page">
        <Callout.Root color="red" variant="surface">
          <Callout.Icon><AlertCircle size={16} /></Callout.Icon>
          <Callout.Text>{loadError || "Query not found."}</Callout.Text>
        </Callout.Root>
      </div>
    );
  }

  const dsKey = query.datasource === "bigquery" ? "bigquery" : "cloudflare";
  const cacheKey = `${dsKey}:${query.datasourceOptions?.projectId || ""}`;
  const activeSchema = schemaCache[cacheKey] || null;
  const activeSchemaError = errorsByDs[query.datasource] || null;

  const currentParams = syncParameterDefs(query.sql, query.parameters);
  const vizList = query.visualizations?.length
    ? query.visualizations
    : [{ id: "viz_table_default", name: "Table", type: "table", options: {} }];
  const activeViz = vizList.find((v) => v.id === activeVizId) || vizList[0];
  const resultCols = (query.lastResult?.columns || []).map((c) => c.name);
  const meta = query.lastResult?.meta;
  const bytesScanned = formatBytes(meta?.totalBytesProcessed ?? meta?.bytesRead);

  const updateActiveViz = (patch) => {
    setQuery((prev) => ({
      ...prev,
      visualizations: (prev.visualizations || []).map((v) =>
        v.id === activeViz.id ? { ...v, ...patch } : v,
      ),
    }));
  };

  const updateActiveVizOpts = (optPatch) => {
    updateActiveViz({ options: { ...(activeViz.options || {}), ...optPatch } });
  };

  return (
    <div className="workbench-shell">
      <SchemaExplorer
        datasource={query.datasource}
        datasourceOptions={query.datasourceOptions}
        me={me}
        schemaData={activeSchema}
        schemaError={activeSchemaError}
        expandedDatasets={expandedDatasets}
        loadingSchema={loadingSchema}
        testingConnection={testingConnection}
        onDatasourceChange={handleDatasourceChange}
        onOptionsChange={(opts) => setQuery((prev) => ({ ...prev, datasourceOptions: opts }))}
        onToggleDataset={handleToggleDataset}
        onInsertSnippet={(snippet) => editorRef.current?.insertAtCursor(snippet)}
        onLoadTemplate={(tpl) => {
          const nextDs = tpl.datasource || query.datasource;
          const nextParams = syncParameterDefs(tpl.sql, tpl.parameters || []);
          setQuery((prev) => ({
            ...prev,
            datasource: nextDs,
            sql: tpl.sql,
            parameters: nextParams,
          }));
          const pv = { ...paramValues };
          for (const p of nextParams) pv[p.name] = p.defaultValue || "";
          setParamValues(pv);
        }}
        onTestConnection={handleTestConnection}
        onReloadSchema={() => loadSchema(query.datasource, query.datasourceOptions, true)}
        onDismissError={() =>
          setErrorsByDs((prev) => {
            const next = { ...prev };
            delete next[query.datasource];
            return next;
          })
        }
      />

      <main className="workbench-main">
        {/* Workbench Header */}
        <div className="workbench-header">
          <div className="workbench-title-group">
            <input
              type="text"
              className="workbench-title-input"
              value={query.name}
              placeholder="Query name..."
              aria-label="Query name"
              onChange={(e) => setQuery((prev) => ({ ...prev, name: e.target.value }))}
            />
            <input
              type="text"
              className="workbench-desc-input"
              value={query.description || ""}
              placeholder="Add description..."
              aria-label="Query description"
              onChange={(e) => setQuery((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>
          <Flex align="center" gap="2" wrap="wrap" style={{ flexShrink: 0 }}>
            <Button
              size="1"
              variant="surface"
              color="gray"
              onClick={handleSave}
              disabled={saving}
              style={{ cursor: "pointer" }}
            >
              <Save size={13} strokeWidth={1.75} />
              {saving ? "Saving..." : "Save"}
            </Button>
            {query.id ? (
              <Button
                size="1"
                variant="surface"
                color="gray"
                onClick={handleOpenAddToDashboard}
                style={{ cursor: "pointer" }}
              >
                <LayoutGrid size={13} strokeWidth={1.75} />
                Add to Dashboard
              </Button>
            ) : null}
            <Button
              size="1"
              variant="solid"
              onClick={handleRun}
              disabled={running}
              style={{ cursor: "pointer" }}
            >
              <Play size={13} strokeWidth={2} />
              {running ? "Running..." : "Run ⌘↵"}
            </Button>
          </Flex>
        </div>

        {/* CodeMirror SQL Editor + Parameter Strip */}
        <section className="workbench-editor-pane">
          <SqlEditor
            value={query.sql}
            theme={theme}
            onChange={(val) => setQuery((prev) => ({ ...prev, sql: val }))}
            onRun={handleRun}
            onSave={handleSave}
            editorRef={editorRef}
          />

          <div className="workbench-params-bar">
            <Flex align="end" gap="3" wrap="wrap" style={{ minWidth: 0 }}>
              {currentParams.length === 0 ? (
                <Text size="1" color="gray">
                  Use <code className="mono">{"{{ param }}"}</code> placeholders for dynamic parameters.
                </Text>
              ) : (
                currentParams.map((p) => (
                  <Flex key={p.name} direction="column" gap="1">
                    <Text size="1" color="gray" weight="medium">
                      {p.label} <Text color="gray" size="1">({p.type})</Text>
                    </Text>
                    <ParamInput
                      def={p}
                      value={paramValues[p.name]}
                      onChange={(val) => setParamValues((prev) => ({ ...prev, [p.name]: val }))}
                      width={148}
                    />
                  </Flex>
                ))
              )}
            </Flex>

            {currentParams.length > 0 ? (
              <Button
                size="1"
                variant="ghost"
                color="gray"
                onClick={() => setParamDialogOpen(true)}
                style={{ cursor: "pointer" }}
              >
                <SlidersHorizontal size={12} />
                Configure Params
              </Button>
            ) : null}
          </div>
        </section>

        {/* Execution Error */}
        {runError ? (
          <div style={{ padding: "12px 16px 0" }}>
            <Callout.Root color="red" variant="surface" size="1">
              <Callout.Icon><AlertCircle size={14} /></Callout.Icon>
              <Callout.Text className="wrap-anywhere">
                <div>{runError.message}</div>
                {runError.hint ? <Text size="1" color="gray">{runError.hint}</Text> : null}
              </Callout.Text>
            </Callout.Root>
          </div>
        ) : null}

        {/* Results & Visualizations Pane */}
        <section className="workbench-results-pane">
          <Tabs.Root value={activeViz.id} onValueChange={setActiveVizId} style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
            <div className="results-toolbar">
              <Flex align="center" gap="3" style={{ minWidth: 0, flex: "1 1 auto" }}>
                <Tabs.List size="2" style={{ overflowX: "auto", overflowY: "hidden", minWidth: 0 }}>
                  {vizList.map((v) => (
                    <Tabs.Trigger key={v.id} value={v.id} style={{ cursor: "pointer", flexShrink: 0 }}>
                      {v.name}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
                <Button
                  size="1"
                  variant="ghost"
                  color="gray"
                  style={{ cursor: "pointer", flexShrink: 0, marginRight: 4 }}
                  onClick={() => {
                    const newViz = {
                      id: `viz_${Math.random().toString(16).slice(2, 10)}`,
                      name: `Chart ${vizList.length}`,
                      type: "bar",
                      options: {},
                    };
                    setQuery((prev) => ({ ...prev, visualizations: [...(prev.visualizations || vizList), newViz] }));
                    setActiveVizId(newViz.id);
                    setShowVizConfig(true);
                  }}
                >
                  <Plus size={12} />
                  Add Visualization
                </Button>
              </Flex>

              <Flex align="center" gap="2" py="2" wrap="wrap">
                {meta ? (
                  <Flex align="center" gap="1">
                    <Badge size="1" color="gray" variant="soft" className="tabular">
                      {meta.rowCount ?? 0} rows
                    </Badge>
                    <Badge size="1" color="gray" variant="soft" className="tabular">
                      {meta.elapsedMs ?? 0} ms
                    </Badge>
                    {bytesScanned ? (
                      <Badge size="1" color="gray" variant="soft" className="tabular">
                        {bytesScanned}
                      </Badge>
                    ) : null}
                    {meta.cacheHit ? (
                      <Badge size="1" color="green" variant="soft">cache hit</Badge>
                    ) : null}
                  </Flex>
                ) : null}
                <Button
                  size="1"
                  variant={showVizConfig ? "soft" : "ghost"}
                  color={showVizConfig ? "orange" : "gray"}
                  onClick={() => setShowVizConfig((s) => !s)}
                  style={{ cursor: "pointer" }}
                >
                  <SlidersHorizontal size={12} />
                  Chart Config
                </Button>
                {query.lastResult ? (
                  <>
                    <Tooltip content="Export CSV">
                      <Button
                        size="1"
                        variant="surface"
                        color="gray"
                        onClick={() =>
                          downloadBlob(`${(query.name || "query").replace(/\W+/g, "-")}.csv`, resultToCsv(query.lastResult), "text/csv")
                        }
                        style={{ cursor: "pointer" }}
                      >
                        <Download size={12} />
                        CSV
                      </Button>
                    </Tooltip>
                    <Tooltip content="Export JSON">
                      <Button
                        size="1"
                        variant="surface"
                        color="gray"
                        onClick={() =>
                          downloadBlob(
                            `${(query.name || "query").replace(/\W+/g, "-")}.json`,
                            JSON.stringify(query.lastResult.rows, null, 2),
                            "application/json",
                          )
                        }
                        style={{ cursor: "pointer" }}
                      >
                        JSON
                      </Button>
                    </Tooltip>
                  </>
                ) : null}
              </Flex>
            </div>

            {showVizConfig ? (
              <div className="viz-config-strip">
                <Flex direction="column" gap="1">
                  <Text size="1" color="gray" weight="medium">Name</Text>
                  <TextField.Root
                    size="1"
                    value={activeViz.name}
                    onChange={(e) => updateActiveViz({ name: e.target.value })}
                    style={{ width: 140 }}
                  />
                </Flex>
                <Flex direction="column" gap="1">
                  <Text size="1" color="gray" weight="medium">Type</Text>
                  <Select.Root
                    size="1"
                    value={activeViz.type}
                    onValueChange={(val) => updateActiveViz({ type: val })}
                  >
                    <Select.Trigger style={{ width: 120, cursor: "pointer" }} />
                    <Select.Content position="popper">
                      {["table", "counter", "bar", "line", "area", "pie"].map((t) => (
                        <Select.Item key={t} value={t}>{t}</Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </Flex>

                {activeViz.type === "counter" ? (
                  <>
                    <Flex direction="column" gap="1">
                      <Text size="1" color="gray" weight="medium">Value Column</Text>
                      <Select.Root
                        size="1"
                        value={activeViz.options?.valueColumn || "__auto__"}
                        onValueChange={(val) => updateActiveVizOpts({ valueColumn: val === "__auto__" ? "" : val })}
                      >
                        <Select.Trigger style={{ width: 140, cursor: "pointer" }} />
                        <Select.Content position="popper">
                          <Select.Item value="__auto__">(auto)</Select.Item>
                          {resultCols.map((c) => <Select.Item key={c} value={c}>{c}</Select.Item>)}
                        </Select.Content>
                      </Select.Root>
                    </Flex>
                    <Flex direction="column" gap="1">
                      <Text size="1" color="gray" weight="medium">Mode</Text>
                      <Select.Root
                        size="1"
                        value={activeViz.options?.counterMode || "first"}
                        onValueChange={(val) => updateActiveVizOpts({ counterMode: val })}
                      >
                        <Select.Trigger style={{ width: 100, cursor: "pointer" }} />
                        <Select.Content position="popper">
                          {["first", "last", "sum", "avg", "count"].map((m) => <Select.Item key={m} value={m}>{m}</Select.Item>)}
                        </Select.Content>
                      </Select.Root>
                    </Flex>
                    <Flex direction="column" gap="1">
                      <Text size="1" color="gray" weight="medium">Prefix</Text>
                      <TextField.Root
                        size="1"
                        value={activeViz.options?.prefix || ""}
                        onChange={(e) => updateActiveVizOpts({ prefix: e.target.value })}
                        style={{ width: 72 }}
                      />
                    </Flex>
                    <Flex direction="column" gap="1">
                      <Text size="1" color="gray" weight="medium">Suffix</Text>
                      <TextField.Root
                        size="1"
                        value={activeViz.options?.suffix || ""}
                        onChange={(e) => updateActiveVizOpts({ suffix: e.target.value })}
                        style={{ width: 72 }}
                      />
                    </Flex>
                  </>
                ) : activeViz.type !== "table" ? (
                  <>
                    <Flex direction="column" gap="1">
                      <Text size="1" color="gray" weight="medium">X / Category</Text>
                      <Select.Root
                        size="1"
                        value={activeViz.options?.xColumn || "__auto__"}
                        onValueChange={(val) => updateActiveVizOpts({ xColumn: val === "__auto__" ? "" : val })}
                      >
                        <Select.Trigger style={{ width: 140, cursor: "pointer" }} />
                        <Select.Content position="popper">
                          <Select.Item value="__auto__">(auto)</Select.Item>
                          {resultCols.map((c) => <Select.Item key={c} value={c}>{c}</Select.Item>)}
                        </Select.Content>
                      </Select.Root>
                    </Flex>
                    <Flex direction="column" gap="1">
                      <Text size="1" color="gray" weight="medium">Y / Value</Text>
                      <Select.Root
                        size="1"
                        value={activeViz.options?.yColumns?.[0] || "__auto__"}
                        onValueChange={(val) => updateActiveVizOpts({ yColumns: val === "__auto__" ? [] : [val] })}
                      >
                        <Select.Trigger style={{ width: 140, cursor: "pointer" }} />
                        <Select.Content position="popper">
                          <Select.Item value="__auto__">(auto)</Select.Item>
                          {resultCols.map((c) => <Select.Item key={c} value={c}>{c}</Select.Item>)}
                        </Select.Content>
                      </Select.Root>
                    </Flex>
                    {activeViz.type !== "pie" ? (
                      <Flex direction="column" gap="1">
                        <Text size="1" color="gray" weight="medium">Group By</Text>
                        <Select.Root
                          size="1"
                          value={activeViz.options?.groupColumn || "__none__"}
                          onValueChange={(val) => updateActiveVizOpts({ groupColumn: val === "__none__" ? "" : val })}
                        >
                          <Select.Trigger style={{ width: 130, cursor: "pointer" }} />
                          <Select.Content position="popper">
                            <Select.Item value="__none__">(none)</Select.Item>
                            {resultCols.map((c) => <Select.Item key={c} value={c}>{c}</Select.Item>)}
                          </Select.Content>
                        </Select.Root>
                      </Flex>
                    ) : null}
                    {activeViz.type === "bar" ? (
                      <Flex direction="column" gap="1">
                        <Text size="1" color="gray" weight="medium">Sort</Text>
                        <Select.Root
                          size="1"
                          value={activeViz.options?.sortOrder || "none"}
                          onValueChange={(val) => updateActiveVizOpts({ sortOrder: val })}
                        >
                          <Select.Trigger style={{ width: 96, cursor: "pointer" }} />
                          <Select.Content position="popper">
                            {["none", "desc", "asc"].map((s) => <Select.Item key={s} value={s}>{s}</Select.Item>)}
                          </Select.Content>
                        </Select.Root>
                      </Flex>
                    ) : null}
                  </>
                ) : null}

                {vizList.length > 1 ? (
                  <Button
                    size="1"
                    color="red"
                    variant="soft"
                    style={{ cursor: "pointer", marginLeft: "auto" }}
                    onClick={() => {
                      const next = vizList.filter((v) => v.id !== activeViz.id);
                      setQuery((prev) => ({ ...prev, visualizations: next }));
                      setActiveVizId(next[0].id);
                    }}
                  >
                    <Trash2 size={12} />
                    Delete Viz
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="results-body">
              <ChartRenderer viz={activeViz} result={query.lastResult} compact={false} />
            </div>
          </Tabs.Root>
        </section>
      </main>

      {/* Parameter Settings Dialog */}
      <Dialog.Root open={paramDialogOpen} onOpenChange={setParamDialogOpen}>
        <Dialog.Content maxWidth="640px">
          <Dialog.Title>Configure Parameters</Dialog.Title>
          <Dialog.Description size="2" color="gray" mb="4">
            Define parameter types, defaults, and allowed enum values. Parameters bind safely as typed query parameters.
          </Dialog.Description>
          <Flex direction="column" gap="3">
            {currentParams.map((p) => (
              <Flex key={p.name} align="center" gap="2" wrap="wrap">
                <Text size="2" className="mono" style={{ width: 100 }}>{p.name}</Text>
                <TextField.Root
                  size="1"
                  placeholder="Label"
                  value={p.label}
                  style={{ width: 120 }}
                  onChange={(e) => {
                    const next = currentParams.map((item) => item.name === p.name ? { ...item, label: e.target.value } : item);
                    setQuery((prev) => ({ ...prev, parameters: next }));
                  }}
                />
                <Select.Root
                  size="1"
                  value={p.type}
                  onValueChange={(val) => {
                    const next = currentParams.map((item) => item.name === p.name ? { ...item, type: val } : item);
                    setQuery((prev) => ({ ...prev, parameters: next }));
                  }}
                >
                  <Select.Trigger style={{ width: 100, cursor: "pointer" }} />
                  <Select.Content position="popper">
                    {["text", "number", "date", "datetime", "enum"].map((t) => (
                      <Select.Item key={t} value={t}>{t}</Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
                <TextField.Root
                  size="1"
                  placeholder="Default"
                  value={p.defaultValue || ""}
                  style={{ flex: 1, minWidth: 90 }}
                  onChange={(e) => {
                    const next = currentParams.map((item) => item.name === p.name ? { ...item, defaultValue: e.target.value } : item);
                    setQuery((prev) => ({ ...prev, parameters: next }));
                  }}
                />
                {p.type === "enum" ? (
                  <TextField.Root
                    size="1"
                    placeholder="opt1, opt2"
                    value={(p.options || []).join(", ")}
                    style={{ flex: 1, minWidth: 110 }}
                    onChange={(e) => {
                      const opts = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
                      const next = currentParams.map((item) => item.name === p.name ? { ...item, options: opts } : item);
                      setQuery((prev) => ({ ...prev, parameters: next }));
                    }}
                  />
                ) : null}
                <Flex align="center" gap="1">
                  <Checkbox
                    size="1"
                    checked={p.required !== false}
                    onCheckedChange={(checked) => {
                      const next = currentParams.map((item) => item.name === p.name ? { ...item, required: Boolean(checked) } : item);
                      setQuery((prev) => ({ ...prev, parameters: next }));
                    }}
                  />
                  <Text size="1" color="gray">Req</Text>
                </Flex>
              </Flex>
            ))}
          </Flex>
          <Flex justify="end" mt="4">
            <Dialog.Close>
              <Button style={{ cursor: "pointer" }}>Done</Button>
            </Dialog.Close>
          </Flex>
        </Dialog.Content>
      </Dialog.Root>

      {/* Add to Dashboard Dialog */}
      <Dialog.Root open={addDashDialogOpen} onOpenChange={setAddDashDialogOpen}>
        <Dialog.Content maxWidth="440px">
          <Dialog.Title>Add Visualization to Dashboard</Dialog.Title>
          <Dialog.Description size="2" color="gray" mb="4">
            {query.name} — {activeViz.name} ({activeViz.type})
          </Dialog.Description>
          <Flex direction="column" gap="3">
            <Flex direction="column" gap="1">
              <Text size="2" weight="medium">Dashboard</Text>
              <Select.Root value={targetDashId} onValueChange={setTargetDashId}>
                <Select.Trigger style={{ width: "100%", cursor: "pointer" }} />
                <Select.Content position="popper">
                  {dashboards.map((d) => <Select.Item key={d.id} value={d.id}>{d.name}</Select.Item>)}
                </Select.Content>
              </Select.Root>
            </Flex>
            <Flex gap="3">
              <Flex direction="column" gap="1" style={{ flex: 1 }}>
                <Text size="2" weight="medium">Width</Text>
                <Select.Root value={widgetSpan} onValueChange={setWidgetSpan}>
                  <Select.Trigger style={{ width: "100%", cursor: "pointer" }} />
                  <Select.Content position="popper">
                    {["4", "6", "8", "12"].map((c) => <Select.Item key={c} value={c}>{c} / 12 cols</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </Flex>
              <Flex direction="column" gap="1" style={{ flex: 1 }}>
                <Text size="2" weight="medium">Height</Text>
                <Select.Root value={widgetHeight} onValueChange={setWidgetHeight}>
                  <Select.Trigger style={{ width: "100%", cursor: "pointer" }} />
                  <Select.Content position="popper">
                    {["compact", "normal", "tall"].map((h) => <Select.Item key={h} value={h}>{h}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </Flex>
            </Flex>
          </Flex>
          <Flex justify="end" gap="2" mt="4">
            <Dialog.Close>
              <Button variant="soft" color="gray" style={{ cursor: "pointer" }}>Cancel</Button>
            </Dialog.Close>
            <Button
              style={{ cursor: "pointer" }}
              onClick={async () => {
                try {
                  await api(`/api/dashboards/${encodeURIComponent(targetDashId)}/widgets`, {
                    method: "POST",
                    body: {
                      widgetType: "visualization",
                      queryId: query.id,
                      visualizationId: activeViz.id,
                      layout: { colSpan: Number(widgetSpan), height: widgetHeight },
                    },
                  });
                  setAddDashDialogOpen(false);
                  toast("Added to dashboard");
                } catch (err) {
                  toast(err.message, "err");
                }
              }}
            >
              Add Widget
            </Button>
          </Flex>
        </Dialog.Content>
      </Dialog.Root>
    </div>
  );
}
