import { Hono } from 'hono';
import { type Env, type Vars, type C, agora, novoId, json, falha, ErroApi, auditar, sha256, texto } from './util';
import { pedirCodigo, verificarCodigo, sair, carregarSessao, exigirAdmin, exigirCliente } from './auth';
import { detectarTipo, nomeSeguro, TIPOS } from './arquivos';
import { gerarBackup, gravarBackup } from './backup';
// @ts-ignore — módulo JS compartilhado com o navegador
import { calcular, validarCalculo, montarEtapas, perguntasVisiveis, validarResposta, pontuar, classificar, vazio, avaliarCondicao } from '../../public/assets/js/nucleo.js';

const app = new Hono<{ Bindings: Env; Variables: Vars }>().basePath('/api');

/* ---------- Infra comum ---------- */
app.onError((e, c) => {
  if (e instanceof ErroApi) return c.json({ erro: e.message, campos: e.campos }, e.status as any);
  console.error(e);
  return c.json({ erro: 'Erro inesperado. Tente de novo; se persistir, avise o estúdio.' }, 500);
});
app.notFound(c => c.json({ erro: 'Endereço não encontrado.' }, 404));

// Proteção contra CSRF: escrita só com cabeçalho próprio e mesma origem.
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    if (c.req.header('x-jl') !== '1') falha(403, 'Requisição recusada.');
    const origem = c.req.header('origin');
    if (origem && new URL(origem).host !== new URL(c.req.url).host) falha(403, 'Origem não permitida.');
  }
  await next();
});
app.use('*', carregarSessao);

const corpo = async (c: C) => { const b = await c.req.json().catch(() => null); if (!b || typeof b !== 'object') falha(400, 'Dados inválidos.'); return b as any; };
const conf = async (c: C) => Object.fromEntries(((await c.env.DB.prepare('SELECT chave, valor FROM configuracoes').all()).results as any[]).map(r => [r.chave, json(r.valor)]));

/* ---------- Autenticação ---------- */
app.post('/auth/codigo', pedirCodigo);
app.post('/auth/verificar', verificarCodigo);
app.post('/auth/sair', sair);
app.get('/eu', c => {
  const u = c.get('usuario');
  return c.json(u ? { email: u.email, nome: u.nome, papel: u.papel } : null);
});
app.get('/ambiente', c => c.json({ ambiente: c.env.AMBIENTE }));

/* ---------- Questionário: versões ---------- */
function linhaPergunta(r: any) {
  return { ...r, categorias: json(r.categorias, []), opcoes: json(r.opcoes, null), condicao: json(r.condicao, null) };
}
async function publicarVersao(c: C, nota: string | null) {
  const perg = ((await c.env.DB.prepare('SELECT * FROM perguntas WHERE ativa = 1 AND excluido_em IS NULL ORDER BY ordem').all()).results as any[]).map(linhaPergunta);
  if (!perg.length) falha(400, 'Não há perguntas ativas para publicar.');
  const ult: any = await c.env.DB.prepare('SELECT MAX(numero) n FROM questionario_versoes').first();
  const v = { id: novoId('ver'), numero: (ult?.n || 0) + 1 };
  await c.env.DB.prepare('INSERT INTO questionario_versoes (id, numero, snapshot, nota, publicada_por, publicada_em) VALUES (?,?,?,?,?,?)')
    .bind(v.id, v.numero, JSON.stringify({ perguntas: perg }), nota, c.get('usuario')?.id ?? null, agora()).run();
  return v;
}
async function versaoAtual(c: C) {
  let v: any = await c.env.DB.prepare('SELECT id, numero FROM questionario_versoes ORDER BY numero DESC LIMIT 1').first();
  if (!v) v = await publicarVersao(c, 'Versão inicial publicada automaticamente.');
  return v;
}
async function snapshot(c: C, versaoId: string) {
  const v: any = await c.env.DB.prepare('SELECT snapshot FROM questionario_versoes WHERE id = ?').bind(versaoId).first();
  return json(v?.snapshot, { perguntas: [] }).perguntas as any[];
}
const categoriasTodas = async (c: C) => (await c.env.DB.prepare('SELECT * FROM categorias WHERE excluido_em IS NULL ORDER BY ordem').all()).results as any[];

// Visão do cliente: sem impacto em complexidade, horas ou pontos das opções.
const paraCliente = (p: any) => ({
  chave: p.chave, categorias: p.categorias, secao: p.secao, ordem: p.ordem, rotulo: p.rotulo, ajuda: p.ajuda, tipo: p.tipo,
  opcoes: p.opcoes ? p.opcoes.map((o: any) => (typeof o === 'string' ? o : o.valor)) : null, obrigatoria: !!p.obrigatoria, condicao: p.condicao
});

/* ================= ÁREA DO CLIENTE ================= */
const cli = new Hono<{ Bindings: Env; Variables: Vars }>();
cli.use('*', exigirCliente);

cli.get('/catalogo', async c => {
  const cats = (await c.env.DB.prepare("SELECT slug, nome, descricao, ordem FROM categorias WHERE visivel_cliente = 1 AND status = 'disponivel' AND excluido_em IS NULL ORDER BY ordem").all()).results;
  return c.json(cats);
});

// Busca o briefing garantindo que pertence ao cliente da sessão (isolamento entre clientes).
async function meuBriefing(c: C, id: string) {
  const b: any = await c.env.DB.prepare('SELECT * FROM briefings WHERE id = ? AND cliente_id = ? AND excluido_em IS NULL').bind(id, c.get('usuario').cliente_id).first();
  if (!b) falha(404, 'Briefing não encontrado.');
  return b;
}
async function respostasDe(c: C, id: string) {
  const rs = (await c.env.DB.prepare('SELECT chave, valor FROM respostas WHERE briefing_id = ?').bind(id).all()).results as any[];
  return Object.fromEntries(rs.map(r => [r.chave, json(r.valor)]));
}
const statusCliente: Record<string, string> = { rascunho: 'Em preenchimento', enviado: 'Recebido', em_analise: 'Em análise', proposta: 'Proposta em preparo', arquivado: 'Encerrado' };

cli.get('/briefings', async c => {
  const rs = (await c.env.DB.prepare('SELECT id, categorias, status, etapa_atual, enviado_em, criado_em, atualizado_em FROM briefings WHERE cliente_id = ? AND excluido_em IS NULL ORDER BY criado_em DESC')
    .bind(c.get('usuario').cliente_id).all()).results as any[];
  return c.json(rs.map(r => ({ ...r, categorias: json(r.categorias, []), status_texto: statusCliente[r.status] })));
});

