import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_JS } from "../src/ui/app-js.js";
import { CHARTS_JS } from "../src/ui/charts-js.js";

const root = path.resolve(import.meta.dirname, "..");

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

const files = [
  ...walkJs(path.join(root, "src")),
  ...walkJs(path.join(root, "bin")),
  ...walkJs(path.join(root, "scripts")),
  ...walkJs(path.join(root, "test")),
];

for (const file of files) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

// Verify embedded frontend ES modules also parse cleanly.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfdash-syntax-"));
try {
  const chartsFile = path.join(tmpDir, "charts.mjs");
  const appFile = path.join(tmpDir, "app.mjs");
  fs.writeFileSync(chartsFile, CHARTS_JS);
  fs.writeFileSync(appFile, APP_JS);
  execFileSync(process.execPath, ["--check", chartsFile], { stdio: "inherit" });
  execFileSync(process.execPath, ["--check", appFile], { stdio: "inherit" });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`Syntax OK (${files.length} files + 2 embedded UI modules)`);
