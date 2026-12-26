export const CHARTS_JS = `const SVG_NS = "http://www.w3.org/2000/svg";
const PALETTE = ["#f48120", "#3b82f6", "#10b981", "#8b5cf6", "#f43f5e", "#06b6d4", "#eab308", "#ec4899"];

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      el.setAttribute(k, String(v));
    }
  }
  return el;
}

function formatNumber(value, decimals = null) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return String(value ?? "");
  }
  if (decimals !== null && decimals !== undefined && decimals !== "") {
    return num.toLocaleString(undefined, {
      minimumFractionDigits: Number(decimals),
      maximumFractionDigits: Number(decimals),
    });
  }
  if (Math.abs(num) >= 1000000) {
    return (num / 1000000).toFixed(2).replace(/\\.00$/, "") + "M";
  }
  if (Math.abs(num) >= 10000) {
    return (num / 1000).toFixed(1).replace(/\\.0$/, "") + "k";
  }
  return Number.isInteger(num) ? num.toLocaleString() : num.toLocaleString(undefined, { maximumFractionDigits: 3 });
}

function shortLabel(val, maxLen = 14) {
  const s = String(val ?? "");
  if (s.length <= maxLen) return s;
  if (/^\\d{4}-\\d{2}-\\d{2}T/.test(s)) {
    return s.slice(5, 16).replace("T", " ");
  }
  return s.slice(0, maxLen - 1) + "…";
}

function getNumericColumns(result) {
  return (result?.columns || [])
    .filter((c) => ["INT64", "INTEGER", "FLOAT64", "FLOAT", "NUMERIC", "BIGNUMERIC", "UINT8", "UINT16", "UINT32", "UINT64"].includes(String(c.type || "").toUpperCase()))
    .map((c) => c.name);
}

function resolveAxes(viz, result) {
  const cols = (result?.columns || []).map((c) => c.name);
  const nums = getNumericColumns(result);
  const opts = viz?.options || {};
  const xCol = opts.xColumn && cols.includes(opts.xColumn) ? opts.xColumn : cols[0] || "";
  let yCols = Array.isArray(opts.yColumns) ? opts.yColumns.filter((c) => cols.includes(c)) : [];
  if (yCols.length === 0) {
    const candidate = nums.find((n) => n !== xCol) || cols.find((c) => c !== xCol) || cols[0];
    if (candidate) yCols = [candidate];
  }
  const groupCol = opts.groupColumn && cols.includes(opts.groupColumn) ? opts.groupColumn : "";
  return { xCol, yCols, groupCol };
}

function buildSeries(rows, xCol, yCols, groupCol, sortOrder) {
  if (!groupCol) {
    let ordered = [...rows];
    if (sortOrder === "asc") ordered.sort((a, b) => Number(a[yCols[0]] || 0) - Number(b[yCols[0]] || 0));
    if (sortOrder === "desc") ordered.sort((a, b) => Number(b[yCols[0]] || 0) - Number(a[yCols[0]] || 0));
    const labels = ordered.map((r) => String(r[xCol] ?? ""));
    const series = yCols.map((yCol, idx) => ({
      name: yCol,
      color: PALETTE[idx % PALETTE.length],
      values: ordered.map((r) => Number(r[yCol]) || 0),
    }));
    return { labels, series };
  }

  const xOrder = [];
  const xSet = new Set();
  const groupMap = new Map();
  const yCol = yCols[0];
  for (const row of rows) {
    const xVal = String(row[xCol] ?? "");
    const gVal = String(row[groupCol] ?? "other");
    if (!xSet.has(xVal)) {
      xSet.add(xVal);
      xOrder.push(xVal);
    }
    if (!groupMap.has(gVal)) {
      groupMap.set(gVal, new Map());
    }
    groupMap.get(gVal).set(xVal, (groupMap.get(gVal).get(xVal) || 0) + (Number(row[yCol]) || 0));
  }
  const series = Array.from(groupMap.entries()).map(([name, m], idx) => ({
    name,
    color: PALETTE[idx % PALETTE.length],
    values: xOrder.map((x) => m.get(x) || 0),
  }));
  return { labels: xOrder, series };
}

function showTooltip(tooltip, container, event, htmlLines) {
  const rect = container.getBoundingClientRect();
  tooltip.innerHTML = "";
  for (const line of htmlLines) {
    const div = document.createElement("div");
    div.textContent = line;
    tooltip.appendChild(div);
  }
  tooltip.style.display = "block";
  const tx = Math.min(Math.max(event.clientX - rect.left + 12, 8), Math.max(rect.width - 170, 8));
  const ty = Math.max(event.clientY - rect.top - 36, 6);
  tooltip.style.left = tx + "px";
  tooltip.style.top = ty + "px";
}

function hideTooltip(tooltip) {
  tooltip.style.display = "none";
}

function renderLegend(parent, items) {
  if (items.length <= 1) return;
  const legend = document.createElement("div");
  legend.className = "chart-legend";
  for (const item of items) {
    const span = document.createElement("span");
    span.className = "legend-item";
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.background = item.color;
    span.appendChild(swatch);
    const label = document.createElement("span");
    label.textContent = item.name;
    span.appendChild(label);
    legend.appendChild(span);
  }
  parent.appendChild(legend);
}

function renderCounter(container, viz, result) {
  const rows = result?.rows || [];
  const cols = (result?.columns || []).map((c) => c.name);
  const opts = viz?.options || {};
  const valueCol = opts.valueColumn && cols.includes(opts.valueColumn) ? opts.valueColumn : (getNumericColumns(result)[0] || cols[0]);
  const mode = opts.counterMode || "first";
  let value = 0;
  if (rows.length > 0 && valueCol) {
    if (mode === "sum") value = rows.reduce((acc, r) => acc + (Number(r[valueCol]) || 0), 0);
    else if (mode === "avg") value = rows.reduce((acc, r) => acc + (Number(r[valueCol]) || 0), 0) / rows.length;
    else if (mode === "count") value = rows.length;
    else if (mode === "last") value = rows[rows.length - 1][valueCol];
    else value = rows[0][valueCol];
  }

  const wrap = document.createElement("div");
  wrap.className = "counter-widget";
  const lbl = document.createElement("div");
  lbl.className = "counter-label";
  lbl.textContent = opts.label || viz?.name || valueCol || "Metric";
  const val = document.createElement("div");
  val.className = "counter-value";
  const formatted = typeof value === "number" || /^-?\\d+(\\.\\d+)?$/.test(String(value ?? ""))
    ? formatNumber(value, opts.decimals)
    : String(value ?? "-");
  val.textContent = (opts.prefix || "") + formatted + (opts.suffix || "");
  wrap.appendChild(lbl);
  wrap.appendChild(val);
  if (opts.sublabel) {
    const sub = document.createElement("div");
    sub.className = "counter-sub";
    sub.textContent = opts.sublabel;
    wrap.appendChild(sub);
  }
  container.appendChild(wrap);
}

function renderBarChart(container, viz, result) {
  const rows = result?.rows || [];
  if (rows.length === 0) {
    container.innerHTML = '<div class="muted" style="padding:24px;text-align:center;">No rows to chart.</div>';
    return;
  }
  const { xCol, yCols, groupCol } = resolveAxes(viz, result);
  const { labels, series } = buildSeries(rows, xCol, yCols, groupCol, viz?.options?.sortOrder || "none");

  const box = document.createElement("div");
  box.className = "chart-box";
  const tooltip = document.createElement("div");
  tooltip.className = "chart-tooltip";

  const width = 640;
  const height = 260;
  const margin = { top: 18, right: 16, bottom: 48, left: 56 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  let maxVal = 0;
  for (const s of series) {
    for (const v of s.values) {
      if (v > maxVal) maxVal = v;
    }
  }
  if (maxVal <= 0) maxVal = 1;

  const svg = svgEl("svg", { viewBox: \`0 0 \${width} \${height}\`, class: "chart-svg", role: "img", "aria-label": viz?.name || "Bar chart" });

  // Horizontal grid + Y labels
  const ticks = 4;
  for (let i = 0; i <= ticks; i += 1) {
    const val = (maxVal / ticks) * i;
    const y = margin.top + plotH - (val / maxVal) * plotH;
    svg.appendChild(svgEl("line", { x1: margin.left, y1: y, x2: width - margin.right, y2: y, stroke: "var(--grid-line)", "stroke-width": 1 }));
    const text = svgEl("text", { x: margin.left - 8, y: y + 4, "text-anchor": "end", fill: "var(--text-dim)", "font-size": 10 });
    text.textContent = formatNumber(val);
    svg.appendChild(text);
  }

  const groupW = plotW / Math.max(labels.length, 1);
  const innerPad = Math.min(groupW * 0.16, 10);
  const barW = Math.max((groupW - innerPad * 2) / Math.max(series.length, 1), 2);
  const labelStep = Math.max(1, Math.ceil(labels.length / 10));

  for (let i = 0; i < labels.length; i += 1) {
    const gx = margin.left + i * groupW + innerPad;
    for (let sIdx = 0; sIdx < series.length; sIdx += 1) {
      const s = series[sIdx];
      const v = s.values[i] || 0;
      const barH = Math.max((Math.max(v, 0) / maxVal) * plotH, 0);
      const bx = gx + sIdx * barW;
      const by = margin.top + plotH - barH;
      const rect = svgEl("rect", { x: bx, y: by, width: Math.max(barW - 1, 1), height: barH, rx: 2, fill: s.color });
      rect.addEventListener("mousemove", (ev) => showTooltip(tooltip, box, ev, [\`\${labels[i]}\`, \`\${s.name}: \${formatNumber(v)}\`]));
      rect.addEventListener("mouseleave", () => hideTooltip(tooltip));
      svg.appendChild(rect);
    }
    if (i % labelStep === 0 || i === labels.length - 1) {
      const tx = margin.left + i * groupW + groupW / 2;
      const ty = height - margin.bottom + 18;
      const lbl = svgEl("text", { x: tx, y: ty, "text-anchor": "middle", fill: "var(--text-dim)", "font-size": 10 });
      lbl.textContent = shortLabel(labels[i], 12);
      svg.appendChild(lbl);
    }
  }

  box.appendChild(svg);
  box.appendChild(tooltip);
  renderLegend(box, series);
  container.appendChild(box);
}

function renderLineOrAreaChart(container, viz, result, isArea = false) {
  const rows = result?.rows || [];
  if (rows.length === 0) {
    container.innerHTML = '<div class="muted" style="padding:24px;text-align:center;">No rows to chart.</div>';
    return;
  }
  const { xCol, yCols, groupCol } = resolveAxes(viz, result);
  const { labels, series } = buildSeries(rows, xCol, yCols, groupCol, "none");

  const box = document.createElement("div");
  box.className = "chart-box";
  const tooltip = document.createElement("div");
  tooltip.className = "chart-tooltip";

  const width = 640;
  const height = 260;
  const margin = { top: 18, right: 40, bottom: 48, left: 56 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  let maxVal = 0;
  for (const s of series) {
    for (const v of s.values) {
      if (v > maxVal) maxVal = v;
    }
  }
  if (maxVal <= 0) maxVal = 1;

  const svg = svgEl("svg", { viewBox: \`0 0 \${width} \${height}\`, class: "chart-svg", role: "img", "aria-label": viz?.name || "Line chart" });

  const ticks = 4;
  for (let i = 0; i <= ticks; i += 1) {
    const val = (maxVal / ticks) * i;
    const y = margin.top + plotH - (val / maxVal) * plotH;
    svg.appendChild(svgEl("line", { x1: margin.left, y1: y, x2: width - margin.right, y2: y, stroke: "var(--grid-line)", "stroke-width": 1 }));
    const text = svgEl("text", { x: margin.left - 8, y: y + 4, "text-anchor": "end", fill: "var(--text-dim)", "font-size": 10 });
    text.textContent = formatNumber(val);
    svg.appendChild(text);
  }

  const xPos = (i) => labels.length <= 1 ? margin.left + plotW / 2 : margin.left + (i / (labels.length - 1)) * plotW;
  const yPos = (v) => margin.top + plotH - (Math.max(v, 0) / maxVal) * plotH;

  for (const s of series) {
    const pts = s.values.map((v, i) => [xPos(i), yPos(v)]);
    const lineD = pts.map(([x, y], i) => \`\${i === 0 ? "M" : "L"}\${x.toFixed(1)},\${y.toFixed(1)}\`).join(" ");
    if (isArea && pts.length > 0) {
      const baseY = margin.top + plotH;
      const areaD = \`\${lineD} L\${pts[pts.length - 1][0].toFixed(1)},\${baseY.toFixed(1)} L\${pts[0][0].toFixed(1)},\${baseY.toFixed(1)} Z\`;
      svg.appendChild(svgEl("path", { d: areaD, fill: s.color, "fill-opacity": 0.16 }));
    }
    svg.appendChild(svgEl("path", { d: lineD, fill: "none", stroke: s.color, "stroke-width": 2.2, "stroke-linejoin": "round", "stroke-linecap": "round" }));

    for (let i = 0; i < pts.length; i += 1) {
      const [cx, cy] = pts[i];
      const dot = svgEl("circle", { cx, cy, r: labels.length > 35 ? 2.5 : 3.8, fill: s.color, stroke: "var(--bg-card)", "stroke-width": 1.2 });
      dot.addEventListener("mousemove", (ev) => showTooltip(tooltip, box, ev, [labels[i], \`\${s.name}: \${formatNumber(s.values[i])}\`]));
      dot.addEventListener("mouseleave", () => hideTooltip(tooltip));
      svg.appendChild(dot);
    }
  }

  const labelStep = Math.max(1, Math.ceil(labels.length / 8));
  for (let i = 0; i < labels.length; i += labelStep) {
    const lbl = svgEl("text", { x: xPos(i), y: height - margin.bottom + 18, "text-anchor": "middle", fill: "var(--text-dim)", "font-size": 10 });
    lbl.textContent = shortLabel(labels[i], 14);
    svg.appendChild(lbl);
  }

  box.appendChild(svg);
  box.appendChild(tooltip);
  renderLegend(box, series);
  container.appendChild(box);
}

function renderPieChart(container, viz, result) {
  const rows = result?.rows || [];
  if (rows.length === 0) {
    container.innerHTML = '<div class="muted" style="padding:24px;text-align:center;">No rows to chart.</div>';
    return;
  }
  const { xCol, yCols } = resolveAxes(viz, result);
  const yCol = yCols[0];
  const slices = rows
    .map((r, i) => ({
      name: String(r[xCol] ?? \`Row \${i + 1}\`),
      value: Math.max(Number(r[yCol]) || 0, 0),
      color: PALETTE[i % PALETTE.length],
    }))
    .filter((s) => s.value > 0)
    .slice(0, 12);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) {
    container.innerHTML = '<div class="muted" style="padding:24px;text-align:center;">All values are zero.</div>';
    return;
  }

  const box = document.createElement("div");
  box.className = "chart-box";
  const tooltip = document.createElement("div");
  tooltip.className = "chart-tooltip";
  const svg = svgEl("svg", { viewBox: "0 0 320 220", class: "chart-svg", role: "img", "aria-label": viz?.name || "Pie chart" });

  const cx = 160;
  const cy = 110;
  const r = 82;
  const innerR = 46;
  let angle = -Math.PI / 2;

  for (const s of slices) {
    const frac = s.value / total;
    const sweep = frac * Math.PI * 2;
    if (frac >= 0.9999) {
      const circle = svgEl("circle", { cx, cy, r: (r + innerR) / 2, fill: "none", stroke: s.color, "stroke-width": r - innerR });
      circle.addEventListener("mousemove", (ev) => showTooltip(tooltip, box, ev, [s.name, \`\${formatNumber(s.value)} (100%)\`]));
      circle.addEventListener("mouseleave", () => hideTooltip(tooltip));
      svg.appendChild(circle);
      break;
    }
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(angle + sweep);
    const y2 = cy + r * Math.sin(angle + sweep);
    const x3 = cx + innerR * Math.cos(angle + sweep);
    const y3 = cy + innerR * Math.sin(angle + sweep);
    const x4 = cx + innerR * Math.cos(angle);
    const y4 = cy + innerR * Math.sin(angle);
    const largeArc = sweep > Math.PI ? 1 : 0;
    const d = [
      \`M \${x1.toFixed(2)} \${y1.toFixed(2)}\`,
      \`A \${r} \${r} 0 \${largeArc} 1 \${x2.toFixed(2)} \${y2.toFixed(2)}\`,
      \`L \${x3.toFixed(2)} \${y3.toFixed(2)}\`,
      \`A \${innerR} \${innerR} 0 \${largeArc} 0 \${x4.toFixed(2)} \${y4.toFixed(2)}\`,
      "Z",
    ].join(" ");
    const path = svgEl("path", { d, fill: s.color, stroke: "var(--bg-card)", "stroke-width": 1.5 });
    path.addEventListener("mousemove", (ev) => showTooltip(tooltip, box, ev, [s.name, \`\${formatNumber(s.value)} (\${(frac * 100).toFixed(1)}%)\`]));
    path.addEventListener("mouseleave", () => hideTooltip(tooltip));
    svg.appendChild(path);
    angle += sweep;
  }

  const centerText = svgEl("text", { x: cx, y: cy + 5, "text-anchor": "middle", fill: "var(--text)", "font-size": 16, "font-weight": 700 });
  centerText.textContent = formatNumber(total);
  svg.appendChild(centerText);

  box.appendChild(svg);
  box.appendChild(tooltip);
  renderLegend(box, slices.map((s) => ({ name: \`\${shortLabel(s.name, 16)} (\${((s.value / total) * 100).toFixed(0)}%)\`, color: s.color })));
  container.appendChild(box);
}

function renderDataTable(container, result, opts = {}) {
  const rows = result?.rows || [];
  const columns = result?.columns || [];
  if (columns.length === 0) {
    container.innerHTML = '<div class="muted" style="padding:20px;text-align:center;">Query returned no columns.</div>';
    return;
  }

  const numericCols = new Set(getNumericColumns(result));
  let search = "";
  let sortCol = null;
  let sortDir = 1;
  let page = 0;
  const pageSize = opts.compact ? 15 : 50;

  const root = document.createElement("div");
  const controls = document.createElement("div");
  controls.className = "table-controls";
  const filterInput = document.createElement("input");
  filterInput.type = "search";
  filterInput.placeholder = "Filter rows...";
  filterInput.style.width = opts.compact ? "150px" : "220px";
  const pageInfo = document.createElement("div");
  pageInfo.className = "inline-row muted";
  pageInfo.style.fontSize = "12px";

  controls.appendChild(filterInput);
  controls.appendChild(pageInfo);
  if (!opts.compact || rows.length > 10) {
    root.appendChild(controls);
  }

  const wrap = document.createElement("div");
  wrap.className = "data-table-wrap";
  const table = document.createElement("table");
  table.className = "data-table";
  wrap.appendChild(table);
  root.appendChild(wrap);
  container.appendChild(root);

  function draw() {
    let filtered = rows;
    if (search) {
      const needle = search.toLowerCase();
      filtered = rows.filter((r) => columns.some((c) => String(r[c.name] ?? "").toLowerCase().includes(needle)));
    }
    if (sortCol) {
      filtered = [...filtered].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * sortDir;
        return String(av).localeCompare(String(bv)) * sortDir;
      });
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (page >= totalPages) page = totalPages - 1;
    const slice = filtered.slice(page * pageSize, (page + 1) * pageSize);

    table.innerHTML = "";
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    for (const col of columns) {
      const th = document.createElement("th");
      const arrow = sortCol === col.name ? (sortDir > 0 ? " ▲" : " ▼") : "";
      th.textContent = col.name + arrow;
      th.title = \`\${col.name} (\${col.type})\`;
      th.addEventListener("click", () => {
        if (sortCol === col.name) sortDir *= -1;
        else { sortCol = col.name; sortDir = 1; }
        draw();
      });
      tr.appendChild(th);
    }
    thead.appendChild(tr);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const row of slice) {
      const rTr = document.createElement("tr");
      for (const col of columns) {
        const td = document.createElement("td");
        const val = row[col.name];
        if (numericCols.has(col.name) || typeof val === "number") {
          td.className = "num";
        }
        td.textContent = val === null || val === undefined ? "—" : typeof val === "object" ? JSON.stringify(val) : String(val);
        rTr.appendChild(td);
      }
      tbody.appendChild(rTr);
    }
    table.appendChild(tbody);

    pageInfo.innerHTML = "";
    const countSpan = document.createElement("span");
    countSpan.textContent = \`\${filtered.length} rows\${totalPages > 1 ? \` · Page \${page + 1}/\${totalPages}\` : ""}\`;
    pageInfo.appendChild(countSpan);
    if (totalPages > 1) {
      const prev = document.createElement("button");
      prev.type = "button";
      prev.className = "btn btn-xs";
      prev.textContent = "Prev";
      prev.disabled = page === 0;
      prev.addEventListener("click", () => { page -= 1; draw(); });
      const next = document.createElement("button");
      next.type = "button";
      next.className = "btn btn-xs";
      next.textContent = "Next";
      next.disabled = page >= totalPages - 1;
      next.addEventListener("click", () => { page += 1; draw(); });
      pageInfo.appendChild(prev);
      pageInfo.appendChild(next);
    }
  }

  filterInput.addEventListener("input", () => {
    search = filterInput.value.trim();
    page = 0;
    draw();
  });

  draw();
}

export function renderVisualization(container, viz, result, opts = {}) {
  container.innerHTML = "";
  if (!result) {
    container.innerHTML = '<div class="muted" style="padding:24px;text-align:center;">No result yet. Click Refresh or Run.</div>';
    return;
  }
  const type = viz?.type || "table";
  if (type === "counter") return renderCounter(container, viz, result);
  if (type === "bar") return renderBarChart(container, viz, result);
  if (type === "line") return renderLineOrAreaChart(container, viz, result, false);
  if (type === "area") return renderLineOrAreaChart(container, viz, result, true);
  if (type === "pie") return renderPieChart(container, viz, result);
  return renderDataTable(container, result, opts);
}
`;