cli.post('/briefings', async c => {
  const b = await corpo(c);
  const vis = (await c.env.DB.prepare("SELECT slug FROM categorias WHERE visivel_cliente = 1 AND status = 'disponivel' AND excluido_em IS NULL").all()).results.map((r: any) => r.slug);
  const cats = Array.isArray(b.categorias) ? [...new Set(b.categorias.map(String))].filter(s => vis.includes(s)) : [];
  if (!cats.length) falha(400, 'Selecione pelo menos um serviço.');
  const abertos: any = await c.env.DB.prepare("SELECT COUNT(*) n FROM briefings WHERE cliente_id = ? AND status = 'rascunho' AND excluido_em IS NULL").bind(c.get('usuario').cliente_id).first();
  if (abertos.n >= 5) falha(400, 'Você já tem 5 briefings em preenchimento. Conclua ou fale com o estúdio.');
  const v = await versaoAtual(c);
  const id = novoId('brf'), t = agora();
  await c.env.DB.prepare('INSERT INTO briefings (id, cliente_id, versao_id, categorias, criado_em, atualizado_em) VALUES (?,?,?,?,?,?)')
    .bind(id, c.get('usuario').cliente_id, v.id, JSON.stringify(cats), t, t).run();
  // Pré-preenche dados de contato já conhecidos (evita perguntar de novo).
  const cl: any = await c.env.DB.prepare('SELECT nome, email, whatsapp, empresa, segmento FROM clientes WHERE id = ?').bind(c.get('usuario').cliente_id).first();
  const pre: Record<string, unknown> = { 'geral.nome': cl?.nome, 'geral.email': cl?.email, 'geral.whatsapp': cl?.whatsapp, 'geral.empresa': cl?.empresa, 'geral.segmento': cl?.segmento };
  for (const [k, val] of Object.entries(pre)) if (!vazio(val)) await c.env.DB.prepare('INSERT INTO respostas (briefing_id, chave, valor, atualizado_em) VALUES (?,?,?,?)').bind(id, k, JSON.stringify(val), t).run();
  await auditar(c, 'criar', 'briefing', id, undefined, { categorias: cats });
  return c.json({ id }, 201);
});

cli.get('/briefings/:id', async c => {
  const b = await meuBriefing(c, c.req.param('id'));
  const perg = (await snapshot(c, b.versao_id)).filter((p: any) => p.visivel_cliente).map(paraCliente);
  const anexos = (await c.env.DB.prepare('SELECT id, nome, tipo, tamanho, chave_pergunta, criado_em FROM anexos WHERE briefing_id = ? AND excluido_em IS NULL ORDER BY criado_em').bind(b.id).all()).results;
  const cats = (await categoriasTodas(c)).map(x => ({ slug: x.slug, nome: x.nome, ordem: x.ordem }));
  return c.json({
    briefing: { id: b.id, categorias: json(b.categorias, []), status: b.status, status_texto: statusCliente[b.status], etapa_atual: b.etapa_atual, enviado_em: b.enviado_em, atualizado_em: b.atualizado_em },
    perguntas: perg, categorias: cats, respostas: await respostasDe(c, b.id), anexos
  });
});

// Salvamento automático: grava só chaves que existem na versão do questionário e com valor válido.
cli.put('/briefings/:id/respostas', async c => {
  const b = await meuBriefing(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'Este briefing já foi enviado e não pode ser alterado.');
  const dados = await corpo(c);
  const perg = new Map((await snapshot(c, b.versao_id)).filter((p: any) => p.visivel_cliente && p.tipo !== 'anexo').map((p: any) => [p.chave, p]));
  const resp = dados.respostas && typeof dados.respostas === 'object' ? dados.respostas : {};
  const erros: Record<string, string> = {};
  const t = agora(), lote: D1PreparedStatement[] = [];
  for (const [k, v] of Object.entries(resp)) {
    const p: any = perg.get(k);
    if (!p) continue;
    const e = validarResposta(p, v);
    if (e) { erros[k] = e; continue; }
    lote.push(vazio(v) ? c.env.DB.prepare('DELETE FROM respostas WHERE briefing_id = ? AND chave = ?').bind(b.id, k)
      : c.env.DB.prepare('INSERT INTO respostas (briefing_id, chave, valor, atualizado_em) VALUES (?,?,?,?) ON CONFLICT(briefing_id, chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em').bind(b.id, k, JSON.stringify(v), t));
  }
  const etapa = Number.isInteger(dados.etapa) && dados.etapa >= 0 && dados.etapa < 50 ? dados.etapa : b.etapa_atual;
  lote.push(c.env.DB.prepare('UPDATE briefings SET etapa_atual = ?, atualizado_em = ? WHERE id = ?').bind(etapa, t, b.id));
  await c.env.DB.batch(lote);
  return c.json({ ok: true, salvo_em: t, erros });
});

cli.put('/briefings/:id/servicos', async c => {
  const b = await meuBriefing(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'Este briefing já foi enviado.');
  const d = await corpo(c);
  const vis = (await c.env.DB.prepare("SELECT slug FROM categorias WHERE visivel_cliente = 1 AND status = 'disponivel' AND excluido_em IS NULL").all()).results.map((r: any) => r.slug);
  const cats = Array.isArray(d.categorias) ? [...new Set(d.categorias.map(String))].filter(s => vis.includes(s)) : [];
  if (!cats.length) falha(400, 'Selecione pelo menos um serviço.');
  await c.env.DB.prepare('UPDATE briefings SET categorias = ?, atualizado_em = ? WHERE id = ?').bind(JSON.stringify(cats), agora(), b.id).run();
  return c.json({ ok: true });
});

