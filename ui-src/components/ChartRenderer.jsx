import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Flex, Table, Text, TextField } from "@radix-ui/themes";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { formatNumber } from "../api.js";

const PALETTE = [
  "var(--orange-9)",
  "var(--blue-9)",
  "var(--teal-9)",
  "var(--amber-9)",
  "var(--crimson-9)",
  "var(--cyan-9)",
  "var(--indigo-9)",
  "var(--grass-9)",
];

function shortLabel(val, maxLen = 14) {
  const s = String(val ?? "");
  if (s.length <= maxLen) return s;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s.slice(5, 16).replace("T", " ");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(5);
  return `${s.slice(0, maxLen - 1)}…`;
}

function getNumericColumns(result) {
  return (result?.columns || [])
    .filter((c) =>
      [
        "INT64",
        "INTEGER",
        "FLOAT64",
        "FLOAT",
        "NUMERIC",
        "BIGNUMERIC",
        "UINT8",
        "UINT16",
        "UINT32",
        "UINT64",
      ].includes(String(c.type || "").toUpperCase()),
    )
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
    const ordered = [...rows];
    if (sortOrder === "asc") ordered.sort((a, b) => Number(a[yCols[0]] || 0) - Number(b[yCols[0]] || 0));
    if (sortOrder === "desc") ordered.sort((a, b) => Number(b[yCols[0]] || 0) - Number(a[yCols[0]] || 0));
    return {
      labels: ordered.map((r) => String(r[xCol] ?? "")),
      series: yCols.map((yCol, idx) => ({
        name: yCol,
        color: PALETTE[idx % PALETTE.length],
        values: ordered.map((r) => Number(r[yCol]) || 0),
      })),
    };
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
    if (!groupMap.has(gVal)) groupMap.set(gVal, new Map());
    groupMap.get(gVal).set(xVal, (groupMap.get(gVal).get(xVal) || 0) + (Number(row[yCol]) || 0));
  }
  return {
    labels: xOrder,
    series: Array.from(groupMap.entries()).map(([name, m], idx) => ({
      name,
      color: PALETTE[idx % PALETTE.length],
      values: xOrder.map((x) => m.get(x) || 0),
    })),
  };
}

function useContainerSize(fallbackW = 560, fallbackH = 220) {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: fallbackW, height: fallbackH });
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

function Legend({ items }) {
  if (!items || items.length <= 1) return null;
  return (
    <Flex wrap="wrap" justify="center" gap="3" pt="2">
      {items.map((item) => (
        <Flex key={item.name} align="center" gap="1">
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 2,
              background: item.color,
              flexShrink: 0,
            }}
          />
          <Text size="1" color="gray">{item.name}</Text>
        </Flex>
      ))}
    </Flex>
  );
}

function CounterViz({ viz, result }) {
  const rows = result?.rows || [];
  const cols = (result?.columns || []).map((c) => c.name);
  const opts = viz?.options || {};
  const valueCol = opts.valueColumn && cols.includes(opts.valueColumn) ? opts.valueColumn : getNumericColumns(result)[0] || cols[0];
  const mode = opts.counterMode || "first";
  let value = 0;
  if (rows.length > 0 && valueCol) {
    if (mode === "sum") value = rows.reduce((acc, r) => acc + (Number(r[valueCol]) || 0), 0);
    else if (mode === "avg") value = rows.reduce((acc, r) => acc + (Number(r[valueCol]) || 0), 0) / rows.length;
    else if (mode === "count") value = rows.length;
    else if (mode === "last") value = rows[rows.length - 1][valueCol];
    else value = rows[0][valueCol];
  }
  const formatted =
    typeof value === "number" || /^-?\d+(\.\d+)?$/.test(String(value ?? ""))
      ? formatNumber(value, opts.decimals)
      : String(value ?? "—");

  return (
    <Flex direction="column" align="center" justify="center" gap="1" style={{ height: "100%", minHeight: 130, textAlign: "center" }}>
      <Text size="1" weight="bold" color="gray" style={{ textTransform: "uppercase", letterSpacing: "0.05em" }}>
        {opts.label || viz?.name || valueCol || "Metric"}
      </Text>
      <Text
        weight="bold"
        className="tabular"
        style={{ fontSize: 40, lineHeight: 1.1, letterSpacing: "-0.03em", color: "var(--gray-12)" }}
      >
        {`${opts.prefix || ""}${formatted}${opts.suffix || ""}`}
      </Text>
      {opts.sublabel ? (
        <Text size="1" color="gray">{opts.sublabel}</Text>
      ) : null}
    </Flex>
  );
}

