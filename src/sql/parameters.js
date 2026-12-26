const PARAM_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})?$/;

export const PARAMETER_TYPES = new Set(["text", "number", "date", "datetime", "enum"]);

/**
 * Scan SQL outside comments and record placeholder tokens (`{{ name }}` or `'{{ name }}'`).
 * Ignores placeholders inside SQL comments (`--`, `#`, block comments).
 */
function scanSqlPlaceholders(sql) {
  const tokens = [];
  let i = 0;
  const len = sql.length;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === "-" && next === "-") {
        i += 2;
        while (i < len && sql[i] !== "\n") i += 1;
        continue;
      }
      if (ch === "#") {
        i += 1;
        while (i < len && sql[i] !== "\n") i += 1;
        continue;
      }
      if (ch === "/" && next === "*") {
        i += 2;
        while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) i += 1;
        i += 2;
        continue;
      }
      if (ch === "'") {
        // Detect exact single-quoted placeholder `'{{ name }}'`
        const rest = sql.slice(i);
        const quotedMatch = /^'\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}'/.exec(rest);
        if (quotedMatch) {
          tokens.push({
            start: i,
            end: i + quotedMatch[0].length,
            name: quotedMatch[1],
            raw: quotedMatch[0],
            quoted: true,
          });
          i += quotedMatch[0].length;
          continue;
        }
        inSingle = true;
        i += 1;
        continue;
      }
      if (ch === '"') {
        inDouble = true;
        i += 1;
        continue;
      }
      if (ch === "`") {
        inBacktick = true;
        i += 1;
        continue;
      }
      if (ch === "{" && next === "{") {
        const closeIdx = sql.indexOf("}}", i + 2);
        if (closeIdx === -1) {
          throw new Error(`Unclosed parameter placeholder at offset ${i}`);
        }
        const inner = sql.slice(i + 2, closeIdx).trim();
        if (!PARAM_NAME_RE.test(inner)) {
          throw new Error(`Invalid parameter name "${inner}". Use [a-zA-Z_][a-zA-Z0-9_]*`);
        }
        tokens.push({
          start: i,
          end: closeIdx + 2,
          name: inner,
          raw: sql.slice(i, closeIdx + 2),
          quoted: false,
          inContext: "code",
        });
        i = closeIdx + 2;
        continue;
      }
      i += 1;
      continue;
    }

    // Inside quoted literal/identifier
    if (ch === "\\" && (inSingle || inDouble)) {
      i += 2;
      continue;
    }
    if (inSingle && ch === "'") {
      if (next === "'") {
        i += 2;
        continue;
      }
      inSingle = false;
      i += 1;
      continue;
    }
    if (inDouble && ch === '"') {
      if (next === '"') {
        i += 2;
        continue;
      }
      inDouble = false;
      i += 1;
      continue;
    }
    if (inBacktick && ch === "`") {
      inBacktick = false;
      i += 1;
      continue;
    }
    if (ch === "{" && next === "{") {
      const closeIdx = sql.indexOf("}}", i + 2);
      if (closeIdx !== -1) {
        const inner = sql.slice(i + 2, closeIdx).trim();
        if (!PARAM_NAME_RE.test(inner)) {
          throw new Error(`Invalid parameter name "${inner}". Use [a-zA-Z_][a-zA-Z0-9_]*`);
        }
        throw new Error(
          `Parameter "{{ ${inner} }}" cannot be interpolated inside a partial quoted string or identifier. Write {{ ${inner} }} (or '{{ ${inner} }}') as a standalone value.`,
        );
      }
    }
    i += 1;
  }

  return tokens;
}

export function extractParameterNames(sql) {
  if (typeof sql !== "string" || !sql) {
    return [];
  }
  const tokens = scanSqlPlaceholders(sql);
  const seen = new Set();
  const names = [];
  for (const tok of tokens) {
    if (!seen.has(tok.name)) {
      seen.add(tok.name);
      names.push(tok.name);
    }
  }
  return names;
}

export function normalizeParameterDefinitions(defs) {
  if (!Array.isArray(defs)) {
    return [];
  }
  const seen = new Set();
  const out = [];
  for (const raw of defs) {
    const name = typeof raw?.name === "string" ? raw.name.trim() : "";
    if (!PARAM_NAME_RE.test(name) || seen.has(name)) {
      continue;
    }
    seen.add(name);
    const type = PARAMETER_TYPES.has(raw?.type) ? raw.type : "text";
    const options = Array.isArray(raw?.options)
      ? raw.options.map((v) => String(v)).filter((v) => v.length > 0)
      : [];
    out.push({
      name,
      label: typeof raw?.label === "string" && raw.label.trim() ? raw.label.trim() : name,
      type,
      defaultValue: raw?.defaultValue !== undefined && raw?.defaultValue !== null ? String(raw.defaultValue) : "",
      options,
      required: raw?.required !== false,
    });
  }
  return out;
}

