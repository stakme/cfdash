import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.resolve(import.meta.dirname, "..");

// Stored obfuscated so this public test file itself contains no literal private identifiers.
const FORBIDDEN_B64 = [
  "c3Rhay5tZQ==",
  "c3Rha21lLWluZnJh",
  "NDQ5MTU0MzgwNw==",
  "OWY3ODZjZDUzMjJiNDM5ZDc5MmZkYjVkMjU3NWE4YWM=",
  "NGZlOGM4ZDhhOWQ0YmQ5MzU1NGI4ZGU3Njc2MjgyMmI=",
  "Y2tjay5hcHA=",
  "Y2tjay5qcA==",
  "Y2tja2pw",
  "Y2tjay1wcml2YXRlLWluZnJh",
  "MjM2NzIwMTExMzg=",
  "bWFpbEA=",
  "c3Rhay5tZS5n",
  "Zm9yZ2Vqbw==",
];

const FORBIDDEN = FORBIDDEN_B64.map((s) => Buffer.from(s, "base64").toString("utf8"));

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bghp_[A-Za-z0-9]{20,}\b/,
  /\bnpm_[A-Za-z0-9]{20,}\b/,
  /\bsk-[A-Za-z0-9]{20,}\b/,
];

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "screenshots") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

describe("OSS privacy and secret guard", () => {
  it("contains zero private infrastructure identifiers or secret patterns", () => {
    const files = walkFiles(root);
    const violations = [];
    for (const file of files) {
      const rel = path.relative(root, file);
      const content = fs.readFileSync(file, "utf8");
      const lower = content.toLowerCase();
      for (const token of FORBIDDEN) {
        if (lower.includes(token.toLowerCase())) {
          violations.push(`${rel}: contains forbidden private identifier (${token.length} chars)`);
        }
      }
      for (const pat of SECRET_PATTERNS) {
        if (pat.test(content)) {
          violations.push(`${rel}: matches secret pattern ${pat}`);
        }
      }
    }
    assert.deepEqual(violations, []);
  });
});
