export const STYLES_CSS = `:root {
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Hiragino Sans", "Noto Sans JP", sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --accent: #f48120;
  --accent-hover: #e06f10;
  --accent-soft: rgba(244, 129, 32, 0.14);
  --danger: #ef4444;
  --danger-soft: rgba(239, 68, 68, 0.14);
  --success: #10b981;
  --success-soft: rgba(16, 185, 129, 0.14);
  --blue: #3b82f6;
  --blue-soft: rgba(59, 130, 246, 0.14);
}

html[data-theme="dark"] {
  --bg: #0b0e14;
  --bg-elevated: #121722;
  --bg-card: #161c29;
  --bg-input: #0e131d;
  --bg-hover: #1e2636;
  --border: #253046;
  --border-subtle: #1c2435;
  --text: #e6ebf5;
  --text-muted: #93a1bc;
  --text-dim: #66758f;
  --shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  --grid-line: rgba(147, 161, 188, 0.12);
}

html[data-theme="light"] {
  --bg: #f4f6fa;
  --bg-elevated: #ffffff;
  --bg-card: #ffffff;
  --bg-input: #f8fafc;
  --bg-hover: #eef2f7;
  --border: #d7dfeb;
  --border-subtle: #e7ecf4;
  --text: #0f172a;
  --text-muted: #475569;
  --text-dim: #64748b;
  --shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
  --grid-line: rgba(71, 85, 105, 0.12);
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  height: 100%;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}

a {
  color: inherit;
  text-decoration: none;
}

.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 54px;
  padding: 0 18px;
  background: var(--bg-elevated);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  position: sticky;
  top: 0;
  z-index: 40;
}

.topbar-left, .topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 16px;
  letter-spacing: -0.02em;
  color: var(--text);
  padding-right: 8px;
}

.brand-icon {
  color: var(--accent);
}

.main-nav {
  display: flex;
  align-items: center;
  gap: 4px;
}

.nav-link {
  padding: 6px 11px;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  font-weight: 500;
  transition: background 0.15s, color 0.15s;
}

.nav-link:hover {
  background: var(--bg-hover);
  color: var(--text);
}

.nav-link.active {
  background: var(--accent-soft);
  color: var(--accent);
}

.ds-pills {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-input);
  color: var(--text-muted);
  white-space: nowrap;
}

.pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--text-dim);
}

.pill.ok .pill-dot { background: var(--success); }
.pill.warn .pill-dot { background: var(--accent); }
.pill.bq { color: var(--blue); border-color: rgba(59, 130, 246, 0.35); background: var(--blue-soft); }
.pill.cf { color: var(--accent); border-color: rgba(244, 129, 32, 0.35); background: var(--accent-soft); }

.user-badge {
  font-size: 12px;
  color: var(--text-muted);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding-left: 6px;
  border-left: 1px solid var(--border);
}

.main-content {
  flex: 1;
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding: 20px;
}

/* Buttons & Inputs */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  padding: 7px 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s, opacity 0.15s;
  white-space: nowrap;
}

.btn:hover:not(:disabled) {
  background: var(--bg-hover);
  border-color: var(--text-dim);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-sm {
  font-size: 12px;
  padding: 5px 10px;
}

.btn-xs {
  font-size: 11px;
  padding: 3px 7px;
}

.btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}

.btn-secondary {
  background: var(--bg-hover);
}

.btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--text-muted);
}

.btn-ghost:hover:not(:disabled) {
  background: var(--bg-hover);
  border-color: transparent;
  color: var(--text);
}

.btn-danger {
  color: var(--danger);
  border-color: rgba(239, 68, 68, 0.35);
  background: var(--danger-soft);
}

.btn-danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.24);
  border-color: var(--danger);
}

input[type="text"],
input[type="number"],
input[type="date"],
input[type="datetime-local"],
input[type="search"],
select,
textarea {
  font-family: inherit;
  font-size: 13px;
  color: var(--text);
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 6px 10px;
  outline: none;
  transition: border-color 0.15s;
}

input:focus, select:focus, textarea:focus {
  border-color: var(--accent);
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
  flex-wrap: wrap;
}

.page-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.page-subtitle {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: 13px;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* Cards & Grids */
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 14px;
}

.card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 16px;
  transition: border-color 0.15s, transform 0.15s;
}

.card.clickable:hover {
  border-color: var(--accent);
  cursor: pointer;
}

.card-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 600;
}

.card-desc {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--text-muted);
  min-height: 18px;
}

.card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--text-dim);
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}

.tag {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--bg-hover);
  color: var(--text-muted);
  border: 1px solid var(--border-subtle);
}

/* Empty & Loading */
.loading-state, .empty-state {
  padding: 48px 24px;
  text-align: center;
  color: var(--text-muted);
  border: 1px dashed var(--border);
  border-radius: var(--radius-md);
  background: var(--bg-card);
}

.empty-state h3 {
  margin: 0 0 8px;
  color: var(--text);
}

.error-banner {
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(239, 68, 68, 0.4);
  background: var(--danger-soft);
  color: var(--text);
  font-size: 13px;
  margin-bottom: 12px;
}

.error-banner .error-hint {
  margin-top: 4px;
  color: var(--text-muted);
  font-size: 12px;
}

.info-banner {
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--bg-input);
  color: var(--text-muted);
  font-size: 12px;
  margin-bottom: 10px;
}

/* Parameter bar */
.param-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  padding: 12px 14px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  margin-bottom: 16px;
}

.param-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 150px;
}

.param-field label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

/* Dashboard 12-col grid */
.dashboard-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 14px;
}

.widget-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
}

.widget-col-4 { grid-column: span 4; }
.widget-col-6 { grid-column: span 6; }
.widget-col-8 { grid-column: span 8; }
.widget-col-12 { grid-column: span 12; }

.widget-h-compact .widget-body { height: 210px; }
.widget-h-normal .widget-body { height: 310px; }
.widget-h-tall .widget-body { height: 430px; }

@media (max-width: 1100px) {
  .widget-col-4, .widget-col-6, .widget-col-8 { grid-column: span 12; }
}

.widget-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-subtle);
}

.widget-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.widget-title {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.widget-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.widget-body {
  padding: 12px 14px;
  position: relative;
  overflow: auto;
  flex: 1;
}

.widget-footer {
  padding: 6px 14px;
  border-top: 1px solid var(--border-subtle);
  font-size: 11px;
  color: var(--text-dim);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.widget-edit-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: var(--bg-input);
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

/* Query Editor Layout */
.editor-layout {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

@media (max-width: 960px) {
  .editor-layout { grid-template-columns: 1fr; }
}

.schema-panel {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: calc(100vh - 96px);
  overflow-y: auto;
  overflow-x: hidden;
  position: sticky;
  top: 72px;
}

.schema-panel .btn {
  white-space: normal;
  overflow-wrap: anywhere;
}

.panel-section-title {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
  margin: 0 0 6px;
}

.schema-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.schema-item {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  overflow: hidden;
}

.schema-item-btn {
  width: 100%;
  text-align: left;
  background: transparent;
  border: none;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
  padding: 7px 9px;
  cursor: pointer;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
  overflow-wrap: anywhere;
}

.schema-item-btn span:first-child {
  min-width: 0;
  overflow-wrap: anywhere;
}

.schema-item-btn:hover {
  background: var(--bg-hover);
}

.schema-children {
  padding: 4px 8px 8px 14px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.schema-col {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-muted);
  padding: 2px 4px;
  border-radius: 4px;
  cursor: pointer;
}

.schema-col:hover {
  background: var(--bg-hover);
  color: var(--text);
}

.schema-type {
  color: var(--text-dim);
  font-size: 10px;
}

.editor-main {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.editor-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.editor-meta-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.query-name-input {
  flex: 1;
  min-width: 200px;
  font-size: 15px !important;
  font-weight: 600;
  background: transparent !important;
  border-color: transparent !important;
}

.query-name-input:hover, .query-name-input:focus {
  border-color: var(--border) !important;
  background: var(--bg-input) !important;
}

.sql-editor-wrap {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  background: var(--bg-input);
  border-bottom: 1px solid var(--border-subtle);
}

.line-numbers {
  padding: 12px 8px;
  text-align: right;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.55;
  color: var(--text-dim);
  user-select: none;
  border-right: 1px solid var(--border-subtle);
  overflow: hidden;
  white-space: pre;
}

.sql-textarea {
  width: 100%;
  min-height: 220px;
  border: none !important;
  border-radius: 0 !important;
  background: transparent !important;
  font-family: var(--font-mono) !important;
  font-size: 13px !important;
  line-height: 1.55;
  padding: 12px 14px !important;
  resize: vertical;
  tab-size: 2;
}

.editor-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  flex-wrap: wrap;
}

.param-defs-drawer {
  padding: 12px 14px;
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-input);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.param-def-row {
  display: grid;
  grid-template-columns: 120px 120px 110px 1fr 1fr auto;
  gap: 8px;
  align-items: center;
}

@media (max-width: 900px) {
  .param-def-row { grid-template-columns: 1fr 1fr; }
}

/* Results & Tabs */
.results-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.tabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 12px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-elevated);
  flex-wrap: wrap;
}

.tabs-list {
  display: flex;
  align-items: center;
  gap: 2px;
  overflow-x: auto;
}

.tab-btn {
  padding: 10px 13px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--text-muted);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}

.tab-btn:hover { color: var(--text); }
.tab-btn.active {
  color: var(--accent);
  border-bottom-color: var(--accent);
}

.stats-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--text-muted);
  padding: 6px 0;
  flex-wrap: wrap;
}

.viz-config-bar {
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-input);
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: flex-end;
}

.viz-canvas {
  padding: 14px;
  min-height: 280px;
  position: relative;
}

/* Data Table */
.data-table-wrap {
  width: 100%;
  overflow: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.data-table th, .data-table td {
  padding: 7px 10px;
  border-bottom: 1px solid var(--border-subtle);
  text-align: left;
  white-space: nowrap;
  max-width: 360px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.data-table th {
  position: sticky;
  top: 0;
  background: var(--bg-elevated);
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
  user-select: none;
  z-index: 2;
}

.data-table th:hover {
  color: var(--text);
}

.data-table td.num {
  text-align: right;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.data-table tr:hover td {
  background: var(--bg-hover);
}

.table-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

/* KPI Counter */
.counter-widget {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 140px;
  text-align: center;
  gap: 6px;
}

.counter-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.counter-value {
  font-size: 42px;
  font-weight: 700;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.counter-sub {
  font-size: 12px;
  color: var(--text-dim);
}

/* SVG Charts */
.chart-box {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  position: relative;
}

.chart-svg {
  width: 100%;
  flex: 1;
  min-height: 180px;
  display: block;
}

.chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  font-size: 11px;
  color: var(--text-muted);
  padding-top: 6px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-swatch {
  width: 9px;
  height: 9px;
  border-radius: 2px;
}

.chart-tooltip {
  position: absolute;
  pointer-events: none;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
  border-radius: var(--radius-sm);
  padding: 6px 9px;
  font-size: 11px;
  color: var(--text);
  z-index: 20;
  white-space: nowrap;
  display: none;
}

/* Queries Table */
.queries-table {
  width: 100%;
  border-collapse: collapse;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.queries-table th, .queries-table td {
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-subtle);
  text-align: left;
  font-size: 13px;
}

.queries-table th {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--text-muted);
  background: var(--bg-elevated);
}

.queries-table tr:last-child td { border-bottom: none; }
.queries-table tr:hover td { background: var(--bg-hover); }

/* Markdown text widget */
.md-content h1, .md-content h2, .md-content h3 { margin: 0 0 8px; }
.md-content p { margin: 0 0 8px; color: var(--text-muted); }
.md-content code {
  font-family: var(--font-mono);
  font-size: 12px;
  background: var(--bg-input);
  padding: 1px 5px;
  border-radius: 4px;
}
.md-content ul { margin: 0 0 8px; padding-left: 18px; color: var(--text-muted); }
.md-content a { color: var(--accent); text-decoration: underline; }

/* Modal & Toast */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  padding: 16px;
}

.modal {
  width: 100%;
  max-width: 560px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  padding: 20px;
  max-height: 90vh;
  overflow-y: auto;
}

.modal h3 { margin: 0 0 14px; font-size: 17px; }
.form-row { display: flex; flex-direction: column; gap: 5px; margin-bottom: 12px; }
.form-row label { font-size: 12px; font-weight: 600; color: var(--text-muted); }
.modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }

.toast-root {
  position: fixed;
  bottom: 18px;
  right: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 120;
}

.toast {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
  border-radius: var(--radius-sm);
  padding: 10px 14px;
  font-size: 13px;
  max-width: 380px;
}
.toast.ok { border-left: 3px solid var(--success); }
.toast.err { border-left: 3px solid var(--danger); }

.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.inline-row { display: flex; align-items: center; gap: 8px; }
.grow { flex: 1; }
.muted { color: var(--text-muted); }
.mono { font-family: var(--font-mono); }
`;