function BarViz({ viz, result }) {
  const [wrapRef, { width, height }] = useContainerSize(560, 220);
  const [tip, setTip] = useState(null);
  const rows = result?.rows || [];
  if (rows.length === 0) {
    return <Text size="2" color="gray" style={{ display: "block", padding: 24, textAlign: "center" }}>No rows to chart.</Text>;
  }
  const { xCol, yCols, groupCol } = resolveAxes(viz, result);
  const { labels, series } = buildSeries(rows, xCol, yCols, groupCol, viz?.options?.sortOrder || "none");

  const margin = { top: 14, right: 16, bottom: 32, left: 52 };
  const plotW = Math.max(width - margin.left - margin.right, 40);
  const plotH = Math.max(height - margin.top - margin.bottom, 40);
  const maxVal = Math.max(1, ...series.flatMap((s) => s.values));
  const ticks = 4;
  const groupW = plotW / Math.max(labels.length, 1);
  const pad = Math.min(groupW * 0.2, 12);
  const barW = Math.max((groupW - pad * 2) / Math.max(series.length, 1), 3);
  const step = Math.max(1, Math.ceil(labels.length / 8));

  return (
    <div className="chart-container">
      <div ref={wrapRef} className="chart-svg-wrap">
        <svg width={width} height={height} style={{ display: "block" }} role="img" aria-label={viz?.name || "Bar chart"}>
          {Array.from({ length: ticks + 1 }, (_, i) => {
            const v = (maxVal / ticks) * i;
            const y = margin.top + plotH - (v / maxVal) * plotH;
            return (
              <g key={i}>
                <line x1={margin.left} y1={y} x2={width - margin.right} y2={y} stroke="var(--gray-a4)" strokeWidth="1" />
                <text x={margin.left - 8} y={y + 4} textAnchor="end" fill="var(--gray-9)" fontSize="11" className="tabular">
                  {formatNumber(v)}
                </text>
              </g>
            );
          })}
          {labels.map((label, i) => {
            const gx = margin.left + i * groupW + pad;
            return (
              <g key={`${label}-${i}`}>
                {series.map((s, sIdx) => {
                  const v = s.values[i] || 0;
                  const h = Math.max((Math.max(v, 0) / maxVal) * plotH, 0);
                  const x = gx + sIdx * barW;
                  const y = margin.top + plotH - h;
                  return (
                    <rect
                      key={s.name}
                      x={x}
                      y={y}
                      width={Math.max(barW - 2, 1)}
                      height={h}
                      rx="3"
                      fill={s.color}
                      onMouseMove={(e) => setTip({ x: e.clientX + 12, y: e.clientY - 36, title: label, value: `${s.name}: ${formatNumber(v)}` })}
                      onMouseLeave={() => setTip(null)}
                    />
                  );
                })}
                {i % step === 0 || i === labels.length - 1 ? (
                  <text x={margin.left + i * groupW + groupW / 2} y={height - 10} textAnchor="middle" fill="var(--gray-9)" fontSize="11">
                    {shortLabel(label, 12)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
      <Legend items={series} />
      {tip ? (
        <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }}>
          <div><strong>{tip.title}</strong></div>
          <div className="tabular">{tip.value}</div>
        </div>
      ) : null}
    </div>
  );
}

function LineOrAreaViz({ viz, result, isArea = false }) {
  const [wrapRef, { width, height }] = useContainerSize(560, 220);
  const [tip, setTip] = useState(null);
  const rows = result?.rows || [];
  if (rows.length === 0) {
    return <Text size="2" color="gray" style={{ display: "block", padding: 24, textAlign: "center" }}>No rows to chart.</Text>;
  }
  const { xCol, yCols, groupCol } = resolveAxes(viz, result);
  const { labels, series } = buildSeries(rows, xCol, yCols, groupCol, "none");

  const margin = { top: 14, right: 28, bottom: 32, left: 52 };
  const plotW = Math.max(width - margin.left - margin.right, 40);
  const plotH = Math.max(height - margin.top - margin.bottom, 40);
  const maxVal = Math.max(1, ...series.flatMap((s) => s.values));
  const ticks = 4;
  const xPos = (i) => (labels.length <= 1 ? margin.left + plotW / 2 : margin.left + (i / (labels.length - 1)) * plotW);
  const yPos = (v) => margin.top + plotH - (Math.max(v, 0) / maxVal) * plotH;
  const step = Math.max(1, Math.ceil(labels.length / 7));

  return (
    <div className="chart-container">
      <div ref={wrapRef} className="chart-svg-wrap">
        <svg width={width} height={height} style={{ display: "block" }} role="img" aria-label={viz?.name || "Line chart"}>
          {Array.from({ length: ticks + 1 }, (_, i) => {
            const v = (maxVal / ticks) * i;
            const y = margin.top + plotH - (v / maxVal) * plotH;
            return (
              <g key={i}>
                <line x1={margin.left} y1={y} x2={width - margin.right} y2={y} stroke="var(--gray-a4)" strokeWidth="1" />
                <text x={margin.left - 8} y={y + 4} textAnchor="end" fill="var(--gray-9)" fontSize="11" className="tabular">
                  {formatNumber(v)}
                </text>
              </g>
            );
          })}
          {series.map((s) => {
            const pts = s.values.map((v, i) => [xPos(i), yPos(v)]);
            const lineD = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
            const baseY = margin.top + plotH;
            const areaD = pts.length > 0 ? `${lineD} L${pts[pts.length - 1][0].toFixed(1)},${baseY.toFixed(1)} L${pts[0][0].toFixed(1)},${baseY.toFixed(1)} Z` : "";
            return (
              <g key={s.name}>
                {isArea && areaD ? <path d={areaD} fill={s.color} fillOpacity="0.14" /> : null}
                <path d={lineD} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
                {pts.map(([cx, cy], i) => (
                  <circle
                    key={i}
                    cx={cx}
                    cy={cy}
                    r={labels.length > 32 ? 2.5 : 3.5}
                    fill={s.color}
                    stroke="var(--color-panel-solid)"
                    strokeWidth="1.5"
                    onMouseMove={(e) => setTip({ x: e.clientX + 12, y: e.clientY - 36, title: labels[i], value: `${s.name}: ${formatNumber(s.values[i])}` })}
                    onMouseLeave={() => setTip(null)}
                  />
                ))}
              </g>
            );
          })}
          {labels.map((label, i) => {
            if (i % step !== 0 && i !== labels.length - 1) return null;
            const anchor = i === labels.length - 1 ? "end" : i === 0 ? "start" : "middle";
            return (
              <text key={`${label}-${i}`} x={xPos(i)} y={height - 10} textAnchor={anchor} fill="var(--gray-9)" fontSize="11">
                {shortLabel(label, 12)}
              </text>
            );
          })}
        </svg>
      </div>
      <Legend items={series} />
      {tip ? (
        <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }}>
          <div><strong>{tip.title}</strong></div>
          <div className="tabular">{tip.value}</div>
        </div>
      ) : null}
    </div>
  );
}

function PieViz({ viz, result }) {
  const [wrapRef, { width, height }] = useContainerSize(280, 200);
  const [tip, setTip] = useState(null);
  const rows = result?.rows || [];
  if (rows.length === 0) {
    return <Text size="2" color="gray" style={{ display: "block", padding: 24, textAlign: "center" }}>No rows to chart.</Text>;
  }
  const { xCol, yCols } = resolveAxes(viz, result);
  const yCol = yCols[0];
  const slices = rows
    .map((r, i) => ({
      name: String(r[xCol] ?? `Row ${i + 1}`),
      value: Math.max(Number(r[yCol]) || 0, 0),
      color: PALETTE[i % PALETTE.length],
    }))
    .filter((s) => s.value > 0)
    .slice(0, 10);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) {
    return <Text size="2" color="gray" style={{ display: "block", padding: 24, textAlign: "center" }}>All values are zero.</Text>;
  }

  const size = Math.min(width, height, 210);
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.max(size / 2 - 10, 40);
  const innerR = r * 0.58;
  let angle = -Math.PI / 2;

  return (
    <div className="chart-container">
      <div ref={wrapRef} className="chart-svg-wrap">
        <svg width={width} height={height} style={{ display: "block" }} role="img" aria-label={viz?.name || "Pie chart"}>
          {slices.map((s) => {
            const frac = s.value / total;
            const sweep = frac * Math.PI * 2;
            const start = angle;
            angle += sweep;
            if (frac >= 0.9999) {
              return (
                <circle
                  key={s.name}
                  cx={cx}
                  cy={cy}
                  r={(r + innerR) / 2}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={r - innerR}
                />
              );
            }
            const x1 = cx + r * Math.cos(start);
            const y1 = cy + r * Math.sin(start);
            const x2 = cx + r * Math.cos(start + sweep);
            const y2 = cy + r * Math.sin(start + sweep);
            const x3 = cx + innerR * Math.cos(start + sweep);
            const y3 = cy + innerR * Math.sin(start + sweep);
            const x4 = cx + innerR * Math.cos(start);
            const y4 = cy + innerR * Math.sin(start);
            const largeArc = sweep > Math.PI ? 1 : 0;
            const d = `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L ${x3.toFixed(2)} ${y3.toFixed(2)} A ${innerR} ${innerR} 0 ${largeArc} 0 ${x4.toFixed(2)} ${y4.toFixed(2)} Z`;
            return (
              <path
                key={s.name}
                d={d}
                fill={s.color}
                stroke="var(--color-panel-solid)"
                strokeWidth="1.5"
                onMouseMove={(e) => setTip({ x: e.clientX + 12, y: e.clientY - 36, title: s.name, value: `${formatNumber(s.value)} (${(frac * 100).toFixed(1)}%)` })}
                onMouseLeave={() => setTip(null)}
              />
            );
          })}
          <text x={cx} y={cy + 5} textAnchor="middle" fill="var(--gray-12)" fontSize="15" fontWeight="700" className="tabular">
            {formatNumber(total)}
          </text>
        </svg>
      </div>
      <Legend items={slices.map((s) => ({ name: `${shortLabel(s.name, 14)} (${((s.value / total) * 100).toFixed(0)}%)`, color: s.color }))} />
      {tip ? (
        <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }}>
          <div><strong>{tip.title}</strong></div>
          <div className="tabular">{tip.value}</div>
        </div>
      ) : null}
    </div>
  );
}

