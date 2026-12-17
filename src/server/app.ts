import { Hono } from 'hono';
import { type Env, type Vars, type C, agora, novoId, json, falha, ErroApi, auditar, sha256, texto, notificar } from './util';
import { pedirCodigo, verificarCodigo, sair, carregarSessao, exigirAdmin, exigirCliente, criarLink, infoLink, entrarComLink, DURACAO_LINK } from './auth';
import { detectarTipo, nomeSeguro, TIPOS } from './arquivos';
import { gerarBackup, gravarBackup, registrarBackup, contar, validarBackup, restaurarBackup, copiaPreventiva, lerPreventiva, listarPreventivas } from './backup';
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
// Criação idempotente: o navegador manda uma chave única por pedido de criação. A mesma chave nunca gera
// dois registros (índice único no banco); um reenvio devolve o registro já criado.
const chaveIdem = (v: unknown) => { const s = String(v ?? ''); return /^[A-Za-z0-9_-]{16,80}$/.test(s) ? s : null; };
const violouUnico = (e: unknown) => /UNIQUE constraint failed/i.test(String((e as any)?.message ?? e)) || /UNIQUE constraint failed/i.test(String((e as any)?.cause?.message ?? ''));
const briefingPorChave = async (c: C, chave: string | null) => chave ? await c.env.DB.prepare('SELECT id, cliente_id FROM briefings WHERE chave_criacao = ?').bind(chave).first() as any : null;

// Rascunho equivalente: o mesmo cliente já tem briefing em preenchimento com pelo menos um dos mesmos serviços.
// A verificação e a gravação acontecem no MESMO comando do banco: dois pedidos simultâneos não passam juntos.
async function inserirBriefing(c: C, b: { id: string; cliente: string; versao: string; cats: string[]; origem: string; por: string | null; chave: string | null; t: string }, criarOutro: boolean) {
  const r = await c.env.DB.prepare(`INSERT INTO briefings (id, cliente_id, versao_id, categorias, origem, criado_por, chave_criacao, criado_em, atualizado_em)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8 WHERE ?9 = 1 OR NOT EXISTS (
      SELECT 1 FROM briefings x, json_each(x.categorias) j WHERE x.cliente_id = ?2 AND x.status = 'rascunho' AND x.excluido_em IS NULL AND j.value IN (SELECT value FROM json_each(?4)))`)
    .bind(b.id, b.cliente, b.versao, JSON.stringify(b.cats), b.origem, b.por, b.chave, b.t, criarOutro ? 1 : 0).run();
  return (r.meta?.changes ?? 0) > 0;
}
async function avisoEquivalente(c: C, clienteId: string, cats: string[], paraCliente: boolean) {
  const x: any = await c.env.DB.prepare(`SELECT id, categorias, criado_em, origem FROM briefings b WHERE cliente_id = ?1 AND status = 'rascunho' AND excluido_em IS NULL
    AND EXISTS (SELECT 1 FROM json_each(b.categorias) j WHERE j.value IN (SELECT value FROM json_each(?2))) ORDER BY criado_em DESC LIMIT 1`).bind(clienteId, JSON.stringify(cats)).first();
  if (!x) return null;
  const nomes = new Map(((await c.env.DB.prepare('SELECT slug, nome FROM categorias').all()).results as any[]).map(r => [r.slug, r.nome]));
  const comuns = (json(x.categorias, []) as string[]).filter(s => cats.includes(s)).map(s => nomes.get(s) || s).join(', ');
  return c.json({ erro: paraCliente ? `Você já tem um briefing de ${comuns} em preenchimento.` : `Este cliente já tem um briefing de ${comuns} em preenchimento.`,
    equivalente: { id: x.id, categorias: json(x.categorias, []), criado_em: x.criado_em, servicos: comuns } }, 409);
}

const conf = async (c: C) => Object.fromEntries(((await c.env.DB.prepare('SELECT chave, valor FROM configuracoes').all()).results as any[]).map(r => [r.chave, json(r.valor)]));

/* ---------- Autenticação ---------- */
app.post('/auth/codigo', pedirCodigo);
app.post('/auth/verificar', verificarCodigo);
app.post('/auth/sair', sair);
app.post('/auth/link/info', infoLink);
app.post('/auth/link', entrarComLink);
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
  const chave = chaveIdem(b.chave_criacao), dono = c.get('usuario').cliente_id;
  const ja = await briefingPorChave(c, chave);
  if (ja) { if (ja.cliente_id !== dono) falha(409, 'Pedido inválido. Recarregue a página.'); return c.json({ id: ja.id, repetido: true }, 200); }
  const vis = (await c.env.DB.prepare("SELECT slug FROM categorias WHERE visivel_cliente = 1 AND status = 'disponivel' AND excluido_em IS NULL").all()).results.map((r: any) => r.slug);
  const cats = Array.isArray(b.categorias) ? [...new Set(b.categorias.map(String))].filter(s => vis.includes(s)) : [];
  if (!cats.length) falha(400, 'Selecione pelo menos um serviço.');
  const abertos: any = await c.env.DB.prepare("SELECT COUNT(*) n FROM briefings WHERE cliente_id = ? AND status = 'rascunho' AND excluido_em IS NULL").bind(c.get('usuario').cliente_id).first();
  if (abertos.n >= 5) falha(400, 'Você já tem 5 briefings em preenchimento. Conclua ou fale com o estúdio.');
  const v = await versaoAtual(c);
  const id = novoId('brf'), t = agora();
  let gravou = false;
  try {
    gravou = await inserirBriefing(c, { id, cliente: String(dono), versao: v.id, cats: cats as string[], origem: 'cliente', por: null, chave, t }, b.criar_outro === true);
  } catch (e) {
    // Dois pedidos iguais chegaram juntos: o banco aceitou só um. Devolve o que ficou.
    const outro = violouUnico(e) ? await briefingPorChave(c, chave) : null;
    if (outro && outro.cliente_id === dono) return c.json({ id: outro.id, repetido: true }, 200);
    throw e;
  }
  if (!gravou) {
    const outro = await briefingPorChave(c, chave); // pedido repetido que chegou junto: devolve o mesmo
    if (outro && outro.cliente_id === dono) return c.json({ id: outro.id, repetido: true }, 200);
    return (await avisoEquivalente(c, String(dono), cats as string[], true)) ?? falha(409, 'Não foi possível criar agora. Tente de novo.');
  }
  // Pré-preenche dados de contato já conhecidos (evita perguntar de novo).
  const cl: any = await c.env.DB.prepare('SELECT nome, email, whatsapp, empresa, segmento FROM clientes WHERE id = ?').bind(c.get('usuario').cliente_id).first();
  const pre: Record<string, unknown> = { 'geral.nome': cl?.nome, 'geral.email': cl?.email, 'geral.whatsapp': cl?.whatsapp, 'geral.empresa': cl?.empresa, 'geral.segmento': cl?.segmento };
  for (const [k, val] of Object.entries(pre)) if (!vazio(val)) await c.env.DB.prepare('INSERT INTO respostas (briefing_id, chave, valor, atualizado_em) VALUES (?,?,?,?)').bind(id, k, JSON.stringify(val), t).run();
  await auditar(c, 'criar', 'briefing', id, undefined, { categorias: cats });
  return c.json({ id }, 201);
});

