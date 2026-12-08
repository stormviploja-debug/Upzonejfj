// Aplica migrações incrementais ao D1, em ordem, registrando as já aplicadas. Nunca apaga dados.
// Uso: node scripts/migrate.mjs local|remote
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const target = process.argv[2];
if (!['local', 'remote'].includes(target)) { console.error('Uso: node scripts/migrate.mjs local|remote'); process.exit(1); }
const DB = 'upzone-db';
const flag = `--${target}`;
const wr = (...args) => execFileSync('npx', ['wrangler', 'd1', 'execute', DB, flag, ...args], { encoding: 'utf8' });

wr('--command', 'CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
const applied = new Set(JSON.parse(wr('--json', '--command', 'SELECT name FROM _migrations'))[0].results.map((r) => r.name));
for (const file of fs.readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()) {
  if (applied.has(file)) { console.log('já aplicada:', file); continue; }
  console.log('aplicando:', file);
  wr('--file', `migrations/${file}`);
  wr('--command', `INSERT INTO _migrations (name, applied_at) VALUES ('${file}', '${new Date().toISOString()}')`);
}
console.log('Migrações em dia. Confira em /api/health.');
