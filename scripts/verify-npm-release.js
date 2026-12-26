import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const expectedVersion = pkg.version;
const expectedSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const expectedTag = expectedVersion.split("+")[0].includes("-") ? "next" : "latest";

const raw = execFileSync(
  "npm",
  [
    "view",
    `${pkg.name}@${expectedVersion}`,
    "version",
    "gitHead",
    "dist-tags",
    "--json",
    "--prefer-online",
    "--registry=https://registry.npmjs.org",
  ],
  { cwd: root, encoding: "utf8" },
);

const info = JSON.parse(raw);
if (info.version !== expectedVersion) {
  throw new Error(`Version mismatch: expected ${expectedVersion}, got ${info.version}`);
}
if (info.gitHead && info.gitHead !== expectedSha) {
  throw new Error(`gitHead mismatch: expected ${expectedSha}, got ${info.gitHead}`);
}
if (info["dist-tags"]?.[expectedTag] !== expectedVersion) {
  throw new Error(`dist-tag "${expectedTag}" mismatch: expected ${expectedVersion}, got ${info["dist-tags"]?.[expectedTag]}`);
}

console.log(`Verified ${pkg.name}@${expectedVersion} (${expectedTag}) ${expectedSha}`);
