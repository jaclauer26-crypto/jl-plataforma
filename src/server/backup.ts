// Backup e restauração do banco em JSON (formato jl-backup-1).
// Sessões, códigos de login e links de acesso ficam de fora: são temporários e sensíveis.
export const TABELAS = ['configuracoes', 'categorias', 'itens_catalogo', 'perguntas', 'questionario_versoes', 'clientes', 'usuarios',
  'briefings', 'respostas', 'anexos', 'calculos', 'notificacoes', 'auditoria'];
// Tabelas criadas depois da V01: um backup antigo sem elas continua válido (ficam vazias).
const OPCIONAIS = ['notificacoes'];

const agora = () => new Date().toISOString();
const id = (p: string) => `${p}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

export async function gerarBackup(db: D1Database, ambiente: string) {
  const dados: Record<string, unknown[]> = {};
  for (const t of TABELAS) dados[t] = (await db.prepare(`SELECT * FROM ${t}`).all()).results;
  return { formato: 'jl-backup-1', ambiente, gerado_em: agora(), tabelas: dados };
}

export async function registrarBackup(db: D1Database, tipo: string, status: 'ok' | 'falha', detalhe: string | null, linhas?: Record<string, number>, usuarioId?: string | null) {
  await db.prepare('INSERT INTO backups_registro (id, tipo, status, detalhe, linhas, usuario_id, criado_em) VALUES (?,?,?,?,?,?,?)')
    .bind(id('bkr'), tipo, status, detalhe, linhas ? JSON.stringify(linhas) : null, usuarioId ?? null, agora()).run();
}

export const contar = (b: { tabelas: Record<string, unknown[]> }) => Object.fromEntries(Object.entries(b.tabelas).map(([k, v]) => [k, v.length]));

export async function gravarBackup(db: D1Database, r2: R2Bucket, ambiente: string, retencaoDias = 30) {
  const b = await gerarBackup(db, ambiente);
  const chave = `backups/${b.gerado_em.slice(0, 10)}/jl-${ambiente}-${b.gerado_em.replace(/[:.]/g, '-')}.json`;
  await r2.put(chave, JSON.stringify(b), { httpMetadata: { contentType: 'application/json' } });
  // Retenção: apaga backups mais antigos que o limite.
  const limite = new Date(Date.now() - retencaoDias * 86400000).toISOString().slice(0, 10);
  const lista = await r2.list({ prefix: 'backups/' });
  for (const o of lista.objects) if (o.key.slice(8, 18) < limite) await r2.delete(o.key);
  return { chave, linhas: contar(b) };
}

/* ---------- Restauração ---------- */
type Coluna = { name: string; notnull: number; dflt_value: unknown; pk: number };
async function colunas(db: D1Database, t: string) {
  return ((await db.prepare(`PRAGMA table_info(${t})`).all()).results as unknown as Coluna[]);
}

// Vínculos conferidos antes de restaurar: [tabela, coluna, tabela de destino, coluna de destino].
const VINCULOS: [string, string, string, string][] = [
  ['itens_catalogo', 'categoria_id', 'categorias', 'id'], ['usuarios', 'cliente_id', 'clientes', 'id'],
  ['briefings', 'cliente_id', 'clientes', 'id'], ['briefings', 'versao_id', 'questionario_versoes', 'id'],
  ['respostas', 'briefing_id', 'briefings', 'id'], ['anexos', 'briefing_id', 'briefings', 'id'], ['anexos', 'cliente_id', 'clientes', 'id'],
  ['calculos', 'item_id', 'itens_catalogo', 'id'], ['calculos', 'briefing_id', 'briefings', 'id']
];

export type Validacao = { valido: boolean; erros: string[]; avisos: string[]; atual: Record<string, number>; backup: Record<string, number>; gerado_em?: string; ambiente?: string };

export async function validarBackup(db: D1Database, b: any, ambiente: string): Promise<Validacao> {
  const erros: string[] = [], avisos: string[] = [], atual: Record<string, number> = {}, novo: Record<string, number> = {};
  for (const t of TABELAS) atual[t] = ((await db.prepare(`SELECT COUNT(*) n FROM ${t}`).first()) as any).n;
  if (!b || typeof b !== 'object' || b.formato !== 'jl-backup-1' || !b.tabelas || typeof b.tabelas !== 'object') {
    return { valido: false, erros: ['O arquivo não é um backup da plataforma (formato jl-backup-1).'], avisos, atual, backup: novo };
  }
  if (b.ambiente && b.ambiente !== ambiente) avisos.push(`O backup é do ambiente "${b.ambiente}" e este é o ambiente "${ambiente}".`);
  for (const t of Object.keys(b.tabelas)) if (!TABELAS.includes(t)) erros.push(`Tabela desconhecida no arquivo: ${t}.`);
  const ids: Record<string, Set<unknown>> = {};
  for (const t of TABELAS) {
    const linhas = b.tabelas[t];
    if (linhas === undefined && OPCIONAIS.includes(t)) { novo[t] = 0; avisos.push(`O backup não tem a tabela "${t}" (versão anterior); ela ficará vazia.`); continue; }
    if (!Array.isArray(linhas)) { erros.push(`Tabela "${t}" ausente ou inválida.`); continue; }
    novo[t] = linhas.length;
    const cols = await colunas(db, t), nomes = new Set(cols.map(c => c.name));
    const exigidas = cols.filter(c => c.notnull && c.dflt_value == null && !c.pk).map(c => c.name);
    const pk = cols.filter(c => c.pk).map(c => c.name);
    const vistos = new Set<string>();
    linhas.forEach((l: any, i: number) => {
      if (!l || typeof l !== 'object' || Array.isArray(l)) { erros.push(`${t}, linha ${i + 1}: formato inválido.`); return; }
      for (const k of Object.keys(l)) if (!nomes.has(k)) { erros.push(`${t}: coluna desconhecida "${k}".`); break; }
      for (const k of exigidas) if (l[k] == null) { erros.push(`${t}, linha ${i + 1}: campo obrigatório "${k}" vazio.`); break; }
      for (const [k, v] of Object.entries(l)) if (v !== null && typeof v === 'object') { erros.push(`${t}, linha ${i + 1}: valor inválido em "${k}".`); break; }
      const chave = JSON.stringify(pk.map(k => l[k]));
      if (vistos.has(chave)) erros.push(`${t}: registro repetido (${chave}).`); vistos.add(chave);
    });
    if (pk.length === 1 && pk[0] === 'id') ids[t] = new Set(linhas.map((l: any) => l?.id));
  }
  for (const [t, c, alvo] of VINCULOS) {
    const linhas = b.tabelas[t]; if (!Array.isArray(linhas) || !ids[alvo]) continue;
    const orfaos = linhas.filter((l: any) => l?.[c] != null && !ids[alvo].has(l[c])).length;
    if (orfaos) erros.push(`${t}: ${orfaos} registro(s) apontam para ${alvo} inexistente(s).`);
  }
  if (Array.isArray(b.tabelas.usuarios) && !b.tabelas.usuarios.some((u: any) => u?.papel === 'admin')) avisos.push('O backup não tem nenhum usuário da administração; seu acesso continua pelo e-mail cadastrado no ambiente.');
  return { valido: !erros.length, erros: erros.slice(0, 30), avisos, atual, backup: novo, gerado_em: b.gerado_em, ambiente: b.ambiente };
}

// Divide as linhas em lotes JSON de até ~800 KB: cada lote vira um único INSERT ... SELECT FROM json_each(?).
function lotes(linhas: any[], limite = 800_000) {
  const r: any[][] = []; let atual: any[] = [], tam = 0;
  for (const l of linhas) {
    const n = JSON.stringify(l).length + 1;
    if (atual.length && tam + n > limite) { r.push(atual); atual = []; tam = 0; }
    atual.push(l); tam += n;
  }
  if (atual.length) r.push(atual);
  return r;
}

// Guarda uma cópia do estado atual dentro do próprio banco antes de restaurar (mantém as 5 últimas).
export async function copiaPreventiva(db: D1Database, ambiente: string) {
  const b = await gerarBackup(db, ambiente), texto = JSON.stringify(b), cid = id('prev'), t = agora();
  const partes = []; for (let i = 0; i < texto.length; i += 800_000) partes.push(texto.slice(i, i + 800_000));
  await db.batch(partes.map((p, i) => db.prepare('INSERT INTO backups_preventivos (id, parte, conteudo, criado_em) VALUES (?,?,?,?)').bind(cid, i, p, t)));
  const antigos = (await db.prepare('SELECT DISTINCT id FROM backups_preventivos ORDER BY criado_em DESC LIMIT -1 OFFSET 5').all()).results as any[];
  for (const a of antigos) await db.prepare('DELETE FROM backups_preventivos WHERE id = ?').bind(a.id).run();
  return { id: cid, linhas: contar(b) };
}
export async function lerPreventiva(db: D1Database, pid: string) {
  const ps = (await db.prepare('SELECT conteudo FROM backups_preventivos WHERE id = ? ORDER BY parte').bind(pid).all()).results as any[];
  return ps.length ? JSON.parse(ps.map(p => p.conteudo).join('')) : null;
}
export async function listarPreventivas(db: D1Database) {
  return (await db.prepare('SELECT id, criado_em, SUM(LENGTH(conteudo)) tamanho FROM backups_preventivos GROUP BY id, criado_em ORDER BY criado_em DESC').all()).results;
}

// Substitui todo o conteúdo pelo do backup numa única transação (tudo ou nada).
export async function restaurarBackup(db: D1Database, b: any, manter?: { id: string; email: string; nome: string | null; papel: string; criado_em?: string }) {
  const st: D1PreparedStatement[] = [db.prepare('PRAGMA defer_foreign_keys = on')];
  st.push(db.prepare('DELETE FROM links_acesso'), db.prepare('DELETE FROM codigos_login'));
  for (const t of [...TABELAS].reverse()) st.push(db.prepare(`DELETE FROM ${t}`));
  for (const t of TABELAS) {
    const linhas: any[] = b.tabelas[t] || [];
    if (!linhas.length) continue;
    const cols = (await colunas(db, t)).map(c => c.name).filter(c => linhas.some(l => c in l));
    const sel = cols.map(c => `json_extract(value, '$."${c}"')`).join(', ');
    for (const lote of lotes(linhas)) st.push(db.prepare(`INSERT INTO ${t} (${cols.join(', ')}) SELECT ${sel} FROM json_each(?)`).bind(JSON.stringify(lote)));
  }
  // Mantém a conta de quem está restaurando, para não perder o acesso no meio da operação.
  if (manter) st.push(db.prepare("INSERT OR IGNORE INTO usuarios (id, email, nome, papel, criado_em) VALUES (?,?,?,?,?)").bind(manter.id, manter.email, manter.nome, manter.papel, agora()));
  st.push(db.prepare('DELETE FROM sessoes WHERE usuario_id NOT IN (SELECT id FROM usuarios)'));
  await db.batch(st);
  const depois: Record<string, number> = {};
  for (const t of TABELAS) depois[t] = ((await db.prepare(`SELECT COUNT(*) n FROM ${t}`).first()) as any).n;
  return depois;
}