function DataTableViz({ result, compact = false }) {
  const columns = result?.columns || [];
  const rows = result?.rows || [];
  const numericCols = useMemo(() => new Set(getNumericColumns(result)), [result]);
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState(1);
  const [page, setPage] = useState(0);
  const pageSize = compact ? 15 : 50;

  const filtered = useMemo(() => {
    let list = rows;
    const needle = search.trim().toLowerCase();
    if (needle) {
      list = rows.filter((r) => columns.some((c) => String(r[c.name] ?? "").toLowerCase().includes(needle)));
    }
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * sortDir;
        return String(av).localeCompare(String(bv)) * sortDir;
      });
    }
    return list;
  }, [rows, columns, search, sortCol, sortDir]);

  if (columns.length === 0) {
    return <Text size="2" color="gray" style={{ display: "block", padding: 20, textAlign: "center" }}>Query returned no columns.</Text>;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const slice = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);

  return (
    <Flex direction="column" gap="2">
      {!compact || rows.length > 10 ? (
        <Flex align="center" justify="between" gap="2" wrap="wrap">
          <TextField.Root
            size="1"
            placeholder="Filter rows..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            style={{ width: compact ? 160 : 220 }}
          >
            <TextField.Slot>
              <Search size={12} />
            </TextField.Slot>
          </TextField.Root>
          <Flex align="center" gap="2">
            <Text size="1" color="gray" className="tabular">
              {filtered.length} rows{totalPages > 1 ? ` · Page ${safePage + 1}/${totalPages}` : ""}
            </Text>
            {totalPages > 1 ? (
              <>
                <Button variant="surface" color="gray" size="1" disabled={safePage === 0} onClick={() => setPage((p) => p - 1)} style={{ cursor: "pointer" }}>
                  <ChevronLeft size={12} />
                </Button>
                <Button variant="surface" color="gray" size="1" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => p + 1)} style={{ cursor: "pointer" }}>
                  <ChevronRight size={12} />
                </Button>
              </>
            ) : null}
          </Flex>
        </Flex>
      ) : null}

      <div className="data-table-scroll">
        <Table.Root variant="surface" size="1">
          <Table.Header>
            <Table.Row>
              {columns.map((col) => (
                <Table.ColumnHeaderCell
                  key={col.name}
                  onClick={() => {
                    if (sortCol === col.name) setSortDir((d) => d * -1);
                    else {
                      setSortCol(col.name);
                      setSortDir(1);
                    }
                  }}
                  title={`${col.name} (${col.type})`}
                >
                  <Flex align="center" gap="1" justify={numericCols.has(col.name) ? "end" : "start"}>
                    <span>{col.name}</span>
                    {sortCol === col.name ? (sortDir > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />) : null}
                  </Flex>
                </Table.ColumnHeaderCell>
              ))}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {slice.map((row, idx) => (
              <Table.Row key={idx}>
                {columns.map((col) => {
                  const val = row[col.name];
                  const isNum = numericCols.has(col.name) || typeof val === "number";
                  return (
                    <Table.Cell
                      key={col.name}
                      align={isNum ? "right" : "left"}
                      className={isNum ? "mono tabular" : ""}
                    >
                      {val === null || val === undefined ? "—" : typeof val === "object" ? JSON.stringify(val) : String(val)}
                    </Table.Cell>
                  );
                })}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </div>
    </Flex>
  );
}

export function ChartRenderer({ viz, result, compact = false }) {
  if (!result) {
    return (
      <Flex align="center" justify="center" style={{ height: "100%", minHeight: 160 }}>
        <Text size="2" color="gray">No result yet. Click Run or Refresh.</Text>
      </Flex>
    );
  }
  const type = viz?.type || "table";
  if (type === "counter") return <CounterViz viz={viz} result={result} />;
  if (type === "bar") return <BarViz viz={viz} result={result} />;
  if (type === "line") return <LineOrAreaViz viz={viz} result={result} isArea={false} />;
  if (type === "area") return <LineOrAreaViz viz={viz} result={result} isArea />;
  if (type === "pie") return <PieViz viz={viz} result={result} />;
  return <DataTableViz result={result} compact={compact} />;
}
