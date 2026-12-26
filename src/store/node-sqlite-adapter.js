import { DatabaseSync } from "node:sqlite";

class CursorWrapper {
  constructor(rows, columnNames = []) {
    this._rows = rows;
    this._index = 0;
    this.columnNames = columnNames;
    this.rowsRead = rows.length;
  }

  next() {
    if (this._index >= this._rows.length) {
      return { done: true, value: undefined };
    }
    const value = this._rows[this._index];
    this._index += 1;
    return { done: false, value };
  }

  toArray() {
    const rest = this._rows.slice(this._index);
    this._index = this._rows.length;
    return rest;
  }

  one() {
    if (this._rows.length !== 1) {
      throw new Error(`Expected 1 row, got ${this._rows.length}`);
    }
    return this._rows[0];
  }

  raw() {
    const cols = this.columnNames;
    const rows = this._rows.slice(this._index).map((row) => cols.map((c) => row[c]));
    this._index = this._rows.length;
    return {
      toArray: () => rows,
      [Symbol.iterator]: function* () {
        yield* rows;
      },
    };
  }

  [Symbol.iterator]() {
    return {
      next: () => this.next(),
    };
  }
}

export function createNodeSqlStorage(filename = ":memory:") {
  const db = new DatabaseSync(filename);
  return {
    db,
    exec(query, ...bindings) {
      const trimmed = query.trim();
      if (bindings.length === 0 && !/^(SELECT|PRAGMA|WITH)\b/i.test(trimmed)) {
        db.exec(query);
        return new CursorWrapper([], []);
      }
      const stmt = db.prepare(query);
      if (/^(SELECT|PRAGMA|WITH)\b/i.test(trimmed) || /\bRETURNING\b/i.test(trimmed)) {
        const rawRows = stmt.all(...bindings);
        const rows = rawRows.map((row) => ({ ...row }));
        const columnNames = rows.length > 0 ? Object.keys(rows[0]) : [];
        return new CursorWrapper(rows, columnNames);
      }
      stmt.run(...bindings);
      return new CursorWrapper([], []);
    },
  };
}

export function createNodeDurableObjectNamespace(StoreClass, filename = ":memory:") {
  const instances = new Map();
  return {
    idFromName(name) {
      return { toString: () => name, name };
    },
    get(id) {
      const key = typeof id === "string" ? id : id?.name ?? id?.toString?.() ?? "default";
      if (!instances.has(key)) {
        const sql = createNodeSqlStorage(filename);
        const pending = [];
        const ctx = {
          storage: { sql },
          blockConcurrencyWhile(fn) {
            const p = Promise.resolve().then(fn);
            pending.push(p);
            return p;
          },
        };
        const instance = new StoreClass(ctx, {});
        instances.set(key, { instance, pending, sql });
      }
      const entry = instances.get(key);
      return {
        async fetch(request) {
          if (entry.pending.length > 0) {
            await Promise.all(entry.pending.splice(0));
          }
          return entry.instance.fetch(request);
        },
      };
    },
    closeAll() {
      for (const entry of instances.values()) {
        entry.sql.db.close();
      }
      instances.clear();
    },
  };
}
