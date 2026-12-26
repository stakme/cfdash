# cfdash Design Philosophy & Visual QA

**Quiet Workbench, Canonical Components.**

`cfdash` is an on-demand SQL dashboard and log explorer for Cloudflare Workers. Its visual identity favors clarity, low visual noise, and proven library primitives over custom hand-rolled UI chrome.

## 1. Component-First Architecture

Never hand-roll form controls, dropdown menus, modals, tabs, tables, badges, or callouts.

- **Design System**: [`@radix-ui/themes`](https://www.radix-ui.com/themes/docs/overview/getting-started) (`accentColor="orange"`, `grayColor="slate"`, `radius="medium"`, `scaling="95%"`) using canonical `size="1"` and `size="2"` props and semantic Radix CSS tokens (`--gray-*`, `--accent-*`, `--red-*`, `--blue-*`, `--teal-*`).
- **Icons**: [`lucide-react`](https://lucide.dev/) at `14px`–`16px` with consistent `strokeWidth={1.75}`.
- **SQL Editor**: **CodeMirror 6** (`@codemirror/lang-sql` with `StandardSQL`, real line-number gutter, Light theme and `oneDark` Dark theme, `Mod-Enter` run and `Mod-s` save bindings).
- **Charts**: `ResizeObserver`-measured 1:1 pixel SVG charts rendered in React using Radix semantic palette tokens (orange, blue, teal, amber, crimson — no purple on dark themes) and tabular numerals (`font-variant-numeric: tabular-nums`).
- **Zero Runtime Dependencies**: All frontend libraries are installed as `devDependencies` and bundled by `esbuild` into `src/ui/generated-assets.js` at build time. The published `cfdash` package keeps `"dependencies": {}` empty.

## 2. Spatial Modes

`cfdash` uses two intentionally distinct layouts:

1. **Query Workbench (`/queries/new`, `/queries/:id`) — Edge-to-Edge IDE Split Pane**
   - Uses `calc(100vh - 48px)` separated by `1px` `var(--gray-a5)` hairlines rather than floating cards inside gray voids.
   - **Left Explorer (`288px`)**:
     - Canonical Radix `<Select.Root>` datasource picker with provider icon and connection dot.
     - Compact `Test` / `Reload` button row.
     - **Scoped error callouts**: Errors belong strictly to the datasource that triggered them. Switching datasources clears stale errors immediately. Long resource paths wrap cleanly (`overflow-wrap: anywhere; word-break: break-word`) inside `<Callout.Root>` and never clip horizontally.
     - **Single-line IDE Schema Tree**: Every row is fixed-height (`28px`), single-line, with a fixed chevron (`14px`), fixed icon (`14px`), `flex: 1; min-width: 0` ellipsized label, and a `<Tooltip>` exposing the full identifier and category/type on hover. Never stack chevrons above labels or break category names mid-word.
     - Compact left-aligned starter template rows (`FileCode2` icon + single-line truncated label + tooltip).
   - **Right Workbench**:
     - Single clean header row: editable query title, optional description editor popover/input, `Save`, `Add to Dashboard`, and primary `Run ⌘↵`.
     - Real CodeMirror 6 SQL editor with syntax highlighting and crisp gutter.
     - Compact typed Parameter bar with a Parameter Settings `<Dialog.Root>`.
     - `<Tabs.Root>` Results & Visualizations panel with telemetry badges (`rows`, `ms`, `bytes`), CSV/JSON export, chart config controls built with Radix `<Select.Root>`, and `<Table.Root variant="surface" size="1">` data tables.

2. **Dashboards & Lists (`/`, `/dashboards`, `/dashboards/:id`, `/queries`) — Calm Reading Canvas**
   - Generous whitespace (`max-width: 1440px`), single header with clear primary action, unified dashboard parameter bar, and a 12-column responsive grid (`colSpan`: 4 / 6 / 8 / 12) collapsing cleanly on tablet and mobile viewports.

## 3. Calm Topbar (`48px`)

- **Left**: Brand mark (`cfdash`) + `Dashboards` / `Queries` navigation.
- **Right**: Compact datasource status `<Popover.Root>` pill (click to inspect enabled bindings without cluttering the header), `+ New Query` primary button, and an Account / Tools `<DropdownMenu.Root>` housing signed-in email, Light/Dark theme toggle, `+ New Dashboard`, and `Import / Export JSON Backup`.

## 4. Mandatory Screenshot-First Visual QA

Code checks and DOM assertions alone do not catch visual defects such as native OS dropdown styling, broken wrapping, clipped error strings, or cramped headers.

Every UI change MUST:

1. Run `npm run build:ui`.
2. Run `npm run screenshots` (`scripts/capture-screenshots.js`, headless Chrome) to capture Light & Dark themes across Desktop (`1440x900`) and Tablet (`768x1000`), including:
   - Query Workbench with expanded long-named Cloudflare SQL schema tree (Light)
   - Query Workbench with a long GCP WIF error callout (Light)
   - Query Workbench with syntax-highlighted SQL, parameters, and chart (Dark)
   - Populated Dashboard (Light & Dark + Tablet)
   - Dashboards list & Queries list (Light)
3. **Inspect every generated PNG screenshot visually as an image.** Fix any clipping, mid-word wrapping, misalignment, overflow, low contrast, or stale error state, then re-capture and re-inspect before shipping.
