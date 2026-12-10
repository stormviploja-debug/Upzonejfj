// Backup do D1 (export SQL) com verificação de integridade. Somente leitura: não restaura nada.
// Uso: node scripts/backup.mjs            -> gera backups/upzone-AAAA-MM-DD.sql + .sha256
//      node scripts/backup.mjs verify     -> confere hash e importa o último backup num SQLite temporário
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dir = 'backups';
fs.mkdirSync(dir, { recursive: true });
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

if (process.argv[2] === 'verify') {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  if (!files.length) { console.error('Nenhum backup encontrado.'); process.exit(1); }
  const f = path.join(dir, files.at(-1));
  const expected = fs.readFileSync(f + '.sha256', 'utf8').split(/\s+/)[0];
  if (sha(f) !== expected) { console.error('FALHA: hash do backup não confere:', f); process.exit(1); }
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(f, 'utf8'));
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all();
  console.log(`OK: ${f} íntegro (hash confere; ${tables.length} tabelas importadas em banco temporário).`);
  process.exit(0);
}
const out = path.join(dir, `upzone-${new Date().toISOString().slice(0, 10)}.sql`);
execFileSync('npx', ['wrangler', 'd1', 'export', 'upzone-db', '--remote', '--output', out], { stdio: 'inherit' });
fs.writeFileSync(out + '.sha256', `${sha(out)}  ${path.basename(out)}\n`);
console.log('Backup gerado:', out, '\nGuarde uma cópia fora do computador (nunca no Git: contém dados de clientes).');
