import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Card,
  Dialog,
  Flex,
  Heading,
  IconButton,
  Select,
  Text,
  TextArea,
  TextField,
  Tooltip,
} from "@radix-ui/themes";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Code2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, DS_SHORT, formatRelTime } from "../api.js";
import { ChartRenderer } from "./ChartRenderer.jsx";
import { ParamInput } from "./ParamInput.jsx";
import { SafeMarkdown } from "./SafeMarkdown.jsx";

function collectDashboardParams(dash) {
  const map = new Map();
  for (const w of dash?.widgets || []) {
    if (w.widgetType !== "visualization") continue;
    const q = dash.queriesById?.[w.queryId];
    for (const p of q?.parameters || []) {
      if (!map.has(p.name)) map.set(p.name, p);
    }
  }
  return Array.from(map.values());
}

export function DashboardView({ idOrSlug, onNavigate, toast }) {
  const [dash, setDash] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [paramValues, setParamValues] = useState({});
  const [widgetErrors, setWidgetErrors] = useState({});
  const [refreshingIds, setRefreshingIds] = useState({});

  const [addOpen, setAddOpen] = useState(false);
  const [allQueries, setAllQueries] = useState([]);
  const [wType, setWType] = useState("visualization");
  const [wQueryId, setWQueryId] = useState("");
  const [wVizId, setWVizId] = useState("");
  const [wTitle, setWTitle] = useState("");
  const [wMarkdown, setWMarkdown] = useState("");
  const [wSpan, setWSpan] = useState("6");
  const [wHeight, setWHeight] = useState("normal");

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api(`/api/dashboards/${encodeURIComponent(idOrSlug)}`);
      const d = data.dashboard;
      setDash(d);
      const pv = {};
      for (const p of collectDashboardParams(d)) {
        pv[p.name] = p.defaultValue || (p.type === "enum" ? p.options?.[0] || "" : "");
      }
      setParamValues((prev) => ({ ...pv, ...prev }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [idOrSlug]);

  const refreshQuery = async (q, overrideParams = paramValues) => {
    if (!q) return;
    setRefreshingIds((prev) => ({ ...prev, [q.id]: true }));
    setWidgetErrors((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
    const pv = {};
    for (const p of q.parameters || []) {
      const val = overrideParams[p.name];
      pv[p.name] = val !== undefined && val !== "" ? val : p.defaultValue;
    }
    try {
      const isDefault = (q.parameters || []).every(
        (p) => pv[p.name] === undefined || pv[p.name] === p.defaultValue || pv[p.name] === "",
      );
      const res = await api("/api/query/execute", {
        method: "POST",
        body: {
          datasource: q.datasource,
          datasourceOptions: q.datasourceOptions,
          sql: q.sql,
          parameters: q.parameters,
          parameterValues: pv,
          queryId: q.id,
          persistResult: isDefault,
        },
      });
      setDash((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          queriesById: {
            ...prev.queriesById,
            [q.id]: {
              ...prev.queriesById[q.id],
              lastResult: res.result,
              lastRunAt: new Date().toISOString(),
            },
          },
        };
      });
    } catch (err) {
      setWidgetErrors((prev) => ({
        ...prev,
        [q.id]: { message: err.message, hint: err.hint },
      }));
    } finally {
      setRefreshingIds((prev) => ({ ...prev, [q.id]: false }));
    }
  };

  const refreshAll = async () => {
    if (!dash) return;
    const list = Object.values(dash.queriesById || {});
    await Promise.all(list.map((q) => refreshQuery(q)));
    toast("Dashboard refreshed");
  };

  const openAddWidget = async () => {
    try {
      const data = await api("/api/queries");
      const list = data.queries || [];
      setAllQueries(list);
      if (list[0]) {
        setWQueryId(list[0].id);
        setWVizId(list[0].visualizations?.[0]?.id || "");
      }
      setWType("visualization");
      setWTitle("");
      setWMarkdown("");
      setWSpan("6");
      setWHeight("normal");
      setAddOpen(true);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  if (loading) {
    return (
      <main className="canvas-page">
        <Text size="2" color="gray">Loading dashboard...</Text>
      </main>
    );
  }

  if (error || !dash) {
    return (
      <main className="canvas-page">
        <Callout.Root color="red" variant="surface">
          <Callout.Icon><AlertCircle size={15} /></Callout.Icon>
          <Callout.Text>{error || "Dashboard not found."}</Callout.Text>
        </Callout.Root>
      </main>
    );
  }

  const params = collectDashboardParams(dash);
  const widgets = dash.widgets || [];
  const selectedQuery = allQueries.find((q) => q.id === wQueryId);

  return (
    <main className="canvas-page">
      <Flex align="end" justify="between" gap="4" wrap="wrap" mb="4">
        <div>
          <Heading size="6" style={{ letterSpacing: "-0.025em" }}>{dash.name}</Heading>
          <Text size="2" color="gray">{dash.description || "On-demand dashboard"}</Text>
        </div>
        <Flex gap="2" wrap="wrap">
          <Button onClick={refreshAll} style={{ cursor: "pointer" }}>
            <RefreshCw size={13} /> Refresh All
          </Button>
          <Button variant="surface" color="gray" onClick={openAddWidget} style={{ cursor: "pointer" }}>
            <Plus size={14} /> Add Widget
          </Button>
          <Button
            variant={editMode ? "soft" : "surface"}
            color={editMode ? "orange" : "gray"}
            onClick={() => setEditMode((m) => !m)}
            style={{ cursor: "pointer" }}
          >
            <Pencil size={13} /> {editMode ? "Done Editing" : "Edit Layout"}
          </Button>
          <Tooltip content="Delete dashboard">
            <IconButton
              variant="soft"
              color="red"
              aria-label="Delete dashboard"
              style={{ cursor: "pointer" }}
              onClick={async () => {
                if (!window.confirm(`Delete dashboard "${dash.name}"?`)) return;
                await api(`/api/dashboards/${encodeURIComponent(dash.id)}`, { method: "DELETE" });
                toast("Dashboard deleted");
                onNavigate("/dashboards");
              }}
            >
              <Trash2 size={14} />
            </IconButton>
          </Tooltip>
        </Flex>
      </Flex>

      {params.length > 0 ? (
        <Card size="1" mb="4">
          <Flex align="end" gap="3" wrap="wrap">
            {params.map((p) => (
              <Flex key={p.name} direction="column" gap="1">
                <Text size="1" color="gray" weight="bold" style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {p.label || p.name}
                </Text>
                <ParamInput
                  def={p}
                  value={paramValues[p.name]}
                  onChange={(val) => setParamValues((prev) => ({ ...prev, [p.name]: val }))}
                  width={168}
                />
              </Flex>
            ))}
            <Button size="1" variant="soft" onClick={refreshAll} style={{ cursor: "pointer" }}>
              Apply & Refresh
            </Button>
          </Flex>
        </Card>
      ) : null}

      {widgets.length === 0 ? (
        <Card size="3">
          <Flex direction="column" align="center" gap="3" py="6">
            <Heading size="4">This dashboard has no widgets</Heading>
            <Text size="2" color="gray">Add saved query charts or Markdown notes.</Text>
            <Button onClick={openAddWidget} style={{ cursor: "pointer" }}>
              <Plus size={14} /> Add Widget
            </Button>
          </Flex>
        </Card>
      ) : (
        <div className="dashboard-grid">
          {widgets.map((w, idx) => {
            const colSpan = w.layout?.colSpan || 6;
            const height = w.layout?.height || "normal";
            const q = w.widgetType === "visualization" ? dash.queriesById?.[w.queryId] : null;
            const viz = q ? (q.visualizations || []).find((v) => v.id === w.visualizationId) || q.visualizations?.[0] : null;
            const title =
              w.titleOverride ||
              (w.widgetType === "text"
                ? "Note"
                : `${q?.name || "Query"}${viz && viz.name !== "Table" ? ` — ${viz.name}` : ""}`);
            const qErr = q ? widgetErrors[q.id] : null;
            const isRefreshing = q ? Boolean(refreshingIds[q.id]) : false;

            const updateWidgetLayout = async (patch) => {
              await api(`/api/dashboards/${encodeURIComponent(dash.id)}/widgets/${encodeURIComponent(w.id)}`, {
                method: "PUT",
                body: { layout: patch },
              });
              loadDashboard();
            };

            const swapOrder = async (targetIdx) => {
              const other = widgets[targetIdx];
              if (!other) return;
              await Promise.all([
                api(`/api/dashboards/${encodeURIComponent(dash.id)}/widgets/${encodeURIComponent(w.id)}`, {
                  method: "PUT",
                  body: { layout: { order: targetIdx } },
                }),
                api(`/api/dashboards/${encodeURIComponent(dash.id)}/widgets/${encodeURIComponent(other.id)}`, {
                  method: "PUT",
                  body: { layout: { order: idx } },
                }),
              ]);
              loadDashboard();
            };

            return (
              <section key={w.id} className={`widget-card widget-span-${colSpan} widget-h-${height}`}>
                <div className="widget-header">
                  <Flex align="center" gap="2" style={{ minWidth: 0 }}>
                    {q ? (
                      <Badge size="1" color={q.datasource === "bigquery" ? "blue" : "orange"} variant="soft" style={{ flexShrink: 0 }}>
                        {DS_SHORT[q.datasource] || q.datasource}
                      </Badge>
                    ) : null}
                    <Text size="2" weight="medium" truncate title={title}>
                      {title}
                    </Text>
                  </Flex>
                  {q ? (
                    <Flex align="center" gap="1" style={{ flexShrink: 0 }}>
                      <Tooltip content="Refresh widget">
                        <IconButton
                          variant="ghost"
                          color="gray"
                          size="1"
                          disabled={isRefreshing}
                          onClick={() => refreshQuery(q)}
                          aria-label={`Refresh ${title}`}
                          style={{ cursor: "pointer" }}
                        >
                          <RefreshCw size={13} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip content="Edit SQL query">
                        <IconButton
                          variant="ghost"
                          color="gray"
                          size="1"
                          onClick={() => onNavigate(`/queries/${encodeURIComponent(q.id)}`)}
                          aria-label={`Edit SQL for ${title}`}
                          style={{ cursor: "pointer" }}
                        >
                          <Code2 size={13} />
                        </IconButton>
                      </Tooltip>
                    </Flex>
                  ) : null}
                </div>

                {editMode ? (
                  <div className="widget-edit-bar">
                    <Select.Root size="1" value={String(colSpan)} onValueChange={(v) => updateWidgetLayout({ colSpan: Number(v) })}>
                      <Select.Trigger style={{ width: 90, cursor: "pointer" }} />
                      <Select.Content position="popper">
                        {[4, 6, 8, 12].map((c) => <Select.Item key={c} value={String(c)}>{c} cols</Select.Item>)}
                      </Select.Content>
                    </Select.Root>
                    <Select.Root size="1" value={height} onValueChange={(v) => updateWidgetLayout({ height: v })}>
                      <Select.Trigger style={{ width: 96, cursor: "pointer" }} />
                      <Select.Content position="popper">
                        {["compact", "normal", "tall"].map((h) => <Select.Item key={h} value={h}>{h}</Select.Item>)}
                      </Select.Content>
                    </Select.Root>
                    <IconButton size="1" variant="surface" color="gray" disabled={idx === 0} onClick={() => swapOrder(idx - 1)} style={{ cursor: "pointer" }}>
                      <ArrowLeft size={12} />
                    </IconButton>
                    <IconButton size="1" variant="surface" color="gray" disabled={idx === widgets.length - 1} onClick={() => swapOrder(idx + 1)} style={{ cursor: "pointer" }}>
                      <ArrowRight size={12} />
                    </IconButton>
                    <Button
                      size="1"
                      variant="soft"
                      color="red"
                      style={{ marginLeft: "auto", cursor: "pointer" }}
                      onClick={async () => {
                        await api(`/api/dashboards/${encodeURIComponent(dash.id)}/widgets/${encodeURIComponent(w.id)}`, { method: "DELETE" });
                        loadDashboard();
                      }}
                    >
                      <Trash2 size={12} /> Remove
                    </Button>
                  </div>
                ) : null}

                {qErr ? (
                  <div style={{ padding: "8px 14px 0" }}>
                    <Callout.Root color="red" variant="surface" size="1">
                      <Callout.Icon><AlertCircle size={13} /></Callout.Icon>
                      <Callout.Text className="wrap-anywhere" style={{ fontSize: 12 }}>
                        {qErr.message}
                      </Callout.Text>
                    </Callout.Root>
                  </div>
                ) : null}

                <div className="widget-body">
                  {w.widgetType === "text" ? (
                    <SafeMarkdown markdown={w.textMarkdown} />
                  ) : q ? (
                    <ChartRenderer viz={viz} result={q.lastResult} compact />
                  ) : (
                    <Text size="2" color="gray">Referenced query was deleted.</Text>
                  )}
                </div>

                <div className="widget-footer">
                  <span>
                    {q?.lastResult?.meta
                      ? `${q.lastResult.meta.rowCount ?? q.lastResult.rows?.length ?? 0} rows · ${q.lastResult.meta.elapsedMs ?? 0} ms · ${formatRelTime(q.lastRunAt)}`
                      : w.widgetType === "text"
                        ? "Markdown note"
                        : "Not yet run"}
                  </span>
                  <span>{viz ? viz.type : ""}</span>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Add Widget Dialog */}
      <Dialog.Root open={addOpen} onOpenChange={setAddOpen}>
        <Dialog.Content maxWidth="500px">
          <Dialog.Title>Add Widget to {dash.name}</Dialog.Title>
          <Flex direction="column" gap="3" mt="3">
            <Flex direction="column" gap="1">
              <Text size="2" weight="medium">Widget Type</Text>
              <Select.Root value={wType} onValueChange={setWType}>
                <Select.Trigger style={{ width: "100%", cursor: "pointer" }} />
                <Select.Content position="popper">
                  <Select.Item value="visualization">Query Visualization</Select.Item>
                  <Select.Item value="text">Markdown Note</Select.Item>
                </Select.Content>
              </Select.Root>
            </Flex>

            {wType === "visualization" ? (
              <>
                <Flex direction="column" gap="1">
                  <Text size="2" weight="medium">Saved Query</Text>
                  <Select.Root
                    value={wQueryId}
                    onValueChange={(val) => {
                      setWQueryId(val);
                      const qObj = allQueries.find((item) => item.id === val);
                      setWVizId(qObj?.visualizations?.[0]?.id || "");
                    }}
                  >
                    <Select.Trigger style={{ width: "100%", cursor: "pointer" }} />
                    <Select.Content position="popper">
                      {allQueries.map((q) => (
                        <Select.Item key={q.id} value={q.id}>
                          [{DS_SHORT[q.datasource] || q.datasource}] {q.name}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </Flex>
                <Flex direction="column" gap="1">
                  <Text size="2" weight="medium">Visualization</Text>
                  <Select.Root value={wVizId} onValueChange={setWVizId}>
                    <Select.Trigger style={{ width: "100%", cursor: "pointer" }} />
                    <Select.Content position="popper">
                      {(selectedQuery?.visualizations || []).map((v) => (
                        <Select.Item key={v.id} value={v.id}>
                          {v.name} ({v.type})
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </Flex>
              </>
            ) : (
              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Markdown Content</Text>
                <TextArea
                  rows={6}
                  placeholder={"## Notes\nUse **Markdown** to document metrics."}
                  value={wMarkdown}
                  onChange={(e) => setWMarkdown(e.target.value)}
                />
              </Flex>
            )}

            <Flex direction="column" gap="1">
              <Text size="2" weight="medium">Title Override (optional)</Text>
              <TextField.Root value={wTitle} onChange={(e) => setWTitle(e.target.value)} placeholder="Optional custom title" />
            </Flex>

            <Flex gap="3">
              <Flex direction="column" gap="1" style={{ flex: 1 }}>
                <Text size="2" weight="medium">Width</Text>
                <Select.Root value={wSpan} onValueChange={setWSpan}>
                  <Select.Trigger style={{ width: "100%", cursor: "pointer" }} />
                  <Select.Content position="popper">
                    {["4", "6", "8", "12"].map((c) => <Select.Item key={c} value={c}>{c} / 12 cols</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </Flex>
              <Flex direction="column" gap="1" style={{ flex: 1 }}>
                <Text size="2" weight="medium">Height</Text>
                <Select.Root value={wHeight} onValueChange={setWHeight}>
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
                  const payload = {
                    widgetType: wType,
                    titleOverride: wTitle.trim() || null,
                    layout: { colSpan: Number(wSpan), height: wHeight, order: widgets.length },
                  };
                  if (wType === "visualization") {
                    if (!wQueryId) return toast("Create a query first", "err");
                    payload.queryId = wQueryId;
                    payload.visualizationId = wVizId;
                  } else {
                    payload.textMarkdown = wMarkdown;
                  }
                  await api(`/api/dashboards/${encodeURIComponent(dash.id)}/widgets`, {
                    method: "POST",
                    body: payload,
                  });
                  setAddOpen(false);
                  toast("Widget added");
                  loadDashboard();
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
    </main>
  );
}
