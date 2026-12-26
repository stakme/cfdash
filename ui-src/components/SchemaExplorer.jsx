import {
  Button,
  Callout,
  Flex,
  IconButton,
  Select,
  Separator,
  Text,
  TextField,
  Tooltip,
} from "@radix-ui/themes";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Cloud,
  Columns3,
  Database,
  FileCode2,
  FileSearch,
  RefreshCw,
  Table2,
  X,
  Zap,
} from "lucide-react";

function DatasourceIcon({ datasource, size = 14 }) {
  if (datasource === "bigquery") return <Database size={size} strokeWidth={1.75} />;
  if (datasource === "cloudflare_log_explorer") return <FileSearch size={size} strokeWidth={1.75} />;
  return <Cloud size={size} strokeWidth={1.75} />;
}

export function SchemaExplorer({
  datasource,
  datasourceOptions,
  me,
  schemaData,
  schemaError,
  expandedDatasets,
  loadingSchema,
  testingConnection,
  onDatasourceChange,
  onOptionsChange,
  onToggleDataset,
  onInsertSnippet,
  onLoadTemplate,
  onTestConnection,
  onReloadSchema,
  onDismissError,
}) {
  const dsCaps = me?.datasources || {};
  const datasets = schemaData?.datasets || [];
  const templates = schemaData?.starterTemplates || [];

  return (
    <aside className="workbench-sidebar" aria-label="Datasource and schema explorer">
      <div className="sidebar-section">
        <div className="sidebar-label">Datasource</div>
        <Select.Root
          value={datasource}
          onValueChange={onDatasourceChange}
          size="2"
        >
          <Select.Trigger style={{ width: "100%", cursor: "pointer" }} aria-label="Select datasource" />
          <Select.Content position="popper">
            <Select.Item value="bigquery">
              <Flex align="center" gap="2">
                <span className={`status-dot ${dsCaps.bigquery?.enabled ? "ok" : ""}`} />
                <Database size={13} strokeWidth={1.75} />
                <span>BigQuery (OIDC)</span>
              </Flex>
            </Select.Item>
            <Select.Item value="cloudflare_sql">
              <Flex align="center" gap="2">
                <span className={`status-dot ${dsCaps.cloudflare_sql?.enabled ? "ok" : ""}`} />
                <Cloud size={13} strokeWidth={1.75} />
                <span>Cloudflare SQL (Binding)</span>
              </Flex>
            </Select.Item>
            <Select.Item value="cloudflare_log_explorer">
              <Flex align="center" gap="2">
                <span className={`status-dot ${dsCaps.cloudflare_log_explorer?.enabled ? "ok" : ""}`} />
                <FileSearch size={13} strokeWidth={1.75} />
                <span>Log Explorer (REST)</span>
              </Flex>
            </Select.Item>
          </Select.Content>
        </Select.Root>

        {datasource === "bigquery" ? (
          <Flex direction="column" gap="2" mt="3">
            <Flex direction="column" gap="1">
              <Text size="1" color="gray" weight="medium">Project ID (optional override)</Text>
              <TextField.Root
                size="1"
                placeholder={dsCaps.bigquery?.defaultProject || "my-gcp-project"}
                value={datasourceOptions?.projectId || ""}
                onChange={(e) => onOptionsChange({ ...datasourceOptions, projectId: e.target.value.trim() })}
              />
            </Flex>
            <Flex direction="column" gap="1">
              <Text size="1" color="gray" weight="medium">Location (optional)</Text>
              <TextField.Root
                size="1"
                placeholder={dsCaps.bigquery?.location || "US / asia-northeast1"}
                value={datasourceOptions?.location || ""}
                onChange={(e) => onOptionsChange({ ...datasourceOptions, location: e.target.value.trim() })}
              />
            </Flex>
          </Flex>
        ) : null}

        {datasource === "cloudflare_log_explorer" ? (
          <Flex direction="column" gap="1" mt="3">
            <Text size="1" color="gray" weight="medium">Zone ID (optional, 32 hex)</Text>
            <TextField.Root
              size="1"
              placeholder="Account-scoped if blank"
              value={datasourceOptions?.zoneId || ""}
              onChange={(e) => onOptionsChange({ ...datasourceOptions, zoneId: e.target.value.trim() })}
            />
          </Flex>
        ) : null}

        <Flex gap="2" mt="3">
          <Button
            variant="surface"
            color="gray"
            size="1"
            onClick={onTestConnection}
            disabled={testingConnection}
            style={{ flex: 1, cursor: "pointer" }}
          >
            <Zap size={12} strokeWidth={1.75} />
            {testingConnection ? "Testing..." : "Test Connection"}
          </Button>
          <Tooltip content="Reload schema">
            <IconButton
              variant="surface"
              color="gray"
              size="1"
              onClick={onReloadSchema}
              disabled={loadingSchema}
              aria-label="Reload schema"
              style={{ cursor: "pointer" }}
            >
              <RefreshCw size={12} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
        </Flex>

        {schemaError ? (
          <Callout.Root color="red" variant="surface" size="1" className="sidebar-callout">
            <Callout.Icon>
              <AlertCircle size={14} />
            </Callout.Icon>
            <Callout.Text className="wrap-anywhere" style={{ flex: 1, fontSize: 11.5, lineHeight: 1.45 }}>
              <Flex align="start" justify="between" gap="1">
                <span className="wrap-anywhere">{schemaError.message}</span>
                <IconButton
                  variant="ghost"
                  color="red"
                  size="1"
                  onClick={onDismissError}
                  aria-label="Dismiss error"
                  style={{ flexShrink: 0, cursor: "pointer", margin: -2 }}
                >
                  <X size={12} />
                </IconButton>
              </Flex>
              {schemaError.hint ? (
                <Text as="div" size="1" color="gray" mt="1" className="wrap-anywhere">
                  {schemaError.hint}
                </Text>
              ) : null}
            </Callout.Text>
          </Callout.Root>
        ) : null}
      </div>

      <div className="sidebar-scroll">
        <div className="sidebar-label">Schema Browser</div>

        {loadingSchema && datasets.length === 0 ? (
          <Text size="1" color="gray" style={{ padding: "6px 8px", display: "block" }}>
            Loading schema...
          </Text>
        ) : datasets.length === 0 ? (
          <Text size="1" color="gray" style={{ padding: "6px 8px", display: "block" }}>
            {schemaError ? "Schema unavailable for this datasource." : "No datasets listed."}
          </Text>
        ) : (
          <Flex direction="column" gap="1" role="tree" aria-label="Schema datasets">
            {datasets.map((ds) => {
              const dsKey = ds.id || ds.name;
              const isExpanded = Boolean(expandedDatasets[dsKey]);
              const tooltipMeta = [dsKey, ds.category || ds.location || "", ds.description || ""]
                .filter(Boolean)
                .join(" — ");

              return (
                <div key={dsKey} role="treeitem" aria-expanded={isExpanded}>
                  <div className="tree-row-group">
                    <Tooltip content={tooltipMeta} side="right">
                      <button
                        type="button"
                        className="tree-row mono"
                        onClick={() => onToggleDataset(ds)}
                      >
                        <span className="tree-chevron">
                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </span>
                        <span className="tree-icon">
                          <DatasourceIcon datasource={datasource} size={13} />
                        </span>
                        <span className="tree-label">{dsKey}</span>
                      </button>
                    </Tooltip>
                    {ds.name && ds.columns ? (
                      <Tooltip content={`Insert ${ds.name}`} side="right">
                        <button
                          type="button"
                          className="tree-inline-insert"
                          aria-label={`Insert ${ds.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onInsertSnippet(ds.name);
                          }}
                        >
                          <Table2 size={12} />
                        </button>
                      </Tooltip>
                    ) : null}
                  </div>

                  {isExpanded ? (
                    <div role="group">

                      {ds.columns ? (
                        ds.columns.map((col) => (
                          <Tooltip
                            key={col.name}
                            content={`${col.name} (${col.data_type || col.type || "String"}) — click to insert`}
                            side="right"
                          >
                            <button
                              type="button"
                              className="tree-row child mono"
                              onClick={() => onInsertSnippet(col.name)}
                            >
                              <span className="tree-icon">
                                <Columns3 size={12} />
                              </span>
                              <span className="tree-label">{col.name}</span>
                              <span className="tree-meta">{col.data_type || col.type || ""}</span>
                            </button>
                          </Tooltip>
                        ))
                      ) : ds.tables ? (
                        ds.tables.length === 0 ? (
                          <Text size="1" color="gray" style={{ padding: "4px 28px", display: "block" }}>
                            No tables
                          </Text>
                        ) : (
                          ds.tables.map((t) => {
                            const fullRef = `\`${schemaData.projectId}.${ds.id}.${t.id}\``;
                            return (
                              <Tooltip
                                key={t.id}
                                content={`${fullRef} (${t.type || "TABLE"}) — click to insert`}
                                side="right"
                              >
                                <button
                                  type="button"
                                  className="tree-row child mono"
                                  onClick={() => onInsertSnippet(fullRef)}
                                >
                                  <span className="tree-icon">
                                    <Table2 size={12} />
                                  </span>
                                  <span className="tree-label">{t.id}</span>
                                  <span className="tree-insert-hint">+</span>
                                </button>
                              </Tooltip>
                            );
                          })
                        )
                      ) : (
                        <Text size="1" color="gray" style={{ padding: "4px 28px", display: "block" }}>
                          Click to inspect tables
                        </Text>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </Flex>
        )}

        {templates.length > 0 ? (
          <>
            <Separator size="4" my="3" />
            <div className="sidebar-label">Starter Templates</div>
            <Flex direction="column" gap="1">
              {templates.map((tpl) => (
                <Tooltip key={tpl.name} content={tpl.name} side="right">
                  <button
                    type="button"
                    className="template-row"
                    onClick={() => onLoadTemplate(tpl)}
                  >
                    <span className="tree-icon">
                      <FileCode2 size={13} />
                    </span>
                    <span className="tree-label">{tpl.name}</span>
                  </button>
                </Tooltip>
              ))}
            </Flex>
          </>
        ) : null}

        {schemaData?.note && !schemaError ? (
          <>
            <Separator size="4" my="3" />
            <Text size="1" color="gray" as="p" style={{ padding: "0 6px", margin: 0, lineHeight: 1.45 }}>
              {schemaData.note}
            </Text>
          </>
        ) : null}
      </div>
    </aside>
  );
}
