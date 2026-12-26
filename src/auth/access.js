const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;

/** @type {Map<string, { fetchedAt: number, keys: Map<string, CryptoKey> }>} */
const jwksCache = new Map();

export function clearAccessJwksCache() {
  jwksCache.clear();
}

export function normalizeTeamDomain(teamDomain) {
  if (!teamDomain || typeof teamDomain !== "string") {
    return "";
  }
  const trimmed = teamDomain.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return "";
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return "";
    }
    return parsed.origin;
  } catch {
    return "";
  }
}

export function parseAllowedEmails(raw) {
  if (!raw || typeof raw !== "string") {
    return [];
  }
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function isLoopbackHostname(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function base64UrlToUint8Array(input) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLength);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart(segment) {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text);
}

async function importRsaVerifyKey(jwk) {
  if (!jwk || jwk.kty !== "RSA") {
    return null;
  }
  if (jwk.alg && jwk.alg !== "RS256") {
    return null;
  }
  return crypto.subtle.importKey(
    "jwk",
    {
      kty: jwk.kty,
      n: jwk.n,
      e: jwk.e,
      alg: "RS256",
      ext: true,
    },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
}

async function fetchJwks(certsUrl, fetchImpl, nowMs) {
  const response = await fetchImpl(certsUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Cloudflare Access JWKS (${response.status})`);
  }
  const data = await response.json();
  const keys = new Map();
  if (Array.isArray(data?.keys)) {
    for (const jwk of data.keys) {
      if (!jwk?.kid || typeof jwk.kid !== "string") {
        continue;
      }
      const key = await importRsaVerifyKey(jwk);
      if (key) {
        keys.set(jwk.kid, key);
      }
    }
  }
  const entry = { fetchedAt: nowMs, keys };
  jwksCache.set(certsUrl, entry);
  return entry;
}

async function getVerificationKey(certsUrl, kid, fetchImpl, nowMs) {
  let cached = jwksCache.get(certsUrl);
  const isStale = !cached || nowMs - cached.fetchedAt >= JWKS_CACHE_TTL_MS;
  if (isStale) {
    cached = await fetchJwks(certsUrl, fetchImpl, nowMs);
  }
  let key = cached.keys.get(kid);
  if (!key && !isStale) {
    // Key rotation: refetch once on kid miss.
    cached = await fetchJwks(certsUrl, fetchImpl, nowMs);
    key = cached.keys.get(kid);
  }
  return key ?? null;
}

export async function verifyAccessJwt(token, options) {
  const {
    teamDomain,
    audience,
    allowedEmails = [],
    fetchImpl = fetch,
    nowMs = Date.now(),
  } = options;

  const issuer = normalizeTeamDomain(teamDomain);
  if (!issuer) {
    return { ok: false, status: 500, error: "CFDASH_ACCESS_TEAM_DOMAIN is missing or invalid (must be https://...)" };
  }
  if (!audience || typeof audience !== "string") {
    return { ok: false, status: 500, error: "CFDASH_ACCESS_AUD is missing" };
  }
  if (!token || typeof token !== "string") {
    return { ok: false, status: 401, error: "Missing Cf-Access-Jwt-Assertion header" };
  }

  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { ok: false, status: 403, error: "Malformed Access JWT" };
  }

  let header;
  let payload;
  try {
    header = decodeJwtPart(parts[0]);
    payload = decodeJwtPart(parts[1]);
  } catch {
    return { ok: false, status: 403, error: "Unable to decode Access JWT" };
  }

  if (header?.alg !== "RS256") {
    return { ok: false, status: 403, error: `Unsupported JWT algorithm: ${String(header?.alg ?? "none")}` };
  }
  if (!header?.kid || typeof header.kid !== "string") {
    return { ok: false, status: 403, error: "Access JWT missing kid header" };
  }

  const certsUrl = `${issuer}/cdn-cgi/access/certs`;
  let key;
  try {
    key = await getVerificationKey(certsUrl, header.kid, fetchImpl, nowMs);
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : "Failed to load Access signing keys",
    };
  }
  if (!key) {
    return { ok: false, status: 403, error: "Unknown Access JWT signing key (kid)" };
  }

  let signatureValid = false;
  try {
    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = base64UrlToUint8Array(parts[2]);
    signatureValid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      signature,
      signedData,
    );
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) {
    return { ok: false, status: 403, error: "Invalid Access JWT signature" };
  }

  if (payload?.iss !== issuer) {
    return { ok: false, status: 403, error: "Access JWT issuer mismatch" };
  }

  const audList = Array.isArray(payload?.aud)
    ? payload.aud
    : typeof payload?.aud === "string"
      ? [payload.aud]
      : [];
  if (!audList.includes(audience)) {
    return { ok: false, status: 403, error: "Access JWT audience mismatch" };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (typeof payload?.exp !== "number" || payload.exp <= nowSec - CLOCK_SKEW_SECONDS) {
    return { ok: false, status: 403, error: "Access JWT has expired" };
  }
  if (payload?.nbf !== undefined) {
    if (typeof payload.nbf !== "number" || payload.nbf > nowSec + CLOCK_SKEW_SECONDS) {
      return { ok: false, status: 403, error: "Access JWT is not yet valid" };
    }
  }

  const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (allowedEmails.length > 0 && (!email || !allowedEmails.includes(email))) {
    return { ok: false, status: 403, error: "Authenticated email is not in CFDASH_ALLOWED_EMAILS" };
  }

  return {
    ok: true,
    user: {
      email: email || (typeof payload?.sub === "string" ? payload.sub : "authenticated"),
      sub: typeof payload?.sub === "string" ? payload.sub : "",
      bypass: false,
    },
  };
}

export async function authenticateRequest(request, env, options = {}) {
  const url = new URL(request.url);
  if (env?.CFDASH_DEV_BYPASS_ACCESS === "true") {
    if (!isLoopbackHostname(url.hostname)) {
      return {
        ok: false,
        status: 403,
        error: "CFDASH_DEV_BYPASS_ACCESS is only permitted on localhost or 127.0.0.1",
      };
    }
    return {
      ok: true,
      user: {
        email: typeof env.CFDASH_DEV_EMAIL === "string" && env.CFDASH_DEV_EMAIL.trim()
          ? env.CFDASH_DEV_EMAIL.trim().toLowerCase()
          : "dev@localhost",
        sub: "local-dev",
        bypass: true,
      },
    };
  }

  const token = request.headers.get("cf-access-jwt-assertion") ?? "";
  return verifyAccessJwt(token, {
    teamDomain: env?.CFDASH_ACCESS_TEAM_DOMAIN ?? "",
    audience: env?.CFDASH_ACCESS_AUD ?? "",
    allowedEmails: parseAllowedEmails(env?.CFDASH_ALLOWED_EMAILS),
    fetchImpl: options.fetchImpl ?? fetch,
    nowMs: options.nowMs ?? Date.now(),
  });
}

export function validateSameOriginAndJson(request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const reqUrl = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin && origin !== reqUrl.origin) {
    return { ok: false, status: 403, error: "Cross-origin request rejected" };
  }
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return { ok: false, status: 403, error: "Cross-site request rejected" };
  }

  if (method !== "DELETE") {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return { ok: false, status: 415, error: "Content-Type must be application/json" };
    }
  } else {
    const contentLength = request.headers.get("content-length");
    if (contentLength && Number(contentLength) > 0) {
      const contentType = request.headers.get("content-type") ?? "";
      if (!contentType.toLowerCase().includes("application/json")) {
        return { ok: false, status: 415, error: "Content-Type must be application/json" };
      }
    }
  }

  return { ok: true };
}

export function applySecurityHeaders(headers, options = {}) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "same-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  if (options.noStore) {
    headers.set("Cache-Control", "no-store");
  }
  return headers;
}