cli.post('/briefings/:id/enviar', async c => {
  const b = await meuBriefing(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'Este briefing já foi enviado.');
  const todas = await snapshot(c, b.versao_id);
  const cats = await categoriasTodas(c);
  const etapas = montarEtapas(todas, json(b.categorias, []), cats);
  const resp = await respostasDe(c, b.id);
  const anexos: any = await c.env.DB.prepare('SELECT chave_pergunta k, COUNT(*) n FROM anexos WHERE briefing_id = ? AND excluido_em IS NULL GROUP BY chave_pergunta').bind(b.id).all();
  const comAnexo = new Set((anexos.results as any[]).map(r => r.k));
  const erros: Record<string, string> = {};
  for (const p of perguntasVisiveis(etapas, resp)) {
    if (!p.visivel_cliente) continue;
    if (p.tipo === 'anexo') { if (p.obrigatoria && !comAnexo.has(p.chave)) erros[p.chave] = 'Anexe pelo menos um arquivo.'; continue; }
    const e = validarResposta(p, resp[p.chave], { exigir: true });
    if (e) erros[p.chave] = e;
  }
  if (Object.keys(erros).length) falha(400, 'Há respostas obrigatórias pendentes.', erros);
  const cf = await conf(c);
  const { pontos, horas } = pontuar(etapas.flatMap((e: any) => e.perguntas), resp);
  const t = agora();
  await c.env.DB.prepare("UPDATE briefings SET status = 'enviado', enviado_em = ?, complexidade = ?, pontos_complexidade = ?, horas_adicionais = ?, atualizado_em = ? WHERE id = ?")
    .bind(t, classificar(pontos, cf.complexidade_limites), pontos, horas, t, b.id).run();
  await auditar(c, 'enviar', 'briefing', b.id);
  return c.json({ ok: true, status_texto: statusCliente.enviado });
});

