// Emulação mínima de D1 sobre node:sqlite — só para testes locais da lógica da API.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

export function makeDB(migrations) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = OFF');
  for (const f of migrations) db.exec(fs.readFileSync(f, 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    _run() {
      const s = db.prepare(sql);
      if (/^\s*(select|with)/i.test(sql)) return { rows: s.all(...args), meta: { changes: 0 } };
      const r = s.run(...args);
      return { rows: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
    async first() { return this._run().rows[0] ?? null; },
    async all() { return { results: this._run().rows, success: true }; },
    async run() { const r = this._run(); return { success: true, results: [], meta: r.meta }; },
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
export function makeR2() {
  const m = new Map();
  return { m, async put(k, v, o) { m.set(k, { v, o }); }, async get(k) { const x = m.get(k); return x ? { body: x.v } : null; }, async delete(k) { m.delete(k); } };
}