function isValidCalendarDate(dateStr) {
  if (!DATE_RE.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeDatetime(value) {
  const str = String(value).trim();
  if (!DATETIME_RE.test(str)) {
    throw new Error(`Invalid datetime value "${str}". Expected ISO-8601 format (e.g. 2026-12-01T00:00:00Z).`);
  }
  let iso = str.replace(" ", "T");
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(iso)) {
    iso += "Z";
  }
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid datetime value "${str}".`);
  }
  return new Date(parsed).toISOString();
}

export function validateAndCoerceParameterValue(def, rawValue) {
  const value =
    rawValue !== undefined && rawValue !== null && String(rawValue) !== ""
      ? rawValue
      : def.defaultValue;

  if (value === undefined || value === null || String(value) === "") {
    if (def.required) {
      throw new Error(`Missing required parameter "${def.name}".`);
    }
    return { type: def.type, value: null };
  }

  switch (def.type) {
    case "number": {
      const str = String(value).trim();
      if (!/^-?\d+(\.\d+)?$/.test(str)) {
        throw new Error(`Parameter "${def.name}" must be a valid number.`);
      }
      const num = Number(str);
      if (!Number.isFinite(num)) {
        throw new Error(`Parameter "${def.name}" must be a finite number.`);
      }
      return { type: "number", value: num, isInteger: !str.includes(".") && Number.isSafeInteger(num), raw: str };
    }
    case "date": {
      const str = String(value).trim();
      if (!isValidCalendarDate(str)) {
        throw new Error(`Parameter "${def.name}" must be a valid YYYY-MM-DD date.`);
      }
      return { type: "date", value: str };
    }
    case "datetime": {
      return { type: "datetime", value: normalizeDatetime(value) };
    }
    case "enum": {
      const str = String(value);
      if (!Array.isArray(def.options) || def.options.length === 0) {
        throw new Error(`Parameter "${def.name}" is configured as enum but has no allowed options.`);
      }
      if (!def.options.includes(str)) {
        throw new Error(
          `Parameter "${def.name}" value "${str}" is not in allowed options: ${def.options.join(", ")}.`,
        );
      }
      return { type: "enum", value: str };
    }
    case "text":
    default: {
      const str = String(value);
      if (str.includes("\0")) {
        throw new Error(`Parameter "${def.name}" cannot contain NUL bytes.`);
      }
      return { type: "text", value: str };
    }
  }
}

export function resolveParameters(sql, definitions = [], suppliedValues = {}) {
  const usedNames = extractParameterNames(sql);
  const defMap = new Map(normalizeParameterDefinitions(definitions).map((d) => [d.name, d]));
  const resolved = new Map();

  for (const name of usedNames) {
    const def = defMap.get(name) ?? {
      name,
      label: name,
      type: "text",
      defaultValue: "",
      options: [],
      required: true,
    };
    const coerced = validateAndCoerceParameterValue(def, suppliedValues?.[name]);
    resolved.set(name, { def, coerced });
  }

  return { usedNames, resolved, tokens: scanSqlPlaceholders(sql) };
}

function replaceTokens(sql, tokens, replacer) {
  let out = "";
  let cursor = 0;
  for (const tok of tokens) {
    out += sql.slice(cursor, tok.start);
    out += replacer(tok);
    cursor = tok.end;
  }
  out += sql.slice(cursor);
  return out;
}

export function compileForBigQuery(sql, definitions = [], suppliedValues = {}) {
  const { usedNames, resolved, tokens } = resolveParameters(sql, definitions, suppliedValues);
  const query = replaceTokens(sql, tokens, (tok) => `@${tok.name}`);
  const queryParameters = usedNames.map((name) => {
    const { coerced } = resolved.get(name);
    if (coerced.value === null) {
      const bqType =
        coerced.type === "number"
          ? "FLOAT64"
          : coerced.type === "date"
            ? "DATE"
            : coerced.type === "datetime"
              ? "TIMESTAMP"
              : "STRING";
      return {
        name,
        parameterType: { type: bqType },
        parameterValue: {},
      };
    }
    if (coerced.type === "number") {
      if (coerced.isInteger) {
        return {
          name,
          parameterType: { type: "INT64" },
          parameterValue: { value: coerced.raw },
        };
      }
      return {
        name,
        parameterType: { type: "FLOAT64" },
        parameterValue: { value: String(coerced.value) },
      };
    }
    if (coerced.type === "date") {
      return {
        name,
        parameterType: { type: "DATE" },
        parameterValue: { value: coerced.value },
      };
    }
    if (coerced.type === "datetime") {
      return {
        name,
        parameterType: { type: "TIMESTAMP" },
        parameterValue: { value: coerced.value },
      };
    }
    return {
      name,
      parameterType: { type: "STRING" },
      parameterValue: { value: coerced.value },
    };
  });

  return {
    query,
    parameterMode: queryParameters.length > 0 ? "NAMED" : undefined,
    queryParameters: queryParameters.length > 0 ? queryParameters : undefined,
  };
}

export function compileForCloudflareSql(sql, definitions = [], suppliedValues = {}) {
  const { usedNames, resolved, tokens } = resolveParameters(sql, definitions, suppliedValues);
  const query = replaceTokens(sql, tokens, (tok) => `$${tok.name}`);
  const params = {};
  for (const name of usedNames) {
    params[name] = resolved.get(name).coerced.value;
  }
  return {
    query,
    params: usedNames.length > 0 ? params : undefined,
  };
}

function escapeSqlStringLiteral(value) {
  return `'${String(value).replace(/\0/g, "").replace(/'/g, "''")}'`;
}

export function compileForLogExplorerSql(sql, definitions = [], suppliedValues = {}) {
  const { resolved, tokens } = resolveParameters(sql, definitions, suppliedValues);
  const query = replaceTokens(sql, tokens, (tok) => {
    const { coerced } = resolved.get(tok.name);
    if (coerced.value === null) {
      return "NULL";
    }
    if (coerced.type === "number") {
      if (!Number.isFinite(coerced.value)) {
        throw new Error(`Invalid numeric value for parameter "${tok.name}".`);
      }
      return coerced.raw;
    }
    return escapeSqlStringLiteral(coerced.value);
  });
  return { query };
}
