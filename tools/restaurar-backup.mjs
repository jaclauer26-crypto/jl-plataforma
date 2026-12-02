// Converte um backup JSON (painel ou backup diário no R2) em SQL para restaurar num banco D1.
// Uso:
//   node tools/restaurar-backup.mjs caminho/backup.json > restaurar.sql
//   npx wrangler d1 execute jl-teste --remote --file restaurar.sql
// Recomendado: restaurar primeiro num banco vazio de teste e conferir antes de usar em produção.
import { readFileSync } from 'node:fs';

const arq = process.argv[2];
if (!arq) { console.error('Informe o arquivo de backup.'); process.exit(1); }
const b = JSON.parse(readFileSync(arq, 'utf8'));
if (b.formato !== 'jl-backup-1') { console.error('Formato de backup desconhecido.'); process.exit(1); }

const q = v => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
// Ordem respeita as chaves estrangeiras.
const ordem = ['configuracoes', 'categorias', 'itens_catalogo', 'perguntas', 'questionario_versoes', 'clientes', 'usuarios', 'briefings', 'respostas', 'anexos', 'calculos', 'auditoria'];
const out = ['PRAGMA defer_foreign_keys = ON;'];
for (const t of [...ordem].reverse()) out.push(`DELETE FROM ${t};`);
for (const t of ordem) {
  for (const r of b.tabelas[t] || []) {
    const cols = Object.keys(r);
    out.push(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(c => q(r[c])).join(', ')});`);
  }
}
console.log(out.join('\n'));
console.error(`Backup de ${b.gerado_em} (${b.ambiente}): ${ordem.map(t => `${t}=${(b.tabelas[t] || []).length}`).join(', ')}`);
