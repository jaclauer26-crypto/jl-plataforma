// Exportação completa do banco em JSON, gravada no R2 (pasta backups/) e restaurável pelo script tools/restaurar-backup.mjs.
// Sessões e códigos de login ficam de fora: são temporários e sensíveis.
export const TABELAS = ['configuracoes', 'categorias', 'itens_catalogo', 'perguntas', 'questionario_versoes', 'clientes', 'usuarios',
  'briefings', 'respostas', 'anexos', 'calculos', 'auditoria'];

export async function gerarBackup(db: D1Database, ambiente: string) {
  const dados: Record<string, unknown[]> = {};
  for (const t of TABELAS) dados[t] = (await db.prepare(`SELECT * FROM ${t}`).all()).results;
  return { formato: 'jl-backup-1', ambiente, gerado_em: new Date().toISOString(), tabelas: dados };
}

export async function gravarBackup(db: D1Database, r2: R2Bucket, ambiente: string, retencaoDias = 30) {
  const b = await gerarBackup(db, ambiente);
  const chave = `backups/${b.gerado_em.slice(0, 10)}/jl-${ambiente}-${b.gerado_em.replace(/[:.]/g, '-')}.json`;
  await r2.put(chave, JSON.stringify(b), { httpMetadata: { contentType: 'application/json' } });
  // Retenção: apaga backups mais antigos que o limite.
  const limite = new Date(Date.now() - retencaoDias * 86400000).toISOString().slice(0, 10);
  const lista = await r2.list({ prefix: 'backups/' });
  for (const o of lista.objects) if (o.key.slice(8, 18) < limite) await r2.delete(o.key);
  return { chave, linhas: Object.fromEntries(Object.entries(b.tabelas).map(([k, v]) => [k, v.length])) };
}
