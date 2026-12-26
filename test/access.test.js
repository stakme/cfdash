import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  clearAccessJwksCache,
  createCfdashWorker,
  verifyAccessJwt,
} from "../src/node-entry.js";

function toBase64Url(input) {
  const bytes = input instanceof Uint8Array ? input : new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function generateRsaKey(kid) {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return {
    kid,
    privateKey: pair.privateKey,
    publicJwk: { ...publicJwk, kid, alg: "RS256", use: "sig" },
  };
}

async function signJwt(privateKey, kid, payload, alg = "RS256") {
  const header = toBase64Url(JSON.stringify({ alg, typ: "JWT", kid }));
  const body = toBase64Url(JSON.stringify(payload));
  const data = new TextEncoder().encode(`${header}.${body}`);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, data));
  return `${header}.${body}.${toBase64Url(sig)}`;
}

describe("Cloudflare Access JWT verification", () => {
  const TEAM_DOMAIN = "https://example-team.cloudflareaccess.com";
  const AUD = "aud-tag-123456";

  beforeEach(() => {
    clearAccessJwksCache();
  });

  it("verifies a valid RS256 Access JWT and enforces allowed email", async () => {
    const key = await generateRsaKey("kid-1");
    const nowSec = Math.floor(Date.now() / 1000);
    const token = await signJwt(key.privateKey, key.kid, {
      iss: TEAM_DOMAIN,
      aud: [AUD],
      email: "Alice@Example.com",
      sub: "user-1",
      iat: nowSec - 10,
      nbf: nowSec - 10,
      exp: nowSec + 3600,
    });

    let fetches = 0;
    const fetchImpl = async (url) => {
      assert.equal(url, `${TEAM_DOMAIN}/cdn-cgi/access/certs`);
      fetches += 1;
      return new Response(JSON.stringify({ keys: [key.publicJwk] }), { status: 200 });
    };

    const okRes = await verifyAccessJwt(token, {
      teamDomain: TEAM_DOMAIN,
      audience: AUD,
      allowedEmails: ["alice@example.com"],
      fetchImpl,
      nowMs: nowSec * 1000,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.user.email, "alice@example.com");
    assert.equal(fetches, 1);

    // Second call uses cached JWKS.
    const cachedRes = await verifyAccessJwt(token, {
      teamDomain: TEAM_DOMAIN,
      audience: AUD,
      allowedEmails: ["alice@example.com"],
      fetchImpl,
      nowMs: nowSec * 1000 + 1000,
    });
    assert.equal(cachedRes.ok, true);
    assert.equal(fetches, 1);

    // Disallowed email is rejected.
    const deniedEmail = await verifyAccessJwt(token, {
      teamDomain: TEAM_DOMAIN,
      audience: AUD,
      allowedEmails: ["bob@example.com"],
      fetchImpl,
      nowMs: nowSec * 1000 + 1000,
    });
    assert.equal(deniedEmail.ok, false);
    assert.equal(deniedEmail.status, 403);
  });

  it("refetches JWKS once on unknown kid (key rotation)", async () => {
    const key1 = await generateRsaKey("kid-old");
    const key2 = await generateRsaKey("kid-new");
    const nowSec = Math.floor(Date.now() / 1000);
    let fetches = 0;
    const fetchImpl = async () => {
      fetches += 1;
      const keys = fetches === 1 ? [key1.publicJwk] : [key1.publicJwk, key2.publicJwk];
      return new Response(JSON.stringify({ keys }), { status: 200 });
    };

    const t1 = await signJwt(key1.privateKey, key1.kid, {
      iss: TEAM_DOMAIN,
      aud: AUD,
      email: "alice@example.com",
      exp: nowSec + 300,
    });
    const r1 = await verifyAccessJwt(t1, { teamDomain: TEAM_DOMAIN, audience: AUD, fetchImpl, nowMs: nowSec * 1000 });
    assert.equal(r1.ok, true);
    assert.equal(fetches, 1);

    const t2 = await signJwt(key2.privateKey, key2.kid, {
      iss: TEAM_DOMAIN,
      aud: AUD,
      email: "alice@example.com",
      exp: nowSec + 300,
    });
    const r2 = await verifyAccessJwt(t2, { teamDomain: TEAM_DOMAIN, audience: AUD, fetchImpl, nowMs: nowSec * 1000 });
    assert.equal(r2.ok, true);
    assert.equal(fetches, 2);
  });

  it("rejects expired tokens, wrong audience, wrong issuer, and tampered signatures", async () => {
    const key = await generateRsaKey("kid-sec");
    const nowSec = Math.floor(Date.now() / 1000);
    const fetchImpl = async () => new Response(JSON.stringify({ keys: [key.publicJwk] }), { status: 200 });

    const expired = await signJwt(key.privateKey, key.kid, {
      iss: TEAM_DOMAIN,
      aud: AUD,
      exp: nowSec - 120,
    });
    assert.equal((await verifyAccessJwt(expired, { teamDomain: TEAM_DOMAIN, audience: AUD, fetchImpl, nowMs: nowSec * 1000 })).ok, false);

    const wrongAud = await signJwt(key.privateKey, key.kid, {
      iss: TEAM_DOMAIN,
      aud: "other-aud",
      exp: nowSec + 300,
    });
    assert.equal((await verifyAccessJwt(wrongAud, { teamDomain: TEAM_DOMAIN, audience: AUD, fetchImpl, nowMs: nowSec * 1000 })).ok, false);

    const wrongIss = await signJwt(key.privateKey, key.kid, {
      iss: "https://evil.cloudflareaccess.com",
      aud: AUD,
      exp: nowSec + 300,
    });
    assert.equal((await verifyAccessJwt(wrongIss, { teamDomain: TEAM_DOMAIN, audience: AUD, fetchImpl, nowMs: nowSec * 1000 })).ok, false);

    const valid = await signJwt(key.privateKey, key.kid, {
      iss: TEAM_DOMAIN,
      aud: AUD,
      email: "alice@example.com",
      exp: nowSec + 300,
    });
    const parts = valid.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
    assert.equal((await verifyAccessJwt(tampered, { teamDomain: TEAM_DOMAIN, audience: AUD, fetchImpl, nowMs: nowSec * 1000 })).ok, false);
  });

  it("allows /health publicly and blocks dev bypass on non-loopback hostnames", async () => {
    const worker = createCfdashWorker();
    const healthRes = await worker.fetch(new Request("https://dash.example.com/health"), {});
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, "cfdash");

    const bypassProd = await worker.fetch(new Request("https://dash.example.com/api/me"), {
      CFDASH_DEV_BYPASS_ACCESS: "true",
    });
    assert.equal(bypassProd.status, 403);

    const bypassLocal = await worker.fetch(new Request("http://127.0.0.1:8787/api/me"), {
      CFDASH_DEV_BYPASS_ACCESS: "true",
      CFDASH_DEV_EMAIL: "local@example.com",
    });
    assert.equal(bypassLocal.status, 200);
    const me = await bypassLocal.json();
    assert.equal(me.email, "local@example.com");
    assert.equal(me.bypass, true);
  });
});