cli.get('/briefings/:id', async c => {
  // Uma única ida ao banco; tudo filtrado pelo cliente da sessão.
  const DB = c.env.DB, id = c.req.param('id'), dono = c.get('usuario').cliente_id;
  const meu = 'briefing_id = (SELECT id FROM briefings WHERE id = ?1 AND cliente_id = ?2 AND excluido_em IS NULL)';
  const [rb, rv, ranx, rcat, rresp] = await DB.batch([
    DB.prepare('SELECT * FROM briefings WHERE id = ?1 AND cliente_id = ?2 AND excluido_em IS NULL').bind(id, dono),
    DB.prepare('SELECT snapshot FROM questionario_versoes WHERE id = (SELECT versao_id FROM briefings WHERE id = ?1 AND cliente_id = ?2 AND excluido_em IS NULL)').bind(id, dono),
    DB.prepare(`SELECT id, nome, tipo, tamanho, chave_pergunta, criado_em FROM anexos WHERE ${meu} AND excluido_em IS NULL ORDER BY criado_em`).bind(id, dono),
    DB.prepare('SELECT slug, nome, ordem FROM categorias WHERE excluido_em IS NULL ORDER BY ordem'),
    DB.prepare(`SELECT chave, valor FROM respostas WHERE ${meu}`).bind(id, dono)
  ]);
  const b: any = rb.results[0];
  if (!b) falha(404, 'Briefing não encontrado.');
  const perg = (json((rv.results[0] as any)?.snapshot, { perguntas: [] }).perguntas as any[]).filter((p: any) => p.visivel_cliente).map(paraCliente);
  const anexos = ranx.results, cats = rcat.results;
  const respostas = Object.fromEntries((rresp.results as any[]).map(r => [r.chave, json(r.valor)]));
  return c.json({
    briefing: { id: b.id, categorias: json(b.categorias, []), status: b.status, status_texto: statusCliente[b.status], etapa_atual: b.etapa_atual, enviado_em: b.enviado_em, atualizado_em: b.atualizado_em },
    perguntas: perg, categorias: cats, respostas, anexos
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

// Valida e conclui o briefing (cliente envia, ou a administração conclui o preenchimento em nome dele).
async function concluirBriefing(c: C, b: any, comoAdmin: boolean) {
  if (b.status !== 'rascunho') falha(409, 'Este briefing já foi enviado.');
  const todas = (await snapshot(c, b.versao_id)).filter((p: any) => comoAdmin || p.visivel_cliente);
  const cats = await categoriasTodas(c);
  const etapas = montarEtapas(todas, json(b.categorias, []), cats);
  const resp = await respostasDe(c, b.id);
  const anexos: any = await c.env.DB.prepare('SELECT chave_pergunta k, COUNT(*) n FROM anexos WHERE briefing_id = ? AND excluido_em IS NULL GROUP BY chave_pergunta').bind(b.id).all();
  const comAnexo = new Set((anexos.results as any[]).map(r => r.k));
  const erros: Record<string, string> = {};
  for (const p of perguntasVisiveis(etapas, resp)) {
    if (!p.visivel_cliente && !comoAdmin) continue;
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
  await auditar(c, comoAdmin ? 'concluir' : 'enviar', 'briefing', b.id);
  if (!comoAdmin) {
    const cl: any = await c.env.DB.prepare('SELECT nome, empresa FROM clientes WHERE id = ?').bind(b.cliente_id).first();
    await notificar(c.env.DB, 'novo_briefing', `Novo briefing de ${cl?.empresa || cl?.nome || 'cliente'}`, `Serviços: ${json(b.categorias, []).join(', ')}.`, `#/briefing/${b.id}`);
  }
}
cli.post('/briefings/:id/enviar', async c => {
  await concluirBriefing(c, await meuBriefing(c, c.req.param('id')), false);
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
  await notificar(c.env.DB, 'exclusao', 'Pedido de exclusão de dados (LGPD)', 'Prazo de atendimento: 15 dias.', `#/clientes/${c.get('usuario').cliente_id}`);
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

// Dia no fuso de Brasília (UTC−3), para os gráficos do painel.
const DIA_BR = (col: string) => `date(${col}, '-3 hours')`;
function ultimosDias(n: number) {
  const r: string[] = [];
  for (let i = n - 1; i >= 0; i--) r.push(new Date(Date.now() - 3 * 3600000 - i * 86400000).toISOString().slice(0, 10));
  return r;
}
adm.get('/resumo', async c => {
  const db = c.env.DB;
  const um = async (sql: string, ...p: unknown[]) => ((await db.prepare(sql).bind(...p).first()) as any)?.n ?? 0;
  const ativos = 'b.excluido_em IS NULL AND cl.excluido_em IS NULL';
  const dias = ultimosDias(7), ini = dias[0];
  const serie = async (sql: string) => {
    const rs = (await db.prepare(sql).bind(ini).all()).results as any[];
    const m = Object.fromEntries(rs.map(r => [r.d, r.n]));
    return dias.map(d => m[d] || 0);
  };
  const recentes = (await db.prepare(`SELECT b.id, b.categorias, b.status, b.complexidade, b.enviado_em, b.atualizado_em, b.origem, cl.nome cliente, cl.empresa, v.numero versao
    FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id LEFT JOIN questionario_versoes v ON v.id = b.versao_id
    WHERE ${ativos} ORDER BY COALESCE(b.enviado_em, b.atualizado_em) DESC LIMIT 8`).all()).results as any[];
  const novos = await um(`SELECT COUNT(*) n FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.status = 'enviado' AND ${ativos}`);
  const maisAntigo: any = await db.prepare(`SELECT MIN(b.enviado_em) m FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.status = 'enviado' AND ${ativos}`).first();
  const exclusoes = await um('SELECT COUNT(*) n FROM clientes WHERE exclusao_solicitada_em IS NOT NULL AND excluido_em IS NULL');
  const semConsent = await um('SELECT COUNT(*) n FROM clientes WHERE consentimento_em IS NULL AND excluido_em IS NULL AND ficticio = 0');
  const ultBackup: any = await db.prepare("SELECT tipo, criado_em FROM backups_registro WHERE status = 'ok' AND tipo IN ('download','nuvem','automatico') ORDER BY criado_em DESC LIMIT 1").first();
  const falhaBackup: any = await db.prepare("SELECT criado_em, detalhe FROM backups_registro WHERE status = 'falha' ORDER BY criado_em DESC LIMIT 1").first();
  const versoes: any = await db.prepare('SELECT MAX(publicada_em) m FROM questionario_versoes').first();
  const alterado: any = await db.prepare('SELECT MAX(atualizado_em) m FROM perguntas').first();
  const seguranca = await um("SELECT COUNT(*) n FROM notificacoes WHERE tipo = 'seguranca' AND lida_em IS NULL");
  const proximo: any = await db.prepare(`SELECT b.id, b.status, b.categorias, b.atualizado_em, b.enviado_em, cl.nome, cl.empresa, v.numero versao FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id
    LEFT JOIN questionario_versoes v ON v.id = b.versao_id WHERE b.status IN ('em_analise','enviado') AND ${ativos}
    ORDER BY CASE b.status WHEN 'em_analise' THEN 0 ELSE 1 END, COALESCE(b.enviado_em, b.atualizado_em) LIMIT 1`).first();

  const atencao: any[] = [];
  if (novos) atencao.push({ nivel: 'alta', titulo: `${novos} briefing${novos > 1 ? 's' : ''} novo${novos > 1 ? 's' : ''}`, texto: 'Aguardando sua análise. O mais antigo chegou', data: maisAntigo?.m, link: '#/briefings?status=enviado', acao: 'Abrir' });
  if (exclusoes) atencao.push({ nivel: 'media', titulo: `Pedido${exclusoes > 1 ? 's' : ''} de exclusão de dados`, texto: 'LGPD · prazo de 15 dias.', link: '#/clientes?situacao=exclusao', acao: 'Ver' });
  if (seguranca) atencao.push({ nivel: 'alta', titulo: 'Alerta de segurança', texto: `${seguranca} aviso${seguranca > 1 ? 's' : ''} não lido${seguranca > 1 ? 's' : ''}.`, link: '#/notificacoes', acao: 'Ver' });
  if (!c.env.ARQUIVOS) atencao.push({ nivel: 'media', titulo: 'Backup na nuvem desligado', texto: ultBackup ? 'Só cópia local. Último backup:' : 'Nenhum backup feito ainda.', data: ultBackup?.criado_em, link: '#/configuracoes/backup', acao: 'Ver' });
  else if (!ultBackup || Date.now() - Date.parse(ultBackup.criado_em) > 2 * 86400000) atencao.push({ nivel: 'media', titulo: 'Backup atrasado', texto: 'Último backup bem-sucedido:', data: ultBackup?.criado_em, link: '#/configuracoes/backup', acao: 'Ver' });
  if (falhaBackup && (!ultBackup || falhaBackup.criado_em > ultBackup.criado_em)) atencao.push({ nivel: 'alta', titulo: 'Falha no último backup', texto: String(falhaBackup.detalhe || '').slice(0, 120), data: falhaBackup.criado_em, link: '#/configuracoes/backup', acao: 'Ver' });
  if ((alterado?.m || '') > (versoes?.m || '')) atencao.push({ nivel: 'media', titulo: 'Perguntas alteradas sem publicar', texto: 'Novos briefings ainda usam a versão anterior.', link: '#/perguntas', acao: 'Revisar' });
  if (semConsent) atencao.push({ nivel: 'baixa', titulo: `${semConsent} cliente${semConsent > 1 ? 's' : ''} com consentimento pendente`, texto: 'Registrado quando o próprio cliente aceitar.', link: '#/clientes?situacao=consentimento', acao: 'Ver' });

  return c.json({
    briefings_novos: novos,
    em_preenchimento: await um(`SELECT COUNT(*) n FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.status = 'rascunho' AND ${ativos}`),
    em_analise: await um(`SELECT COUNT(*) n FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.status = 'em_analise' AND ${ativos}`),
    clientes: await um('SELECT COUNT(*) n FROM clientes WHERE excluido_em IS NULL AND ficticio = 0'),
    clientes_ficticios: await um('SELECT COUNT(*) n FROM clientes WHERE excluido_em IS NULL AND ficticio = 1'),
    novos_semana: await um(`SELECT COUNT(*) n FROM briefings b WHERE b.excluido_em IS NULL AND ${DIA_BR('b.enviado_em')} >= ?`, ini),
    clientes_mes: await um(`SELECT COUNT(*) n FROM clientes WHERE excluido_em IS NULL AND ficticio = 0 AND substr(${DIA_BR('criado_em')}, 1, 7) = ?`, dias[6].slice(0, 7)),
    exclusoes_pendentes: exclusoes,
    dias,
    series: {
      novos: await serie(`SELECT ${DIA_BR('enviado_em')} d, COUNT(*) n FROM briefings WHERE excluido_em IS NULL AND enviado_em IS NOT NULL AND ${DIA_BR('enviado_em')} >= ? GROUP BY d`),
      preench: await serie(`SELECT ${DIA_BR('criado_em')} d, COUNT(*) n FROM briefings WHERE excluido_em IS NULL AND ${DIA_BR('criado_em')} >= ? GROUP BY d`),
      analise: await serie(`SELECT ${DIA_BR('criado_em')} d, COUNT(*) n FROM auditoria WHERE acao = 'status' AND entidade = 'briefing' AND depois LIKE '%em_analise%' AND ${DIA_BR('criado_em')} >= ? GROUP BY d`),
      clientes: await (async () => {
        const base = await um(`SELECT COUNT(*) n FROM clientes WHERE excluido_em IS NULL AND ficticio = 0 AND ${DIA_BR('criado_em')} < ?`, ini);
        const por = await serie(`SELECT ${DIA_BR('criado_em')} d, COUNT(*) n FROM clientes WHERE excluido_em IS NULL AND ficticio = 0 AND ${DIA_BR('criado_em')} >= ? GROUP BY d`);
        let acc = base; return por.map(n => (acc += n));
      })()
    },
    atencao,
    proximo: proximo ? { ...proximo, categorias: json(proximo.categorias, []) } : null,
    catalogo: (await db.prepare('SELECT status, COUNT(*) n FROM itens_catalogo WHERE excluido_em IS NULL GROUP BY status').all()).results,
    recentes: recentes.map(r => ({ ...r, categorias: json(r.categorias, []) }))
  });
});

/* ----- Notificações ----- */
adm.get('/notificacoes', async c => {
  const itens = (await c.env.DB.prepare('SELECT * FROM notificacoes ORDER BY criado_em DESC LIMIT 60').all()).results;
  const nao: any = await c.env.DB.prepare('SELECT COUNT(*) n FROM notificacoes WHERE lida_em IS NULL').first();
  return c.json({ itens, nao_lidas: nao.n, email_ativo: false /* envio por e-mail desligado até o ponto 3 */ });
});
adm.post('/notificacoes/lidas', async c => {
  const d = await corpo(c);
  if (d.id) await c.env.DB.prepare('UPDATE notificacoes SET lida_em = ? WHERE id = ? AND lida_em IS NULL').bind(agora(), String(d.id)).run();
  else await c.env.DB.prepare('UPDATE notificacoes SET lida_em = ? WHERE lida_em IS NULL').bind(agora()).run();
  return c.json({ ok: true });
});

/* ----- Clientes ----- */
const CAMPOS_CLIENTE = { nome: 120, empresa: 160, documento: 30, email: 254, telefone: 30, whatsapp: 30, segmento: 120, cidade: 120, observacoes_internas: 4000 } as const;
function lerCliente(d: any) {
  const r: Record<string, string | number | null> = {};
  for (const [k, max] of Object.entries(CAMPOS_CLIENTE)) r[k] = texto(d[k], max);
  if (!r.nome) falha(400, 'Informe o nome.', { nome: 'Informe o nome.' });
  if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(r.email))) falha(400, 'E-mail inválido.', { email: 'E-mail inválido.' });
  if (r.email) r.email = String(r.email).toLowerCase();
  r.ficticio = d.ficticio ? 1 : 0;
  return r;
}
// Mantém o acesso (usuário) do cliente em sintonia com o e-mail do cadastro.
async function sincronizarAcesso(c: C, clienteId: string, email: string | null, nome: string) {
  if (!email) return;
  const doCliente: any = await c.env.DB.prepare("SELECT id, email FROM usuarios WHERE cliente_id = ? AND papel = 'cliente'").bind(clienteId).first();
  const outro: any = await c.env.DB.prepare('SELECT id, cliente_id FROM usuarios WHERE email = ?').bind(email).first();
  if (outro && outro.cliente_id !== clienteId) falha(400, 'Este e-mail já é usado por outro acesso.', { email: 'E-mail já usado por outro cliente ou pela administração.' });
  if (doCliente) { if (doCliente.email !== email) await c.env.DB.prepare('UPDATE usuarios SET email = ? WHERE id = ?').bind(email, doCliente.id).run(); }
  else if (!outro) await c.env.DB.prepare("INSERT INTO usuarios (id, email, nome, papel, cliente_id, criado_em) VALUES (?,?,?,'cliente',?,?)").bind(novoId('usr'), email, nome, clienteId, agora()).run();
}
const SITUACOES: Record<string, string> = {
  aberto: "EXISTS (SELECT 1 FROM briefings b WHERE b.cliente_id = cl.id AND b.excluido_em IS NULL AND b.status IN ('rascunho','enviado','em_analise','proposta'))",
  consentimento: 'cl.consentimento_em IS NULL AND cl.ficticio = 0', exclusao: 'cl.exclusao_solicitada_em IS NOT NULL', ficticios: 'cl.ficticio = 1'
};
adm.get('/clientes', async c => {
  const busca = `%${(c.req.query('busca') || '').slice(0, 80)}%`;
  const excl = c.req.query('excluidos') === '1';
  const sit = SITUACOES[c.req.query('situacao') || ''] || '1=1';
  const rs = await c.env.DB.prepare(`SELECT cl.*, (SELECT COUNT(*) FROM briefings b WHERE b.cliente_id = cl.id AND b.excluido_em IS NULL) briefings,
    (SELECT MAX(COALESCE(b.enviado_em, b.atualizado_em)) FROM briefings b WHERE b.cliente_id = cl.id AND b.excluido_em IS NULL) ultimo_briefing
    FROM clientes cl WHERE ${excl ? 'cl.excluido_em IS NOT NULL' : 'cl.excluido_em IS NULL'} AND ${sit} AND (cl.nome LIKE ?1 OR IFNULL(cl.empresa,'') LIKE ?1 OR IFNULL(cl.email,'') LIKE ?1 OR IFNULL(cl.whatsapp,'') LIKE ?1)
    ORDER BY cl.atualizado_em DESC LIMIT 300`).bind(busca).all();
  return c.json(rs.results);
});
adm.get('/clientes/:id', async c => {
  const id = c.req.param('id');
  const cl = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ?').bind(id).first();
  if (!cl) falha(404, 'Cliente não encontrado.');
  const briefings = (await c.env.DB.prepare(`SELECT b.id, b.categorias, b.status, b.complexidade, b.enviado_em, b.criado_em, b.atualizado_em, b.origem, v.numero versao
    FROM briefings b LEFT JOIN questionario_versoes v ON v.id = b.versao_id WHERE b.cliente_id = ? AND b.excluido_em IS NULL ORDER BY b.criado_em DESC`).bind(id).all()).results as any[];
  const historico = (await c.env.DB.prepare(`SELECT a.acao, a.entidade, a.entidade_id, a.criado_em, u.email FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id
    WHERE a.entidade_id = ?1 OR a.entidade_id IN (SELECT id FROM briefings WHERE cliente_id = ?1) OR (a.entidade = 'usuario' AND a.entidade_id IN (SELECT id FROM usuarios WHERE cliente_id = ?1))
    ORDER BY a.criado_em DESC LIMIT 80`).bind(id).all()).results;
  const acesso: any = await c.env.DB.prepare("SELECT email, ultimo_acesso, ativo FROM usuarios WHERE cliente_id = ? AND papel = 'cliente'").bind(id).first();
  return c.json({ cliente: cl, briefings: briefings.map(b => ({ ...b, categorias: json(b.categorias, []) })), historico, acesso, ambiente: c.env.AMBIENTE });
});
// Nome comparável: sem acentos, maiúsculas, espaços e pontuação ("Teste 2" = "teste2").
const nomeComparavel = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
adm.post('/clientes', async c => {
  const bruto = await corpo(c), d = lerCliente(bruto);
  const chave = chaveIdem(bruto.chave_criacao);
  const ja: any = chave ? await c.env.DB.prepare('SELECT id FROM clientes WHERE chave_criacao = ?').bind(chave).first() : null;
  if (ja) return c.json({ id: ja.id, repetido: true }, 200);
  const id = novoId('cli'), t = agora();
  if (d.email) { const o: any = await c.env.DB.prepare('SELECT id FROM usuarios WHERE email = ?').bind(d.email).first(); if (o) falha(400, 'Este e-mail já é usado por outro acesso.', { email: 'E-mail já usado por outro cliente ou pela administração.' }); }
  // Cadastro digitado duas vezes: avisa antes de criar outro cliente com o mesmo nome (a administração pode confirmar).
  if (bruto.confirmar_parecido !== true) {
    const alvo = nomeComparavel(d.nome);
    const iguais = ((await c.env.DB.prepare('SELECT id, nome FROM clientes WHERE excluido_em IS NULL').all()).results as any[]).filter(x => alvo && nomeComparavel(x.nome) === alvo);
    if (iguais.length) return c.json({ erro: `Já existe um cliente chamado “${iguais[0].nome}”.`, parecido: iguais.map(x => ({ id: x.id, nome: x.nome })) }, 409);
  }
  try {
    await c.env.DB.prepare('INSERT INTO clientes (id, nome, empresa, documento, email, telefone, whatsapp, segmento, cidade, observacoes_internas, ficticio, chave_criacao, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, d.nome, d.empresa, d.documento, d.email, d.telefone, d.whatsapp, d.segmento, d.cidade, d.observacoes_internas, d.ficticio, chave, t, t).run();
  } catch (e) {
    // Mesmo pedido chegou duas vezes ao mesmo tempo: o banco aceitou só um.
    const outro: any = violouUnico(e) && chave ? await c.env.DB.prepare('SELECT id FROM clientes WHERE chave_criacao = ?').bind(chave).first() : null;
    if (outro) return c.json({ id: outro.id, repetido: true }, 200);
    throw e;
  }
  // Com e-mail, o cliente poderá entrar com código e verá os próprios briefings (o consentimento LGPD fica pendente até ele aceitar).
  await sincronizarAcesso(c, id, d.email as string | null, String(d.nome));
  await auditar(c, 'criar', 'cliente', id, undefined, d);
  return c.json({ id }, 201);
});
adm.put('/clientes/:id', async c => {
  const antes: any = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!antes) falha(404, 'Cliente não encontrado.');
  const d = lerCliente(await corpo(c));
  await sincronizarAcesso(c, antes.id, d.email as string | null, String(d.nome));
  await c.env.DB.prepare('UPDATE clientes SET nome=?, empresa=?, documento=?, email=?, telefone=?, whatsapp=?, segmento=?, cidade=?, observacoes_internas=?, ficticio=?, atualizado_em=? WHERE id=?')
    .bind(d.nome, d.empresa, d.documento, d.email, d.telefone, d.whatsapp, d.segmento, d.cidade, d.observacoes_internas, d.ficticio, agora(), antes.id).run();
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
// Acesso de teste à área do cliente: só no ambiente de teste e para cliente fictício. Link de uso único, 30 minutos.
adm.post('/clientes/:id/acesso-teste', async c => {
  if (c.env.AMBIENTE !== 'teste') falha(403, 'O acesso de teste fica desligado fora do ambiente de testes.');
  const cl: any = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!cl) falha(404, 'Cliente não encontrado.');
  if (!cl.ficticio) falha(400, 'Acesso de teste só para cliente marcado como fictício.');
  if (!cl.email) falha(400, 'Cadastre um e-mail (pode ser fictício) para o cliente de teste.');
  const l = await criarLink(c, 'teste', cl.id, null);
  await auditar(c, 'gerar_link', 'cliente', cl.id, undefined, { tipo: 'teste' });
  return c.json({ caminho: `/#/acesso/${l.token}`, expira_em: l.expira_em, minutos: DURACAO_LINK.teste }, 201);
});

/* ----- Lixeira genérica (exclusão recuperável) ----- */
const EXCLUIVEIS: Record<string, string> = { clientes: 'cliente', briefings: 'briefing', perguntas: 'pergunta', itens_catalogo: 'item', categorias: 'categoria', calculos: 'calculo' };
adm.delete('/:tabela{clientes|briefings|perguntas|itens_catalogo|categorias|calculos}/:id', async c => {
  const tab = c.req.param('tabela'), id = c.req.param('id');
  const r = await c.env.DB.prepare(`UPDATE ${tab} SET excluido_em = ? WHERE id = ? AND excluido_em IS NULL`).bind(agora(), id).run();
  if (!r.meta.changes) falha(404, 'Registro não encontrado.');
  if (tab === 'clientes') {
    await c.env.DB.prepare('UPDATE usuarios SET ativo = 0 WHERE cliente_id = ?').bind(id).run();
    await c.env.DB.prepare('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE cliente_id = ?)').bind(id).run();
  }
  await auditar(c, 'excluir', EXCLUIVEIS[tab], id);
  return c.json({ ok: true });
});
adm.post('/lixeira/:tabela{clientes|briefings|perguntas|itens_catalogo|categorias|calculos}/:id/restaurar', async c => {
  const tab = c.req.param('tabela'), id = c.req.param('id');
  if (tab === 'briefings') {
    const cl: any = await c.env.DB.prepare('SELECT cl.nome, cl.excluido_em FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.id = ?').bind(id).first();
    if (cl?.excluido_em) falha(409, `Restaure primeiro o cliente ${cl.nome}.`);
  }
  const r = await c.env.DB.prepare(`UPDATE ${tab} SET excluido_em = NULL WHERE id = ? AND excluido_em IS NOT NULL`).bind(id).run();
  if (!r.meta.changes) falha(404, 'Registro não encontrado na lixeira.');
  if (tab === 'clientes') await c.env.DB.prepare('UPDATE usuarios SET ativo = 1 WHERE cliente_id = ?').bind(id).run();
  await auditar(c, 'restaurar', EXCLUIVEIS[tab], id);
  return c.json({ ok: true });
});
adm.get('/lixeira', async c => {
  const itens: any[] = [];
  const cols: Record<string, string> = { clientes: 'nome', briefings: "'Briefing de ' || IFNULL((SELECT nome FROM clientes WHERE id = briefings.cliente_id), '?')", perguntas: 'rotulo', itens_catalogo: 'nome', categorias: 'nome', calculos: "IFNULL(titulo, 'Cálculo')" };
  for (const [t, col] of Object.entries(cols)) {
    const rs = (await c.env.DB.prepare(`SELECT id, ${col} titulo, excluido_em FROM ${t} WHERE excluido_em IS NOT NULL ORDER BY excluido_em DESC LIMIT 100`).all()).results as any[];
    rs.forEach(r => itens.push({ ...r, tabela: t, tipo: EXCLUIVEIS[t] }));
  }
  return c.json(itens.sort((a, b) => (a.excluido_em < b.excluido_em ? 1 : -1)));
});

/* ----- Briefings ----- */
const STATUS = ['rascunho', 'enviado', 'em_analise', 'proposta', 'arquivado'];
adm.get('/briefings', async c => {
  const st = c.req.query('status'), busca = `%${(c.req.query('busca') || '').slice(0, 80)}%`;
  const comSt = !!st && STATUS.includes(st);
  const rs = (await c.env.DB.prepare(`SELECT b.id, b.categorias, b.status, b.complexidade, b.pontos_complexidade, b.horas_adicionais, b.enviado_em, b.atualizado_em, b.origem, cl.id cliente_id, cl.nome cliente, cl.empresa, v.numero versao
    FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id LEFT JOIN questionario_versoes v ON v.id = b.versao_id
    WHERE b.excluido_em IS NULL AND cl.excluido_em IS NULL ${comSt ? 'AND b.status = ?2' : ''} AND (cl.nome LIKE ?1 OR IFNULL(cl.empresa,'') LIKE ?1 OR b.categorias LIKE ?1)
    ORDER BY COALESCE(b.enviado_em, b.atualizado_em) DESC LIMIT 300`).bind(busca, ...(comSt ? [st] : [])).all()).results as any[];
  const contagem = Object.fromEntries(((await c.env.DB.prepare('SELECT b.status, COUNT(*) n FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.excluido_em IS NULL AND cl.excluido_em IS NULL GROUP BY b.status').all()).results as any[]).map(r => [r.status, r.n]));
  return c.json({ itens: rs.map(r => ({ ...r, categorias: json(r.categorias, []) })), contagem });
});
async function slugsValidos(c: C, lista: unknown) {
  const todas = (await categoriasTodas(c)).map(x => x.slug);
  const cats = Array.isArray(lista) ? [...new Set(lista.map(String))].filter(s => todas.includes(s)) : [];
  if (!cats.length) falha(400, 'Selecione pelo menos um serviço.', { categorias: 'Selecione pelo menos um serviço.' });
  return cats;
}
// Novo briefing pela administração: para cliente existente ou cadastrado na hora.
adm.post('/briefings', async c => {
  const d = await corpo(c);
  const chave = chaveIdem(d.chave_criacao);
  const ja = await briefingPorChave(c, chave);
  if (ja) return c.json({ id: ja.id, cliente_id: ja.cliente_id, repetido: true }, 200);
  const cats = await slugsValidos(c, d.categorias);
  let clienteId = String(d.cliente_id || '');
  if (!clienteId && d.novo_cliente) {
    const nc = lerCliente(d.novo_cliente);
    const doPedido: any = chave ? await c.env.DB.prepare('SELECT id FROM clientes WHERE chave_criacao = ?').bind(chave).first() : null;
    if (doPedido) clienteId = doPedido.id; // reenvio: o cliente novo já foi cadastrado por este mesmo pedido
    else {
      clienteId = novoId('cli'); const t = agora();
      if (nc.email) { const o: any = await c.env.DB.prepare('SELECT id FROM usuarios WHERE email = ?').bind(nc.email).first(); if (o) falha(400, 'Este e-mail já é usado por outro acesso.', { email: 'E-mail já usado.' }); }
      try {
        await c.env.DB.prepare('INSERT INTO clientes (id, nome, empresa, email, whatsapp, ficticio, chave_criacao, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?)')
          .bind(clienteId, nc.nome, nc.empresa, nc.email, nc.whatsapp, nc.ficticio, chave, t, t).run();
        await sincronizarAcesso(c, clienteId, nc.email as string | null, String(nc.nome));
        await auditar(c, 'criar', 'cliente', clienteId, undefined, nc);
      } catch (e) {
        const outro: any = violouUnico(e) && chave ? await c.env.DB.prepare('SELECT id FROM clientes WHERE chave_criacao = ?').bind(chave).first() : null;
        if (!outro) throw e;
        clienteId = outro.id; // pedido repetido ao mesmo tempo: usa o cliente que o outro pedido cadastrou
      }
    }
  }
  const cl: any = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ? AND excluido_em IS NULL').bind(clienteId).first();
  if (!cl) falha(400, 'Escolha um cliente.', { cliente_id: 'Escolha um cliente ou cadastre um novo.' });
  const v = await versaoAtual(c);
  const id = novoId('brf'), t = agora();
  let gravou = false;
  try {
    gravou = await inserirBriefing(c, { id, cliente: cl.id, versao: v.id, cats, origem: 'admin', por: c.get('usuario').id, chave, t }, d.criar_outro === true);
  } catch (e) {
    const outro = violouUnico(e) ? await briefingPorChave(c, chave) : null;
    if (outro) return c.json({ id: outro.id, cliente_id: outro.cliente_id, repetido: true }, 200);
    throw e;
  }
  if (!gravou) {
    const outro = await briefingPorChave(c, chave);
    if (outro) return c.json({ id: outro.id, cliente_id: outro.cliente_id, repetido: true }, 200);
    return (await avisoEquivalente(c, cl.id, cats, false)) ?? falha(409, 'Não foi possível criar agora. Tente de novo.');
  }
  const pre: Record<string, unknown> = { 'geral.nome': cl.nome, 'geral.email': cl.email, 'geral.whatsapp': cl.whatsapp, 'geral.empresa': cl.empresa, 'geral.segmento': cl.segmento };
  const lote = Object.entries(pre).filter(([, val]) => !vazio(val)).map(([k, val]) => c.env.DB.prepare('INSERT INTO respostas (briefing_id, chave, valor, atualizado_em) VALUES (?,?,?,?)').bind(id, k, JSON.stringify(val), t));
  if (lote.length) await c.env.DB.batch(lote);
  await auditar(c, 'criar', 'briefing', id, undefined, { categorias: cats, origem: 'admin', cliente_id: cl.id });
  return c.json({ id, cliente_id: cl.id }, 201);
});
async function briefingAdm(c: C, id: string) {
  const b: any = await c.env.DB.prepare('SELECT * FROM briefings WHERE id = ? AND excluido_em IS NULL').bind(id).first();
  if (!b) falha(404, 'Briefing não encontrado.');
  return b;
}
adm.get('/briefings/:id', async c => {
  // Uma única ida ao banco (o banco fica longe do Brasil: cada consulta separada somava atraso).
  const DB = c.env.DB, id = c.req.param('id'), daVersao = 'id = (SELECT versao_id FROM briefings WHERE id = ?1)';
  const [rb, rv, rcat, rresp, ranx, ratual, rconf, rcalc] = await DB.batch([
    DB.prepare('SELECT b.*, cl.nome cliente, cl.empresa, cl.email, cl.ficticio, cl.excluido_em cliente_excluido FROM briefings b JOIN clientes cl ON cl.id = b.cliente_id WHERE b.id = ?1').bind(id),
    DB.prepare(`SELECT snapshot, numero FROM questionario_versoes WHERE ${daVersao}`).bind(id),
    DB.prepare('SELECT * FROM categorias WHERE excluido_em IS NULL ORDER BY ordem'),
    DB.prepare('SELECT chave, valor FROM respostas WHERE briefing_id = ?1').bind(id),
    DB.prepare('SELECT id, nome, tipo, tamanho, chave_pergunta, criado_em FROM anexos WHERE briefing_id = ?1 AND excluido_em IS NULL').bind(id),
    DB.prepare('SELECT numero FROM questionario_versoes ORDER BY numero DESC LIMIT 1'),
    DB.prepare('SELECT chave, valor FROM configuracoes'),
    DB.prepare('SELECT id, titulo, resultado, criado_em FROM calculos WHERE briefing_id = ?1 AND excluido_em IS NULL ORDER BY criado_em DESC').bind(id)
  ]);
  const b: any = rb.results[0];
  if (!b) falha(404, 'Briefing não encontrado.');
  const versao: any = rv.results[0], atual: any = ratual.results[0];
  const perg = json(versao?.snapshot, { perguntas: [] }).perguntas as any[];
  const etapas = montarEtapas(perg, json(b.categorias, []), rcat.results as any[]);
  const resp = Object.fromEntries((rresp.results as any[]).map(r => [r.chave, json(r.valor)]));
  const anexos = ranx.results;
  const cf = Object.fromEntries((rconf.results as any[]).map(r => [r.chave, json(r.valor)]));
  const calc = pontuar(etapas.flatMap((e: any) => e.perguntas), resp);
  const usadas = new Set(etapas.flatMap((e: any) => e.perguntas.map((p: any) => p.chave)));
  const porChave = new Map(perg.map((p: any) => [p.chave, p]));
  // Respostas guardadas que não pertencem às etapas atuais (serviço retirado, por exemplo): preservadas e exibidas à parte.
  const outras = Object.entries(resp).filter(([k]) => !usadas.has(k)).map(([k, v]) => ({ chave: k, rotulo: (porChave.get(k) as any)?.rotulo || k, valor: v }));
  return c.json({
    briefing: { ...b, categorias: json(b.categorias, []), versao: versao?.numero, versao_atual: atual?.numero },
    estimativa: { ...calc, complexidade: classificar(calc.pontos, cf.complexidade_limites) },
    etapas: etapas.map((e: any) => ({ id: e.id, nome: e.nome, perguntas: e.perguntas.filter((p: any) => avaliarCondicao(p.condicao, resp)).map((p: any) => ({ chave: p.chave, rotulo: p.rotulo, tipo: p.tipo, secao: p.secao, visivel_cliente: p.visivel_cliente, opcoes: p.opcoes, valor: resp[p.chave] ?? null })) })),
    outras, anexos,
    calculos: (rcalc.results as any[]).map((k: any) => ({ ...k, resultado: json(k.resultado) }))
  });
});
// Formulário completo para a administração preencher em nome do cliente (inclui perguntas internas).
adm.get('/briefings/:id/formulario', async c => {
  const DB = c.env.DB, id = c.req.param('id');
  const [rb, rv, rresp, rcat] = await DB.batch([
    DB.prepare('SELECT b.*, cl.nome cliente, cl.empresa FROM briefings b LEFT JOIN clientes cl ON cl.id = b.cliente_id WHERE b.id = ?1 AND b.excluido_em IS NULL').bind(id),
    DB.prepare('SELECT snapshot, numero FROM questionario_versoes WHERE id = (SELECT versao_id FROM briefings WHERE id = ?1)').bind(id),
    DB.prepare('SELECT chave, valor FROM respostas WHERE briefing_id = ?1').bind(id),
    DB.prepare('SELECT slug, nome, ordem FROM categorias WHERE excluido_em IS NULL ORDER BY ordem')
  ]);
  const b: any = rb.results[0];
  if (!b) falha(404, 'Briefing não encontrado.');
  const versao: any = rv.results[0];
  const perg = (json(versao?.snapshot, { perguntas: [] }).perguntas as any[]).map((p: any) => ({ ...paraCliente(p), visivel_cliente: p.visivel_cliente }));
  const resp = Object.fromEntries((rresp.results as any[]).map(r => [r.chave, json(r.valor)]));
  return c.json({ briefing: { id: b.id, status: b.status, categorias: json(b.categorias, []), etapa_atual: b.etapa_atual, versao: versao?.numero, cliente: b.cliente, empresa: b.empresa, cliente_id: b.cliente_id },
    perguntas: perg, categorias: rcat.results, respostas: resp, anexos: [] });
});
adm.put('/briefings/:id/respostas', async c => {
  const b = await briefingAdm(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'Este briefing já foi concluído. Mude a situação para "Em preenchimento" para editar.');
  const dados = await corpo(c);
  const perg = new Map((await snapshot(c, b.versao_id)).filter((p: any) => p.tipo !== 'anexo').map((p: any) => [p.chave, p]));
  const resp = dados.respostas && typeof dados.respostas === 'object' ? dados.respostas : {};
  const erros: Record<string, string> = {}, t = agora(), lote: D1PreparedStatement[] = [];
  for (const [k, v] of Object.entries(resp)) {
    const p: any = perg.get(k); if (!p) continue;
    const e = validarResposta(p, v); if (e) { erros[k] = e; continue; }
    lote.push(vazio(v) ? c.env.DB.prepare('DELETE FROM respostas WHERE briefing_id = ? AND chave = ?').bind(b.id, k)
      : c.env.DB.prepare('INSERT INTO respostas (briefing_id, chave, valor, atualizado_em) VALUES (?,?,?,?) ON CONFLICT(briefing_id, chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em').bind(b.id, k, JSON.stringify(v), t));
  }
  lote.push(c.env.DB.prepare('UPDATE briefings SET atualizado_em = ? WHERE id = ?').bind(t, b.id));
  await c.env.DB.batch(lote);
  if (Object.keys(resp).length) await auditar(c, 'preencher', 'briefing', b.id, undefined, { chaves: Object.keys(resp).filter(k => !erros[k]) });
  return c.json({ ok: true, salvo_em: t, erros });
});
adm.put('/briefings/:id/servicos', async c => {
  const b = await briefingAdm(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'Só é possível trocar serviços com o briefing em preenchimento.');
  const cats = await slugsValidos(c, (await corpo(c)).categorias);
  await c.env.DB.prepare('UPDATE briefings SET categorias = ?, atualizado_em = ? WHERE id = ?').bind(JSON.stringify(cats), agora(), b.id).run();
  await auditar(c, 'servicos', 'briefing', b.id, json(b.categorias, []), cats);
  return c.json({ ok: true });
});
adm.post('/briefings/:id/concluir', async c => {
  await concluirBriefing(c, await briefingAdm(c, c.req.param('id')), true);
  return c.json({ ok: true });
});
// Duplicar: novo rascunho para o mesmo cliente, na versão atual do questionário, copiando as respostas que ainda existem.
adm.post('/briefings/:id/duplicar', async c => {
  const b = await briefingAdm(c, c.req.param('id'));
  const v = await versaoAtual(c), novas = new Set((await snapshot(c, v.id)).map((p: any) => p.chave));
  const id = novoId('brf'), t = agora();
  await c.env.DB.prepare("INSERT INTO briefings (id, cliente_id, versao_id, categorias, origem, criado_por, criado_em, atualizado_em) VALUES (?,?,?,?,'admin',?,?,?)")
    .bind(id, b.cliente_id, v.id, b.categorias, c.get('usuario').id, t, t).run();
  const rs = ((await c.env.DB.prepare('SELECT chave, valor FROM respostas WHERE briefing_id = ?').bind(b.id).all()).results as any[]).filter(r => novas.has(r.chave));
  if (rs.length) await c.env.DB.batch(rs.map(r => c.env.DB.prepare('INSERT INTO respostas (briefing_id, chave, valor, atualizado_em) VALUES (?,?,?,?)').bind(id, r.chave, r.valor, t)));
  await auditar(c, 'duplicar', 'briefing', id, undefined, { origem: b.id, respostas: rs.length });
  return c.json({ id, copiadas: rs.length }, 201);
});
// Link individual e seguro para o cliente preencher (uso único, 7 dias).
adm.post('/briefings/:id/link', async c => {
  const b = await briefingAdm(c, c.req.param('id'));
  if (b.status !== 'rascunho') falha(409, 'O briefing já foi concluído.');
  const cl: any = await c.env.DB.prepare('SELECT email FROM clientes WHERE id = ? AND excluido_em IS NULL').bind(b.cliente_id).first();
  if (!cl?.email) falha(400, 'Cadastre o e-mail do cliente antes de gerar o link.');
  const l = await criarLink(c, 'briefing', b.cliente_id, b.id);
  await auditar(c, 'gerar_link', 'briefing', b.id, undefined, { tipo: 'briefing' });
  return c.json({ caminho: `/#/acesso/${l.token}`, expira_em: l.expira_em }, 201);
});
adm.put('/briefings/:id/status', async c => {
  const d = await corpo(c);
  if (!STATUS.includes(d.status)) falha(400, 'Status inválido.');
  const antes: any = await c.env.DB.prepare('SELECT status FROM briefings WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!antes) falha(404, 'Briefing não encontrado.');
  await c.env.DB.prepare('UPDATE briefings SET status = ?, atualizado_em = ? WHERE id = ?').bind(d.status, agora(), c.req.param('id')).run();
  await auditar(c, 'status', 'briefing', c.req.param('id'), { status: antes.status }, { status: d.status });
  return c.json({ ok: true });
});
// Briefing consolidado em texto (base para proposta e para o prompt de IA).
adm.get('/briefings/:id/consolidado', async c => {
  const res: any = await (await app.request(`/api/admin/briefings/${c.req.param('id')}`, { headers: c.req.raw.headers }, c.env)).json();
  if (res.erro) falha(404, res.erro);
  const fmt = (v: any) => Array.isArray(v) ? v.join(', ') : v === 'sim' ? 'Sim' : v === 'nao' ? 'Não' : v == null ? '—' : String(v);
  const linhas = [`# Briefing · ${res.briefing.cliente}${res.briefing.empresa ? ' · ' + res.briefing.empresa : ''}`, `Serviços: ${res.briefing.categorias.join(', ')}`, `Enviado em: ${res.briefing.enviado_em || 'não enviado'}`, `Questionário: versão ${res.briefing.versao}`, ''];
  for (const e of res.etapas) { linhas.push(`## ${e.nome}`); for (const p of e.perguntas) if (p.tipo !== 'anexo') linhas.push(`- ${p.rotulo}: ${fmt(p.valor)}`); linhas.push(''); }
  linhas.push(`Anexos: ${res.anexos.map((a: any) => a.nome).join(', ') || 'nenhum'}`);
  return c.json({ markdown: linhas.join('\n') });
});


/* ----- Editor de perguntas ----- */
const TIPOS_P = ['texto', 'texto_longo', 'email', 'telefone', 'numero', 'data', 'escolha', 'multipla', 'sim_nao', 'escala', 'referencias', 'anexo'];
const OPS = ['igual', 'diferente', 'contem', 'preenchido', 'vazio'];
const slugTxt = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'pergunta';
// Identificador técnico gerado a partir do grupo e do texto da pergunta, sem repetir.
async function chaveAutomatica(c: C, grupo: string, rotulo: string) {
  const g = grupo === 'sites' ? 'site' : slugTxt(grupo), base = `${g}.${slugTxt(rotulo).split('_').slice(0, 5).join('_')}`;
  for (let i = 0; i < 50; i++) {
    const k = i ? `${base}_${i + 1}` : base;
    if (!(await c.env.DB.prepare('SELECT 1 FROM perguntas WHERE chave = ?').bind(k).first())) return k;
  }
  return `${g}.p_${Date.now().toString(36)}`;
}
async function lerPergunta(c: C, d: any, idAtual?: string) {
  let chave = String(d.chave || '').trim();
  if (!chave && !idAtual) chave = await chaveAutomatica(c, Array.isArray(d.categorias) && d.categorias[0] ? String(d.categorias[0]) : 'geral', String(d.rotulo || ''));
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
adm.post('/perguntas/:id/duplicar', async c => {
  const o: any = await c.env.DB.prepare('SELECT * FROM perguntas WHERE id = ? AND excluido_em IS NULL').bind(c.req.param('id')).first();
  if (!o) falha(404, 'Pergunta não encontrada.');
  const id = novoId('perg'), t = agora(), chave = await chaveAutomatica(c, json(o.categorias, ['geral'])[0], o.rotulo);
  await c.env.DB.prepare(`INSERT INTO perguntas (id, chave, categorias, secao, ordem, rotulo, ajuda, tipo, opcoes, obrigatoria, condicao, visivel_cliente, impacto_complexidade, impacto_horas, ativa, criado_em, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`).bind(id, chave, o.categorias, o.secao, o.ordem + 1, `${o.rotulo} (cópia)`, o.ajuda, o.tipo, o.opcoes, o.obrigatoria, o.condicao, o.visivel_cliente, o.impacto_complexidade, o.impacto_horas, t, t).run();
  await auditar(c, 'duplicar', 'pergunta', id, undefined, { origem: o.id });
  return c.json({ id }, 201);
});
// Ativar ou desativar sem perder histórico (briefings antigos continuam com a versão em que começaram).
adm.put('/perguntas/:id/ativa', async c => {
  const d = await corpo(c);
  const r = await c.env.DB.prepare('UPDATE perguntas SET ativa = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL').bind(d.ativa ? 1 : 0, agora(), c.req.param('id')).run();
  if (!r.meta.changes) falha(404, 'Pergunta não encontrada.');
  await auditar(c, d.ativa ? 'ativar' : 'desativar', 'pergunta', c.req.param('id'));
  return c.json({ ok: true });
});
// Diferenças entre as perguntas atuais e a última versão publicada.
const CAMPOS_DIF: Record<string, string> = { rotulo: 'texto', ajuda: 'explicação', tipo: 'tipo', opcoes: 'opções', obrigatoria: 'obrigatória', condicao: 'condição', categorias: 'serviços', visivel_cliente: 'visível ao cliente', secao: 'seção', ordem: 'ordem', impacto_complexidade: 'pontos', impacto_horas: 'horas' };
adm.get('/questionario/diferencas', async c => {
  const ult: any = await c.env.DB.prepare('SELECT id, numero, publicada_em FROM questionario_versoes ORDER BY numero DESC LIMIT 1').first();
  const antes = new Map((ult ? await snapshot(c, ult.id) : []).map((p: any) => [p.chave, p]));
  const atuais = ((await c.env.DB.prepare('SELECT * FROM perguntas WHERE ativa = 1 AND excluido_em IS NULL ORDER BY ordem').all()).results as any[]).map(linhaPergunta);
  const novas: any[] = [], alteradas: any[] = [], removidas: any[] = [];
  for (const p of atuais) {
    const a: any = antes.get(p.chave);
    if (!a) { novas.push({ chave: p.chave, rotulo: p.rotulo }); continue; }
    const campos = Object.keys(CAMPOS_DIF).filter(k => JSON.stringify(a[k] ?? null) !== JSON.stringify(p[k] ?? null));
    if (campos.filter(k => k !== 'ordem').length) alteradas.push({ chave: p.chave, rotulo: p.rotulo, campos: campos.map(k => CAMPOS_DIF[k]), antes: Object.fromEntries(campos.map(k => [k, a[k]])), depois: Object.fromEntries(campos.map(k => [k, p[k]])) });
    antes.delete(p.chave);
  }
  for (const a of antes.values()) removidas.push({ chave: (a as any).chave, rotulo: (a as any).rotulo });
  return c.json({ versao: ult?.numero || 0, publicada_em: ult?.publicada_em || null, proxima: (ult?.numero || 0) + 1, novas, alteradas, removidas });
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
  lgpd_versao: v => typeof v === 'string' && v.length >= 1 && v.length <= 20, anexo_max_mb: v => typeof v === 'number' && v >= 1 && v <= 50,
  anexo_max_arquivos: v => Number.isInteger(v) && v >= 1 && v <= 30,
  notificacoes: v => v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, x]) => ['novo_briefing', 'exclusao', 'backup', 'seguranca'].includes(k) && typeof x === 'boolean')
};
adm.get('/configuracoes', async c => c.json(await conf(c)));
adm.put('/configuracoes', async c => {
  const d = await corpo(c), erros: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) if (!CONF_REGRAS[k] || !CONF_REGRAS[k](v)) erros[k] = 'Valor inválido.';
  if (Object.keys(erros).length) falha(400, 'Revise os valores.', erros);
  const antes = await conf(c), t = agora();
  await c.env.DB.batch(Object.entries(d).map(([k, v]) => c.env.DB.prepare('INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?,?,?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em').bind(k, JSON.stringify(v), t)));
  await auditar(c, 'atualizar', 'configuracoes', null, Object.fromEntries(Object.keys(d).map(k => [k, antes[k]])), d);
  return c.json({ ok: true });
});
adm.get('/sistema', async c => {
  const u = c.get('usuario');
  return c.json({ ambiente: c.env.AMBIENTE, r2: !!c.env.ARQUIVOS, email: !!c.env.RESEND_API_KEY, access: !!(c.env.ACCESS_EQUIPE && c.env.ACCESS_AUD), turnstile: !!c.env.TURNSTILE_SECRET,
    conta: { email: u.email, nome: u.nome }, acesso_teste: c.env.AMBIENTE === 'teste', versao: 'V01.1' });
});

/* ----- Conta e segurança: sessões ativas da administração ----- */
adm.get('/sessoes', async c => {
  const rs = (await c.env.DB.prepare('SELECT id, ip, agente, criado_em, expira_em FROM sessoes WHERE usuario_id = ? AND expira_em > ? ORDER BY criado_em DESC').bind(c.get('usuario').id, agora()).all()).results as any[];
  return c.json(rs.map(r => ({ ...r, atual: r.id === c.get('sessaoId') })));
});
adm.delete('/sessoes/:id', async c => {
  const r = await c.env.DB.prepare('DELETE FROM sessoes WHERE id = ? AND usuario_id = ?').bind(c.req.param('id'), c.get('usuario').id).run();
  if (!r.meta.changes) falha(404, 'Sessão não encontrada.');
  await auditar(c, 'encerrar_sessao', 'usuario', c.get('usuario').id);
  return c.json({ ok: true });
});
adm.post('/sessoes/encerrar-outras', async c => {
  const r = await c.env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ? AND id != ?').bind(c.get('usuario').id, c.get('sessaoId')).run();
  await auditar(c, 'encerrar_sessoes', 'usuario', c.get('usuario').id, undefined, { encerradas: r.meta.changes });
  return c.json({ ok: true, encerradas: r.meta.changes });
});

/* ----- Histórico de alterações ----- */
adm.get('/auditoria', async c => {
  const ent = c.req.query('entidade') || '', pag = Math.max(0, Math.min(200, Number(c.req.query('pagina')) || 0));
  const comEnt = /^[a-z_]{2,30}$/.test(ent);
  const rs = (await c.env.DB.prepare(`SELECT a.id, a.acao, a.entidade, a.entidade_id, a.antes, a.depois, a.criado_em, u.email FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id
    ${comEnt ? 'WHERE a.entidade = ?1' : ''} ORDER BY a.criado_em DESC LIMIT 101 OFFSET ${pag * 100}`).bind(...(comEnt ? [ent] : [])).all()).results as any[];
  const itens = rs.slice(0, 100).map(r => ({ ...r, antes: json(r.antes), depois: json(r.depois) }));
  return c.json(c.req.query('pagina') != null ? { itens, mais: rs.length > 100 } : itens);
});

/* ----- Backup e restauração ----- */
adm.get('/backup', async c => {
  try {
    const b = await gerarBackup(c.env.DB, c.env.AMBIENTE);
    await registrarBackup(c.env.DB, 'download', 'ok', 'Cópia baixada pelo painel.', contar(b), c.get('usuario').id);
    await auditar(c, 'baixar', 'backup', null);
    c.header('Content-Disposition', `attachment; filename="jl-backup-${c.env.AMBIENTE}-${b.gerado_em.slice(0, 10)}.json"`);
    return c.json(b);
  } catch (e) {
    await registrarBackup(c.env.DB, 'download', 'falha', String((e as Error).message || e).slice(0, 300));
    await notificar(c.env.DB, 'backup', 'Falha ao gerar a cópia de segurança', 'Tente de novo; se persistir, verifique o banco.', '#/configuracoes/backup');
    throw e;
  }
});
adm.post('/backup', async c => {
  if (!c.env.ARQUIVOS) falha(503, 'Backup na nuvem (R2) ainda não ativado: use "Baixar cópia" enquanto isso.');
  try {
    const r = await gravarBackup(c.env.DB, c.env.ARQUIVOS!, c.env.AMBIENTE);
    await registrarBackup(c.env.DB, 'nuvem', 'ok', r.chave, r.linhas, c.get('usuario').id);
    await auditar(c, 'gravar', 'backup', r.chave);
    return c.json(r, 201);
  } catch (e) {
    await registrarBackup(c.env.DB, 'nuvem', 'falha', String((e as Error).message || e).slice(0, 300), undefined, c.get('usuario').id);
    await notificar(c.env.DB, 'backup', 'Falha no backup na nuvem', String((e as Error).message || e).slice(0, 200), '#/configuracoes/backup');
    falha(502, 'O backup na nuvem falhou. A falha foi registrada; tente de novo ou baixe uma cópia.');
  }
});
adm.get('/backups', async c => {
  if (!c.env.ARQUIVOS) return c.json([]);
  const l = await c.env.ARQUIVOS.list({ prefix: 'backups/' });
  return c.json(l.objects.map(o => ({ chave: o.key, tamanho: o.size, data: o.uploaded })).sort((a, b) => (a.chave < b.chave ? 1 : -1)).slice(0, 60));
});
adm.get('/backup/estado', async c => {
  const reg = (await c.env.DB.prepare('SELECT r.*, u.email FROM backups_registro r LEFT JOIN usuarios u ON u.id = r.usuario_id ORDER BY r.criado_em DESC LIMIT 40').all()).results as any[];
  const ultimoOk = reg.find(r => r.status === 'ok' && ['download', 'nuvem', 'automatico'].includes(r.tipo)) || null;
  return c.json({ r2: !!c.env.ARQUIVOS, ultimo_ok: ultimoOk, registros: reg.map(r => ({ ...r, linhas: json(r.linhas) })), preventivas: await listarPreventivas(c.env.DB) });
});
adm.post('/backup/validar', async c => {
  const b = await c.req.json().catch(() => null);
  return c.json(await validarBackup(c.env.DB, b, c.env.AMBIENTE));
});
// Restauração: valida, guarda cópia preventiva automática do estado atual e substitui tudo numa transação única.
adm.post('/backup/restaurar', async c => {
  const d = await c.req.json().catch(() => null);
  if (!d || d.confirmacao !== 'RESTAURAR') falha(400, 'Digite RESTAURAR para confirmar.', { confirmacao: 'Digite RESTAURAR, em maiúsculas.' });
  const v = await validarBackup(c.env.DB, d.backup, c.env.AMBIENTE);
  if (!v.valido) falha(400, 'O arquivo não passou na verificação. Nada foi alterado.');
  const prev = await copiaPreventiva(c.env.DB, c.env.AMBIENTE);
  await registrarBackup(c.env.DB, 'preventivo', 'ok', `Cópia automática antes da restauração (${prev.id}).`, prev.linhas, c.get('usuario').id);
  const u = c.get('usuario');
  let depois: Record<string, number>;
  try { depois = await restaurarBackup(c.env.DB, d.backup, { id: u.id, email: u.email, nome: u.nome, papel: 'admin' }); }
  catch (e) {
    await registrarBackup(c.env.DB, 'restauracao', 'falha', String((e as Error).message || e).slice(0, 300), undefined, u.id);
    await notificar(c.env.DB, 'backup', 'A restauração falhou', 'Nenhum dado foi alterado (operação desfeita).', '#/configuracoes/backup');
    falha(500, 'A restauração falhou e foi desfeita. Nenhum dado foi alterado.');
  }
  const confere = Object.entries(v.backup).every(([t, n]) => depois![t] === n || (t === 'usuarios' && depois![t] === n + 1));
  await registrarBackup(c.env.DB, 'restauracao', confere ? 'ok' : 'falha', `Backup de ${v.gerado_em || '?'} restaurado. Cópia preventiva: ${prev.id}.${confere ? '' : ' Contagem divergente.'}`, depois!, u.id);
  await auditar(c, 'restaurar', 'backup', prev.id, v.atual, depois!);
  await notificar(c.env.DB, 'backup', 'Backup restaurado', `Dados de ${v.gerado_em || 'data desconhecida'}. Cópia preventiva guardada.`, '#/configuracoes/backup');
  return c.json({ ok: true, antes: v.atual, esperado: v.backup, depois: depois!, confere, preventivo: prev.id });
});
adm.get('/backup/preventivo/:id', async c => {
  const b = await lerPreventiva(c.env.DB, c.req.param('id'));
  if (!b) falha(404, 'Cópia preventiva não encontrada.');
  await auditar(c, 'baixar', 'backup', c.req.param('id'));
  c.header('Content-Disposition', `attachment; filename="jl-preventivo-${c.req.param('id')}.json"`);
  return c.json(b);
});

app.route('/admin', adm);
export default app;
