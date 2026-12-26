import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { CFDASH_VERSION } from "../src/node-entry.js";

const cliPath = path.resolve(import.meta.dirname, "..", "bin", "cfdash.js");

describe("cfdash CLI", () => {
  it("prints version", () => {
    const out = execFileSync(process.execPath, [cliPath, "--version"], { encoding: "utf8" }).trim();
    assert.equal(out, CFDASH_VERSION);
  });

  it("scaffolds a valid Cloudflare Worker project with init", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cfdash-init-"));
    try {
      execFileSync(
        process.execPath,
        [
          cliPath,
          "init",
          tmp,
          "--name",
          "demo-dash",
          "--gcp-project",
          "my-gcp-project",
          "--gcp-provider",
          "projects/123456789012/locations/global/workloadIdentityPools/workers/providers/cloudflare",
          "--gcp-service-account",
          "reader@my-gcp-project.iam.gserviceaccount.com",
        ],
        { encoding: "utf8" },
      );
      const wrangler = fs.readFileSync(path.join(tmp, "wrangler.jsonc"), "utf8");
      const entry = fs.readFileSync(path.join(tmp, "src", "index.js"), "utf8");
      const pkg = JSON.parse(fs.readFileSync(path.join(tmp, "package.json"), "utf8"));

      assert.ok(wrangler.includes('"name": "demo-dash"'));
      assert.ok(wrangler.includes('"new_sqlite_classes": ["CfdashStore"]'));
      assert.ok(wrangler.includes('"binding": "ANALYTICS_SQL"'));
      assert.ok(wrangler.includes('"CFDASH_GCP_PROJECT": "my-gcp-project"'));
      assert.ok(wrangler.includes('"service_account": "reader@my-gcp-project.iam.gserviceaccount.com"'));
      assert.ok(entry.includes('export { CfdashStore, default } from "cfdash/worker";'));
      assert.equal(pkg.dependencies.cfdash, `^${CFDASH_VERSION}`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("prints hardened GCP WIF gcloud commands with /federated issuer and exact sub match", () => {
    const out = execFileSync(
      process.execPath,
      [
        cliPath,
        "print-gcp-wif",
        "--account-id",
        "00000000000000000000000000000000",
        "--worker-id",
        "worker-abc123",
        "--gcp-project",
        "my-gcp-project",
        "--gcp-project-number",
        "123456789012",
        "--gcp-service-account",
        "reader@my-gcp-project.iam.gserviceaccount.com",
        "--dataset",
        "my_dataset",
      ],
      { encoding: "utf8" },
    );
    assert.ok(out.includes("https://oidc.cloudflare.com/accounts/00000000000000000000000000000000/federated"));
    assert.ok(out.includes("assertion.sub == 'worker:worker-abc123' && assertion.execution == 'deployed'"));
    assert.ok(out.includes("roles/iam.workloadIdentityUser"));
    assert.ok(out.includes("reader@my-gcp-project.iam.gserviceaccount.com"));
    assert.ok(out.includes("roles/bigquery.jobUser"));
    assert.ok(out.includes("roles/bigquery.dataViewer"));
    assert.ok(out.includes("my-gcp-project:my_dataset"));
  });
});
