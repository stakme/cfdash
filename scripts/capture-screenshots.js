#!/usr/bin/env node
import fsp from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { execFile, spawn, spawnSync } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");

function usage() {
  console.error(`usage: node scripts/capture-screenshots.js [--out screenshots]

Starts a local cfdash preview server with demo data and captures visual QA
screenshots across desktop/tablet and light/dark themes using headless Chrome.
Set CHROME_BIN when Chrome is not on PATH.`);
  process.exit(64);
}

function parseArgs(argv) {
  const out = { outDir: "screenshots" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") {
      out.outDir = argv[++i];
      if (!out.outDir) usage();
    } else if (arg === "--help" || arg === "-h") {
      usage();
    } else {
      usage();
    }
  }
  return out;
}

function resolveChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    "google-chrome",
    "chrome",
    "chromium",
    "chromium-browser",
  ].filter(Boolean);
  for (const candidate of candidates) {
    const result = spawnSync(candidate, ["--version"], { stdio: "ignore" });
    if (!result.error && result.status === 0) return candidate;
  }
  throw new Error("Chrome executable not found. Set CHROME_BIN or install google-chrome/chromium.");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for preview server at ${baseUrl}/health`);
}

async function captureOne({ chrome, baseUrl, outDir, shot }) {
  const file = path.join(outDir, shot.file);
  const url = new URL(shot.route, baseUrl).href;
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--virtual-time-budget=3500",
    `--window-size=${shot.width},${shot.height}`,
    `--screenshot=${file}`,
    url,
  ];
  await execFileAsync(chrome, args, { timeout: 45000, maxBuffer: 2 * 1024 * 1024 });
  return { ...shot, absFile: file };
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let index = 0;
  async function run() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function renderIndex(results) {
  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const cards = results
    .map(
      (r) =>
        `    <figure><figcaption><strong>${esc(r.file)}</strong><br><span>${r.width}x${r.height} — ${esc(r.route)}</span></figcaption><a href="${esc(r.file)}"><img src="${esc(r.file)}" loading="lazy" alt="${esc(r.file)}"></a></figure>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>cfdash visual QA screenshots</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
  h1 { font-size: 20px; margin: 0 0 16px; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 20px; }
  figure { margin: 0; padding: 12px; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; }
  figcaption { font-size: 12px; line-height: 1.45; margin-bottom: 8px; color: #334155; }
  img { width: 100%; height: auto; display: block; border: 1px solid #e2e8f0; border-radius: 4px; }
</style>
</head>
<body>
<h1>cfdash visual QA screenshots</h1>
<main>
${cards}
</main>
</body>
</html>
`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const chrome = resolveChrome();
  const outDir = path.resolve(process.cwd(), options.outDir);
  await fsp.mkdir(outDir, { recursive: true });

  const port = await getFreePort();
  const host = "127.0.0.1";
  const baseUrl = `http://${host}:${port}`;

  const child = spawn(
    process.execPath,
    [path.join(root, "bin", "cfdash.js"), "preview", "--port", String(port), "--host", host],
    {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  let stderrBuf = "";
  child.stderr.on("data", (chunk) => {
    stderrBuf += chunk.toString();
  });

  try {
    await waitForHealth(baseUrl);
    const qRes = await fetch(`${baseUrl}/api/queries`);
    if (!qRes.ok) {
      throw new Error(`GET /api/queries failed with HTTP ${qRes.status}`);
    }
    const qData = await qRes.json();
    const cfQuery = (qData.queries || []).find((q) => q.datasource === "cloudflare_sql");
    if (!cfQuery) {
      throw new Error("Could not locate seeded cloudflare_sql query for screenshot capture.");
    }

    const shots = [
      {
        file: "desktop-light-query-cloudflare.png",
        width: 1440,
        height: 900,
        route: "/queries/new?theme=light&ds=cloudflare_sql&expand=all",
      },
      {
        file: "desktop-light-query-wif-error.png",
        width: 1440,
        height: 900,
        route: "/queries/new?theme=light&ds=bigquery&demoError=wif",
      },
      {
        file: "desktop-dark-query-chart.png",
        width: 1440,
        height: 900,
        route: `/queries/${encodeURIComponent(cfQuery.id)}?theme=dark&viz=viz_cf_bar`,
      },
      {
        file: "desktop-light-query-table.png",
        width: 1440,
        height: 900,
        route: `/queries/${encodeURIComponent(cfQuery.id)}?theme=light&viz=viz_table_default`,
      },
      {
        file: "desktop-light-dashboard.png",
        width: 1440,
        height: 1260,
        route: "/dashboards/overview?theme=light",
      },
      {
        file: "desktop-dark-dashboard.png",
        width: 1440,
        height: 900,
        route: "/dashboards/overview?theme=dark",
      },
      {
        file: "desktop-light-dashboards-list.png",
        width: 1440,
        height: 900,
        route: "/dashboards?theme=light",
      },
      {
        file: "desktop-light-queries-list.png",
        width: 1440,
        height: 900,
        route: "/queries?theme=light",
      },
      {
        file: "tablet-light-dashboard.png",
        width: 768,
        height: 1000,
        route: "/dashboards/overview?theme=light",
      },
    ];

    const results = await mapLimit(shots, 2, (shot) =>
      captureOne({ chrome, baseUrl, outDir, shot }),
    );
    await fsp.writeFile(path.join(outDir, "index.html"), renderIndex(results), "utf8");
    console.log(`Captured ${results.length} screenshots -> ${outDir}`);
  } catch (err) {
    if (stderrBuf) console.error(stderrBuf);
    throw err;
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 2000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