cli.post('/briefings/:id/anexos', async c => {
  const b = await meuBriefing(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'Este briefing já foi enviado.');
  if (!c.env.ARQUIVOS) falha(503, 'Envio de anexos ainda não está ativado neste ambiente.');
  const cf = await conf(c);
  const maxMb = Number(cf.anexo_max_mb) || 15, maxQtd = Number(cf.anexo_max_arquivos) || 10;
  const qtd: any = await c.env.DB.prepare('SELECT COUNT(*) n FROM anexos WHERE briefing_id = ? AND excluido_em IS NULL').bind(b.id).first();
  if (qtd.n >= maxQtd) falha(400, `Limite de ${maxQtd} arquivos por briefing.`);
  const form = await c.req.formData().catch(() => null);
  const arq = form?.get('arquivo') as unknown as File | null;
  if (!arq || typeof arq === 'string') falha(400, 'Envie um arquivo.');
  if (arq!.size > maxMb * 1024 * 1024) falha(400, `Arquivo acima de ${maxMb} MB.`);
  if (arq!.size === 0) falha(400, 'Arquivo vazio.');
  const bytes = new Uint8Array(await arq!.arrayBuffer());
  const nome = nomeSeguro(arq!.name || 'arquivo');
  const tipo = detectarTipo(bytes, nome);
  if (!tipo) falha(400, 'Tipo não permitido. Use PDF, JPG, PNG, WEBP ou DOCX.');
  const chavePerg = texto(form!.get('pergunta'), 80) || 'final.anexos';
  const id = novoId('anx');
  const chaveR2 = `clientes/${b.cliente_id}/briefings/${b.id}/${id}`;
  await c.env.ARQUIVOS!.put(chaveR2, bytes, { httpMetadata: { contentType: TIPOS[tipo!].mime }, customMetadata: { nome } });
  await c.env.DB.prepare('INSERT INTO anexos (id, briefing_id, cliente_id, chave_pergunta, chave_r2, nome, tipo, tamanho, sha256, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(id, b.id, b.cliente_id, chavePerg, chaveR2, nome, TIPOS[tipo!].mime, bytes.length, await sha256(bytes.buffer), agora()).run();
  await auditar(c, 'anexar', 'anexo', id, undefined, { nome, tamanho: bytes.length });
  return c.json({ id, nome, tipo: TIPOS[tipo!].mime, tamanho: bytes.length }, 201);
});

cli.delete('/briefings/:id/anexos/:anexo', async c => {
  const b = await meuBriefing(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'Este briefing já foi enviado.');
  const r = await c.env.DB.prepare('UPDATE anexos SET excluido_em = ? WHERE id = ? AND briefing_id = ? AND excluido_em IS NULL').bind(agora(), c.req.param('anexo'), b.id).run();
  if (!r.meta.changes) falha(404, 'Anexo não encontrado.');
  await auditar(c, 'excluir', 'anexo', c.req.param('anexo'));
  return c.json({ ok: true });
});

cli.get('/perfil', async c => {
  const r = await c.env.DB.prepare('SELECT nome, empresa, email, telefone, whatsapp, segmento, cidade, consentimento_em, exclusao_solicitada_em FROM clientes WHERE id = ?').bind(c.get('usuario').cliente_id).first();
  return c.json(r);
});
cli.put('/perfil', async c => {
  const d = await corpo(c);
  const campos = { nome: texto(d.nome, 120), empresa: texto(d.empresa, 160), telefone: texto(d.telefone, 30), whatsapp: texto(d.whatsapp, 30), segmento: texto(d.segmento, 120), cidade: texto(d.cidade, 120) };
  if (!campos.nome) falha(400, 'Informe seu nome.', { nome: 'Informe seu nome.' });
  await c.env.DB.prepare('UPDATE clientes SET nome=?, empresa=?, telefone=?, whatsapp=?, segmento=?, cidade=?, atualizado_em=? WHERE id=?')
    .bind(campos.nome, campos.empresa, campos.telefone, campos.whatsapp, campos.segmento, campos.cidade, agora(), c.get('usuario').cliente_id).run();
  await auditar(c, 'atualizar', 'cliente', c.get('usuario').cliente_id, undefined, campos);
  return c.json({ ok: true });
});
// LGPD: o titular baixa seus dados e pode pedir exclusão.
cli.get('/meus-dados', async c => {
  const id = c.get('usuario').cliente_id;
  const cliente = await c.env.DB.prepare('SELECT nome, empresa, documento, email, telefone, whatsapp, segmento, cidade, consentimento_em, consentimento_versao, criado_em FROM clientes WHERE id = ?').bind(id).first();
  const briefings = (await c.env.DB.prepare('SELECT id, categorias, status, enviado_em, criado_em FROM briefings WHERE cliente_id = ? AND excluido_em IS NULL').bind(id).all()).results as any[];
  for (const b of briefings) { b.categorias = json(b.categorias, []); b.respostas = await respostasDe(c, b.id); }
  const anexos = (await c.env.DB.prepare('SELECT nome, tipo, tamanho, criado_em FROM anexos WHERE cliente_id = ? AND excluido_em IS NULL').bind(id).all()).results;
  c.header('Content-Disposition', 'attachment; filename="meus-dados-jacque-lauer.json"');
  return c.json({ exportado_em: agora(), cliente, briefings, anexos });
});
cli.post('/solicitar-exclusao', async c => {
  await c.env.DB.prepare('UPDATE clientes SET exclusao_solicitada_em = ?, atualizado_em = ? WHERE id = ?').bind(agora(), agora(), c.get('usuario').cliente_id).run();
  await auditar(c, 'solicitar_exclusao', 'cliente', c.get('usuario').cliente_id);
  return c.json({ ok: true });
});

app.route('/cliente', cli);

/* Download de anexos: dono do arquivo ou administração. */
app.get('/arquivos/:id', async c => {
  const u = c.get('usuario');
  if (!u) falha(401, 'Entre para continuar.');
  const a: any = await c.env.DB.prepare('SELECT * FROM anexos WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!a || (u.papel !== 'admin' && a.cliente_id !== u.cliente_id)) falha(404, 'Arquivo não encontrado.');
  if (!c.env.ARQUIVOS) falha(503, 'Armazenamento de arquivos não configurado.');
  const obj = await c.env.ARQUIVOS!.get(a.chave_r2);
  if (!obj) falha(404, 'Arquivo não encontrado.');
  return new Response(obj!.body, { headers: {
    'Content-Type': a.tipo, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
    'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'"
  } });
});

/* ================= ADMINISTRAÇÃO ================= */
const adm = new Hono<{ Bindings: Env; Variables: Vars }>();
adm.use('*', exigirAdmin);

adm.get('/resumo', async c => {
  const um = async (sql: string, ...p: unknown[]) => ((await c.env.DB.prepare(sql).bind(...p).first()) as any)?.n ?? 0;
  const recentes = (await c.env.DB.prepare(`SELECT b.id, b.categorias, b.status, b.complexidade, b.enviado_em, b.atualizado_em, cl.nome cliente, cl.empresa
    FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.excluido_em IS NULL ORDER BY COALESCE(b.enviado_em, b.atualizado_em) DESC LIMIT 8`).all()).results as any[];
  return c.json({
    briefings_novos: await um("SELECT COUNT(*) n FROM briefings WHERE status = 'enviado' AND excluido_em IS NULL"),
    em_preenchimento: await um("SELECT COUNT(*) n FROM briefings WHERE status = 'rascunho' AND excluido_em IS NULL"),
    em_analise: await um("SELECT COUNT(*) n FROM briefings WHERE status = 'em_analise' AND excluido_em IS NULL"),
    clientes: await um('SELECT COUNT(*) n FROM clientes WHERE excluido_em IS NULL'),
    exclusoes_pendentes: await um('SELECT COUNT(*) n FROM clientes WHERE exclusao_solicitada_em IS NOT NULL AND excluido_em IS NULL'),
    catalogo: (await c.env.DB.prepare('SELECT status, COUNT(*) n FROM itens_catalogo WHERE excluido_em IS NULL GROUP BY status').all()).results,
    recentes: recentes.map(r => ({ ...r, categorias: json(r.categorias, []) }))
  });
});

/* ----- Clientes ----- */
const CAMPOS_CLIENTE = { nome: 120, empresa: 160, documento: 30, email: 254, telefone: 30, whatsapp: 30, segmento: 120, cidade: 120, observacoes_internas: 4000 } as const;
function lerCliente(d: any) {
  const r: Record<string, string | null> = {};
  for (const [k, max] of Object.entries(CAMPOS_CLIENTE)) r[k] = texto(d[k], max);
  if (!r.nome) falha(400, 'Informe o nome.', { nome: 'Informe o nome.' });
  if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(r.email)) falha(400, 'E-mail inválido.', { email: 'E-mail inválido.' });
  if (r.email) r.email = r.email.toLowerCase();
  return r;
}
adm.get('/clientes', async c => {
  const busca = `%${(c.req.query('busca') || '').slice(0, 80)}%`;
  const excl = c.req.query('excluidos') === '1';
  const rs = await c.env.DB.prepare(`SELECT cl.*, (SELECT COUNT(*) FROM briefings b WHERE b.cliente_id = cl.id AND b.excluido_em IS NULL) briefings
    FROM clientes cl WHERE ${excl ? 'cl.excluido_em IS NOT NULL' : 'cl.excluido_em IS NULL'} AND (cl.nome LIKE ?1 OR IFNULL(cl.empresa,'') LIKE ?1 OR IFNULL(cl.email,'') LIKE ?1)
    ORDER BY cl.atualizado_em DESC LIMIT 200`).bind(busca).all();
  return c.json(rs.results);
});
adm.get('/clientes/:id', async c => {
  const cl = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ?').bind(c.req.param('id')).first();
  if (!cl) falha(404, 'Cliente não encontrado.');
  const briefings = (await c.env.DB.prepare('SELECT id, categorias, status, complexidade, enviado_em, criado_em FROM briefings WHERE cliente_id = ? AND excluido_em IS NULL ORDER BY criado_em DESC').bind(c.req.param('id')).all()).results as any[];
  const historico = (await c.env.DB.prepare("SELECT acao, entidade, criado_em FROM auditoria WHERE entidade_id = ? ORDER BY criado_em DESC LIMIT 30").bind(c.req.param('id')).all()).results;
  return c.json({ cliente: cl, briefings: briefings.map(b => ({ ...b, categorias: json(b.categorias, []) })), historico });
});
adm.post('/clientes', async c => {
  const d = lerCliente(await corpo(c));
  const id = novoId('cli'), t = agora();
  await c.env.DB.prepare('INSERT INTO clientes (id, nome, empresa, documento, email, telefone, whatsapp, segmento, cidade, observacoes_internas, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, d.nome, d.empresa, d.documento, d.email, d.telefone, d.whatsapp, d.segmento, d.cidade, d.observacoes_internas, t, t).run();
  // Se tiver e-mail, o cliente poderá entrar com código e verá os próprios briefings.
  if (d.email) {
    const u: any = await c.env.DB.prepare('SELECT id, cliente_id FROM usuarios WHERE email = ?').bind(d.email).first();
    if (!u) await c.env.DB.prepare("INSERT INTO usuarios (id, email, nome, papel, cliente_id, criado_em) VALUES (?,?,?,'cliente',?,?)").bind(novoId('usr'), d.email, d.nome, id, t).run();
  }
  await auditar(c, 'criar', 'cliente', id, undefined, d);
  return c.json({ id }, 201);
});
adm.put('/clientes/:id', async c => {
  const antes: any = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!antes) falha(404, 'Cliente não encontrado.');
  const d = lerCliente(await corpo(c));
  await c.env.DB.prepare('UPDATE clientes SET nome=?, empresa=?, documento=?, email=?, telefone=?, whatsapp=?, segmento=?, cidade=?, observacoes_internas=?, atualizado_em=? WHERE id=?')
    .bind(d.nome, d.empresa, d.documento, d.email, d.telefone, d.whatsapp, d.segmento, d.cidade, d.observacoes_internas, agora(), antes.id).run();
  await auditar(c, 'atualizar', 'cliente', antes.id, antes, d);
  return c.json({ ok: true });
});
adm.get('/clientes/:id/exportar', async c => {
  const id = c.req.param('id');
  const cliente = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ?').bind(id).first();
  if (!cliente) falha(404, 'Cliente não encontrado.');
  const briefings = (await c.env.DB.prepare('SELECT * FROM briefings WHERE cliente_id = ?').bind(id).all()).results as any[];
  for (const b of briefings) b.respostas = (await c.env.DB.prepare('SELECT chave, valor FROM respostas WHERE briefing_id = ?').bind(b.id).all()).results;
  const anexos = (await c.env.DB.prepare('SELECT id, nome, tipo, tamanho, criado_em FROM anexos WHERE cliente_id = ?').bind(id).all()).results;
  await auditar(c, 'exportar', 'cliente', id);
  c.header('Content-Disposition', `attachment; filename="cliente-${id}.json"`);
  return c.json({ exportado_em: agora(), cliente, briefings, anexos });
});

/* ----- Lixeira genérica (exclusão recuperável) ----- */
const EXCLUIVEIS: Record<string, string> = { clientes: 'cliente', briefings: 'briefing', perguntas: 'pergunta', itens_catalogo: 'item', categorias: 'categoria', calculos: 'calculo' };
adm.delete('/:tabela{clientes|briefings|perguntas|itens_catalogo|categorias|calculos}/:id', async c => {
  const tab = c.req.param('tabela'), id = c.req.param('id');
  const r = await c.env.DB.prepare(`UPDATE ${tab} SET excluido_em = ? WHERE id = ? AND excluido_em IS NULL`).bind(agora(), id).run();
  if (!r.meta.changes) falha(404, 'Registro não encontrado.');
  if (tab === 'clientes') await c.env.DB.prepare('UPDATE usuarios SET ativo = 0 WHERE cliente_id = ?').bind(id).run();
  await auditar(c, 'excluir', EXCLUIVEIS[tab], id);
  return c.json({ ok: true });
});
adm.post('/lixeira/:tabela{clientes|briefings|perguntas|itens_catalogo|categorias|calculos}/:id/restaurar', async c => {
  const tab = c.req.param('tabela'), id = c.req.param('id');
  const r = await c.env.DB.prepare(`UPDATE ${tab} SET excluido_em = NULL WHERE id = ? AND excluido_em IS NOT NULL`).bind(id).run();
  if (!r.meta.changes) falha(404, 'Registro não encontrado na lixeira.');
  if (tab === 'clientes') await c.env.DB.prepare('UPDATE usuarios SET ativo = 1 WHERE cliente_id = ?').bind(id).run();
  await auditar(c, 'restaurar', EXCLUIVEIS[tab], id);
  return c.json({ ok: true });
});
adm.get('/lixeira', async c => {
  const itens: any[] = [];
  const cols: Record<string, string> = { clientes: 'nome', briefings: "'Briefing ' || id", perguntas: 'rotulo', itens_catalogo: 'nome', categorias: 'nome', calculos: "IFNULL(titulo, 'Cálculo')" };
  for (const [t, col] of Object.entries(cols)) {
    const rs = (await c.env.DB.prepare(`SELECT id, ${col} titulo, excluido_em FROM ${t} WHERE excluido_em IS NOT NULL ORDER BY excluido_em DESC LIMIT 100`).all()).results as any[];
    rs.forEach(r => itens.push({ ...r, tabela: t, tipo: EXCLUIVEIS[t] }));
  }
  return c.json(itens.sort((a, b) => (a.excluido_em < b.excluido_em ? 1 : -1)));
});

/* ----- Briefings ----- */
const STATUS = ['rascunho', 'enviado', 'em_analise', 'proposta', 'arquivado'];
adm.get('/briefings', async c => {
  const st = c.req.query('status');
  const rs = (await c.env.DB.prepare(`SELECT b.id, b.categorias, b.status, b.complexidade, b.pontos_complexidade, b.horas_adicionais, b.enviado_em, b.atualizado_em, cl.id cliente_id, cl.nome cliente, cl.empresa
    FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.excluido_em IS NULL ${st && STATUS.includes(st) ? 'AND b.status = ?1' : ''} ORDER BY COALESCE(b.enviado_em, b.atualizado_em) DESC LIMIT 300`)
    .bind(...(st && STATUS.includes(st) ? [st] : [])).all()).results as any[];
  return c.json(rs.map(r => ({ ...r, categorias: json(r.categorias, []) })));
});
adm.get('/briefings/:id', async c => {
  const b: any = await c.env.DB.prepare('SELECT b.*, cl.nome cliente, cl.empresa, cl.email FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.id = ?').bind(c.req.param('id')).first();
  if (!b) falha(404, 'Briefing não encontrado.');
  const perg = await snapshot(c, b.versao_id);
  const cats = await categoriasTodas(c);
  const etapas = montarEtapas(perg, json(b.categorias, []), cats);
  const resp = Object.fromEntries(((await c.env.DB.prepare('SELECT chave, valor FROM respostas WHERE briefing_id = ?').bind(b.id).all()).results as any[]).map(r => [r.chave, json(r.valor)]));
  const anexos = (await c.env.DB.prepare('SELECT id, nome, tipo, tamanho, chave_pergunta, criado_em FROM anexos WHERE briefing_id = ? AND excluido_em IS NULL').bind(b.id).all()).results;
  const versao: any = await c.env.DB.prepare('SELECT numero FROM questionario_versoes WHERE id = ?').bind(b.versao_id).first();
  const cf = await conf(c);
  const calc = pontuar(etapas.flatMap((e: any) => e.perguntas), resp);
  return c.json({
    briefing: { ...b, categorias: json(b.categorias, []), versao: versao?.numero },
    estimativa: { ...calc, complexidade: classificar(calc.pontos, cf.complexidade_limites) },
    etapas: etapas.map((e: any) => ({ id: e.id, nome: e.nome, perguntas: e.perguntas.filter((p: any) => avaliarCondicao(p.condicao, resp)).map((p: any) => ({ chave: p.chave, rotulo: p.rotulo, tipo: p.tipo, secao: p.secao, valor: resp[p.chave] ?? null })) })),
    anexos
  });
});
adm.put('/briefings/:id/status', async c => {
  const d = await corpo(c);
  if (!STATUS.includes(d.status)) falha(400, 'Status inválido.');
  const r = await c.env.DB.prepare('UPDATE briefings SET status = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL').bind(d.status, agora(), c.req.param('id')).run();
  if (!r.meta.changes) falha(404, 'Briefing não encontrado.');
  await auditar(c, 'status', 'briefing', c.req.param('id'), undefined, { status: d.status });
  return c.json({ ok: true });
});
// Briefing consolidado em texto (base para proposta e para o prompt de IA).
adm.get('/briefings/:id/consolidado', async c => {
  const res: any = await (await app.request(`/api/admin/briefings/${c.req.param('id')}`, { headers: c.req.raw.headers }, c.env)).json();
  if (res.erro) falha(404, res.erro);
  const fmt = (v: any) => Array.isArray(v) ? v.join(', ') : v === 'sim' ? 'Sim' : v === 'nao' ? 'Não' : v == null ? '—' : String(v);
  const linhas = [`# Briefing · ${res.briefing.cliente}${res.briefing.empresa ? ' · ' + res.briefing.empresa : ''}`, `Serviços: ${res.briefing.categorias.join(', ')}`, `Enviado em: ${res.briefing.enviado_em || 'não enviado'}`, ''];
  for (const e of res.etapas) { linhas.push(`## ${e.nome}`); for (const p of e.perguntas) if (p.tipo !== 'anexo') linhas.push(`- ${p.rotulo}: ${fmt(p.valor)}`); linhas.push(''); }
  linhas.push(`Anexos: ${res.anexos.map((a: any) => a.nome).join(', ') || 'nenhum'}`);
  return c.json({ markdown: linhas.join('\n') });
});

/* ----- Editor de perguntas ----- */
const TIPOS_P = ['texto', 'texto_longo', 'email', 'telefone', 'numero', 'data', 'escolha', 'multipla', 'sim_nao', 'escala', 'referencias', 'anexo'];
const OPS = ['igual', 'diferente', 'contem', 'preenchido', 'vazio'];
async function lerPergunta(c: C, d: any, idAtual?: string) {
  const chave = String(d.chave || '').trim();
  if (!/^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(chave) || chave.length > 80) falha(400, 'Chave no formato grupo.nome (minúsculas, números e _).', { chave: 'Formato: grupo.nome' });
  const dup: any = await c.env.DB.prepare('SELECT id FROM perguntas WHERE chave = ?').bind(chave).first();
  if (dup && dup.id !== idAtual) falha(400, 'Já existe uma pergunta com essa chave.', { chave: 'Chave já usada.' });
  if (!TIPOS_P.includes(d.tipo)) falha(400, 'Tipo inválido.', { tipo: 'Tipo inválido.' });
  const slugs = (await categoriasTodas(c)).map(x => x.slug).concat(['geral', 'final']);
  const cats = Array.isArray(d.categorias) ? [...new Set(d.categorias.map(String))].filter(s => slugs.includes(s)) : [];
  if (!cats.length) falha(400, 'Escolha pelo menos uma categoria.', { categorias: 'Escolha pelo menos uma.' });
  let opcoes = null;
  if (['escolha', 'multipla', 'escala', 'referencias'].includes(d.tipo)) {
    if (!Array.isArray(d.opcoes) || d.opcoes.length < 2) falha(400, 'Informe pelo menos duas opções.', { opcoes: 'Pelo menos duas opções.' });
    opcoes = d.opcoes.slice(0, 40).map((o: any) => {
      const valor = texto(typeof o === 'string' ? o : o?.valor, 120);
      if (!valor) falha(400, 'Opção vazia.', { opcoes: 'Opção vazia.' });
      const pontos = Number(o?.pontos) || 0, horas = Number(o?.horas) || 0;
      return pontos || horas ? { valor, pontos: Math.max(0, Math.min(50, pontos)), horas: Math.max(0, Math.min(500, horas)) } : valor;
    });
    if (new Set(opcoes.map((o: any) => (typeof o === 'string' ? o : o.valor))).size !== opcoes.length) falha(400, 'Opções repetidas.', { opcoes: 'Opções repetidas.' });
  }
  let condicao = null;
  if (d.condicao && d.condicao.chave) {
    if (!OPS.includes(d.condicao.op)) falha(400, 'Condição inválida.', { condicao: 'Operador inválido.' });
    if (d.condicao.chave === chave) falha(400, 'A pergunta não pode depender de si mesma.', { condicao: 'Depende de si mesma.' });
    const existe = await c.env.DB.prepare('SELECT 1 FROM perguntas WHERE chave = ? AND excluido_em IS NULL').bind(d.condicao.chave).first();
    if (!existe) falha(400, 'A pergunta da condição não existe.', { condicao: 'Pergunta inexistente.' });
    condicao = { chave: d.condicao.chave, op: d.condicao.op, valor: texto(d.condicao.valor, 120) };
  }
  const rotulo = texto(d.rotulo, 300);
  if (!rotulo) falha(400, 'Escreva a pergunta.', { rotulo: 'Escreva a pergunta.' });
  return {
    chave, categorias: JSON.stringify(cats), secao: texto(d.secao, 80), ordem: Math.max(0, Math.min(100000, Math.round(Number(d.ordem) || 0))), rotulo, ajuda: texto(d.ajuda, 500),
    tipo: d.tipo, opcoes: opcoes ? JSON.stringify(opcoes) : null, obrigatoria: d.obrigatoria ? 1 : 0, condicao: condicao ? JSON.stringify(condicao) : null,
    visivel_cliente: d.visivel_cliente === false ? 0 : 1, impacto_complexidade: Math.max(0, Math.min(20, Math.round(Number(d.impacto_complexidade) || 0))),
    impacto_horas: Math.max(0, Math.min(500, Number(d.impacto_horas) || 0)), ativa: d.ativa === false ? 0 : 1
  };
}
// Relê a pergunta do banco e confere campo a campo: só confirma "salvo" se o que está gravado é o que foi enviado.
async function perguntaGravada(c: C, id: string, enviado: Record<string, unknown>) {
  const g: any = await c.env.DB.prepare('SELECT * FROM perguntas WHERE id = ?').bind(id).first();
  if (!g) falha(500, 'A pergunta não foi encontrada após salvar. Tente de novo.');
  const diverge = Object.keys(enviado).filter(k => (g[k] ?? null) !== (enviado[k] ?? null));
  if (diverge.length) falha(500, `Gravação incompleta (${diverge.join(', ')}). Tente de novo.`);
  return linhaPergunta(g);
}
adm.get('/perguntas', async c => {
  const rs = ((await c.env.DB.prepare('SELECT * FROM perguntas WHERE excluido_em IS NULL ORDER BY ordem').all()).results as any[]).map(linhaPergunta);
  const versoes = (await c.env.DB.prepare('SELECT id, numero, nota, publicada_em FROM questionario_versoes ORDER BY numero DESC LIMIT 20').all()).results as any[];
  const alterado: any = await c.env.DB.prepare('SELECT MAX(atualizado_em) m FROM perguntas').first();
  return c.json({ perguntas: rs, versoes, pendente: !versoes.length || (alterado?.m || '') > versoes[0].publicada_em });
});
adm.post('/perguntas', async c => {
  const p = await lerPergunta(c, await corpo(c));
  const id = novoId('perg'), t = agora();
  const r = await c.env.DB.prepare(`INSERT INTO perguntas (id, ${Object.keys(p).join(', ')}, criado_em, atualizado_em) VALUES (?, ${Object.keys(p).map(() => '?').join(', ')}, ?, ?)`).bind(id, ...Object.values(p), t, t).run();
  if (!r.meta?.changes) falha(500, 'A pergunta não foi gravada. Nada foi salvo; tente de novo.');
  await auditar(c, 'criar', 'pergunta', id, undefined, p);
  return c.json({ id, pergunta: await perguntaGravada(c, id, p) }, 201);
});
adm.put('/perguntas/:id', async c => {
  const antes: any = await c.env.DB.prepare('SELECT * FROM perguntas WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!antes) falha(404, 'Pergunta não encontrada.');
  const p = await lerPergunta(c, await corpo(c), antes.id);
  const r = await c.env.DB.prepare(`UPDATE perguntas SET ${Object.keys(p).map(k => `${k} = ?`).join(', ')}, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL`).bind(...Object.values(p), agora(), antes.id).run();
  if (!r.meta?.changes) falha(409, 'A pergunta não foi atualizada (pode ter sido excluída). Nada foi salvo.');
  await auditar(c, 'atualizar', 'pergunta', antes.id, antes, p);
  return c.json({ ok: true, pergunta: await perguntaGravada(c, antes.id, p) });
});
adm.put('/perguntas-ordem', async c => {
  const d = await corpo(c);
  if (!Array.isArray(d.ids) || d.ids.length > 500) falha(400, 'Lista inválida.');
  const t = agora();
  await c.env.DB.batch(d.ids.map((id: string, i: number) => c.env.DB.prepare('UPDATE perguntas SET ordem = ?, atualizado_em = ? WHERE id = ?').bind((i + 1) * 10, t, String(id))));
  await auditar(c, 'reordenar', 'pergunta', null);
  return c.json({ ok: true });
});
adm.post('/questionario/publicar', async c => {
  const d = await corpo(c);
  const v = await publicarVersao(c, texto(d.nota, 300));
  await auditar(c, 'publicar', 'questionario', v.id, undefined, { numero: v.numero });
  return c.json(v, 201);
});

/* ----- Catálogo: categorias e itens com preço ----- */
const STATUS_CAT = ['disponivel', 'aprendizado', 'futuro'];
const numOuNull = (v: any, max: number) => (v === '' || v == null ? null : (Number.isFinite(+v) && +v >= 0 && +v <= max ? +v : falha(400, 'Valor numérico inválido.')));
adm.get('/catalogo', async c => {
  const categorias = await categoriasTodas(c);
  const itens = (await c.env.DB.prepare('SELECT * FROM itens_catalogo WHERE excluido_em IS NULL ORDER BY ordem').all()).results;
  return c.json({ categorias, itens });
});
adm.put('/categorias/:id', async c => {
  const d = await corpo(c);
  const antes: any = await c.env.DB.prepare('SELECT * FROM categorias WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!antes) falha(404, 'Categoria não encontrada.');
  if (!STATUS_CAT.includes(d.status)) falha(400, 'Status inválido.');
  const nome = texto(d.nome, 80); if (!nome) falha(400, 'Informe o nome.');
  // Só serviços disponíveis podem aparecer para o cliente.
  const visivel = d.status === 'disponivel' && d.visivel_cliente ? 1 : 0;
  await c.env.DB.prepare('UPDATE categorias SET nome=?, descricao=?, status=?, visivel_cliente=?, ordem=?, atualizado_em=? WHERE id=?')
    .bind(nome, texto(d.descricao, 300), d.status, visivel, Math.round(Number(d.ordem) || 0), agora(), antes.id).run();
  await auditar(c, 'atualizar', 'categoria', antes.id, antes, d);
  return c.json({ ok: true });
});
async function lerItem(c: C, d: any) {
  const nome = texto(d.nome, 160); if (!nome) falha(400, 'Informe o nome.', { nome: 'Informe o nome.' });
  if (!STATUS_CAT.includes(d.status)) falha(400, 'Status inválido.');
  if (d.categoria_id && !(await c.env.DB.prepare('SELECT 1 FROM categorias WHERE id = ?').bind(d.categoria_id).first())) falha(400, 'Categoria inválida.');
  return { categoria_id: d.categoria_id || null, nome, status: d.status, preco_lancamento: numOuNull(d.preco_lancamento, 1e7), preco_futuro: numOuNull(d.preco_futuro, 1e7),
    horas_estimadas: numOuNull(d.horas_estimadas, 5000), observacoes: texto(d.observacoes, 1000), ordem: Math.round(Number(d.ordem) || 0) };
}
adm.post('/itens', async c => {
  const i = await lerItem(c, await corpo(c)); const id = novoId('item');
  await c.env.DB.prepare(`INSERT INTO itens_catalogo (id, ${Object.keys(i).join(', ')}, atualizado_em) VALUES (?, ${Object.keys(i).map(() => '?').join(', ')}, ?)`).bind(id, ...Object.values(i), agora()).run();
  await auditar(c, 'criar', 'item', id, undefined, i);
  return c.json({ id }, 201);
});
adm.put('/itens/:id', async c => {
  const antes: any = await c.env.DB.prepare('SELECT * FROM itens_catalogo WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!antes) falha(404, 'Item não encontrado.');
  const i = await lerItem(c, await corpo(c));
  await c.env.DB.prepare(`UPDATE itens_catalogo SET ${Object.keys(i).map(k => `${k} = ?`).join(', ')}, atualizado_em = ? WHERE id = ?`).bind(...Object.values(i), agora(), antes.id).run();
  await auditar(c, 'atualizar', 'item', antes.id, antes, i);
  return c.json({ ok: true });
});

/* ----- Calculadora (recalculada no servidor) ----- */
function lerCalculo(d: any) {
  const n = (v: any) => (v === '' || v == null ? NaN : Number(v));
  const e = { modo: d.modo, horas: n(d.horas), meta: n(d.meta), diretos: n(d.diretos), rateio: n(d.rateio), taxa: n(d.taxa), imprev: n(d.imprev), desc: n(d.desc),
    entrada: n(d.entrada), parcelas: n(d.parcelas), arred: n(d.arred ?? 10), proposto: d.proposto === '' || d.proposto == null ? null : n(d.proposto) };
  const er = validarCalculo(e);
  if (Object.keys(er).length) falha(400, 'Revise os campos destacados.', er as any);
  return e;
}
adm.post('/calcular', async c => {
  const d = await corpo(c);
  const e = lerCalculo(d);
  const resultado = calcular(e);
  let id = null;
  if (d.salvar) {
    id = novoId('calc');
    await c.env.DB.prepare('INSERT INTO calculos (id, item_id, briefing_id, titulo, entradas, resultado, criado_por, criado_em) VALUES (?,?,?,?,?,?,?,?)')
      .bind(id, d.item_id || null, d.briefing_id || null, texto(d.titulo, 160), JSON.stringify(e), JSON.stringify(resultado), c.get('usuario').id, agora()).run();
    await auditar(c, 'criar', 'calculo', id);
  }
  return c.json({ entradas: e, resultado, id });
});
adm.get('/calculos', async c => {
  const rs = (await c.env.DB.prepare(`SELECT k.id, k.titulo, k.entradas, k.resultado, k.criado_em, i.nome item FROM calculos k LEFT JOIN itens_catalogo i ON i.id = k.item_id
    WHERE k.excluido_em IS NULL ORDER BY k.criado_em DESC LIMIT 50`).all()).results as any[];
  return c.json(rs.map(r => ({ ...r, entradas: json(r.entradas), resultado: json(r.resultado) })));
});

/* ----- Configurações ----- */
const CONF_REGRAS: Record<string, (v: any) => boolean> = {
  meta_hora: v => typeof v === 'number' && v >= 0 && v <= 100000, taxa_tributaria: v => typeof v === 'number' && v >= 0 && v <= 99.9,
  reserva_imprevistos: v => typeof v === 'number' && v >= 0 && v <= 100, rateio_fixo: v => typeof v === 'number' && v >= 0,
  desconto: v => typeof v === 'number' && v >= 0 && v <= 100, entrada_percentual: v => typeof v === 'number' && v >= 0 && v <= 100,
  parcelas_saldo: v => Number.isInteger(v) && v >= 1 && v <= 12, arredondamento: v => typeof v === 'number' && v >= 0 && v <= 1000,
  complexidade_limites: v => v && Number.isInteger(v.media) && Number.isInteger(v.alta) && v.media > 0 && v.alta > v.media,
  lgpd_versao: v => typeof v === 'string' && v.length <= 20, anexo_max_mb: v => typeof v === 'number' && v >= 1 && v <= 50,
  anexo_max_arquivos: v => Number.isInteger(v) && v >= 1 && v <= 30
};
adm.get('/configuracoes', async c => c.json(await conf(c)));
adm.put('/configuracoes', async c => {
  const d = await corpo(c), erros: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) if (!CONF_REGRAS[k] || !CONF_REGRAS[k](v)) erros[k] = 'Valor inválido.';
  if (Object.keys(erros).length) falha(400, 'Revise os valores.', erros);
  const antes = await conf(c), t = agora();
  await c.env.DB.batch(Object.entries(d).map(([k, v]) => c.env.DB.prepare('INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?,?,?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em').bind(k, JSON.stringify(v), t)));
  await auditar(c, 'atualizar', 'configuracoes', null, antes, d);
  return c.json({ ok: true });
});

/* ----- Auditoria e backups ----- */
adm.get('/auditoria', async c => c.json((await c.env.DB.prepare(`SELECT a.acao, a.entidade, a.entidade_id, a.criado_em, u.email FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.criado_em DESC LIMIT 200`).all()).results));
adm.get('/backup', async c => {
  const b = await gerarBackup(c.env.DB, c.env.AMBIENTE);
  await auditar(c, 'baixar', 'backup', null);
  c.header('Content-Disposition', `attachment; filename="jl-backup-${c.env.AMBIENTE}-${b.gerado_em.slice(0, 10)}.json"`);
  return c.json(b);
});
adm.post('/backup', async c => {
  if (!c.env.ARQUIVOS) falha(503, 'R2 não configurado: use "Baixar cópia" enquanto isso.');
  const r = await gravarBackup(c.env.DB, c.env.ARQUIVOS!, c.env.AMBIENTE);
  await auditar(c, 'gravar', 'backup', r.chave);
  return c.json(r, 201);
});
adm.get('/backups', async c => {
  if (!c.env.ARQUIVOS) return c.json([]);
  const l = await c.env.ARQUIVOS.list({ prefix: 'backups/' });
  return c.json(l.objects.map(o => ({ chave: o.key, tamanho: o.size, data: o.uploaded })).sort((a, b) => (a.chave < b.chave ? 1 : -1)).slice(0, 60));
});

app.route('/admin', adm);
export default app;
