export const DS_LABELS = {
  bigquery: "BigQuery (OIDC)",
  cloudflare_sql: "Cloudflare SQL (Binding)",
  cloudflare_log_explorer: "Log Explorer (REST)",
};

export const DS_SHORT = {
  bigquery: "BigQuery",
  cloudflare_sql: "CF SQL",
  cloudflare_log_explorer: "LogExp",
};

export async function api(path, opts = {}) {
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
    const err = new Error(data?.error || `HTTP ${res.status}`);
    err.hint = data?.hint;
    err.code = data?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(Number(bytes))) return null;
  const n = Number(bytes);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRelTime(iso) {
  if (!iso) return "Never";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${Math.max(sec, 0)}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export function formatNumber(value, decimals = null) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? "");
  if (decimals !== null && decimals !== undefined && decimals !== "") {
    return num.toLocaleString(undefined, {
      minimumFractionDigits: Number(decimals),
      maximumFractionDigits: Number(decimals),
    });
  }
  if (Math.abs(num) >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  }
  if (Math.abs(num) >= 10_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return Number.isInteger(num)
    ? num.toLocaleString()
    : num.toLocaleString(undefined, { maximumFractionDigits: 3 });
}

export function extractSqlParamNamesLocal(sql) {
  const found = [];
  const seen = new Set();
  const re = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;
  let match;
  while ((match = re.exec(String(sql || ""))) !== null) {
    if (!seen.has(match[1])) {
      seen.add(match[1]);
      found.push(match[1]);
    }
  }
  return found;
}

export function syncParameterDefs(sql, existingDefs) {
  const names = extractSqlParamNamesLocal(sql);
  const map = new Map((existingDefs || []).map((d) => [d.name, d]));
  return names.map(
    (name) =>
      map.get(name) || {
        name,
        label: name,
        type: "text",
        defaultValue: "",
        options: [],
        required: true,
      },
  );
}

export function downloadBlob(filename, content, mimeType) {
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

export function resultToCsv(result) {
  const cols = (result?.columns || []).map((c) => c.name);
  const esc = (v) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map(esc).join(",")];
  for (const row of result?.rows || []) {
    lines.push(cols.map((c) => esc(row[c])).join(","));
  }
  return lines.join("\n");
}
