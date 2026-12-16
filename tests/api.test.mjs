// Testes de integração da API. Exigem o servidor local:  npm run db:local && npm run dev
// Rodar:  BASE=http://localhost:8788 node --test tests/api.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:8788';
const ADMIN = process.env.ADMIN || 'admin@exemplo.com.br';
const sufixo = Date.now().toString(36);

function sessao() {
  let cookie = '';
  const req = async (metodo, caminho, corpo, extra = {}) => {
    const h = { 'x-jl': '1', ...(cookie ? { cookie } : {}), ...(extra.headers || {}) };
    let body;
    if (corpo instanceof FormData) body = corpo; else if (corpo !== undefined) { body = JSON.stringify(corpo); h['content-type'] = 'application/json'; }
    const r = await fetch(BASE + caminho, { method: metodo, headers: h, body, redirect: 'manual' });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
    return { s: r.status, d };
  };
  return {
    get: c => req('GET', c), post: (c, b, e) => req('POST', c, b, e), put: (c, b) => req('PUT', c, b), del: c => req('DELETE', c),
    async entrar(email, extra = {}) {
      const a = await req('POST', '/api/auth/codigo', { email });
      assert.equal(a.s, 200, JSON.stringify(a.d));
      const codigo = a.d.chaveAdmin ? (process.env.CHAVE || 'chave-local-de-teste-123') : a.d.codigoTeste;
      const v = await req('POST', '/api/auth/verificar', { email, codigo, ...extra });
      return v;
    }
  };
}

const adm = sessao(), cliA = sessao(), cliB = sessao();
let briefingA;

test('login de administração e de clientes', async () => {
  assert.equal((await adm.entrar(ADMIN)).d.papel, 'admin');
  const semConsent = await cliA.entrar(`a-${sufixo}@teste.com`, { nome: 'Cliente A' });
  assert.equal(semConsent.s, 400);
  assert.equal((await cliA.entrar(`a-${sufixo}@teste.com`, { nome: 'Cliente A', consentimento: true })).d.papel, 'cliente');
  assert.equal((await cliB.entrar(`b-${sufixo}@teste.com`, { nome: 'Cliente B', consentimento: true })).d.papel, 'cliente');
});

test('código da administração nunca aparece na tela', async () => {
  const r = await sessao().post('/api/auth/codigo', { email: ADMIN });
  assert.equal(r.d.codigoTeste, undefined);
  assert.equal(r.d.chaveAdmin, true);
});

test('código errado conta tentativas', async () => {
  const s = sessao(), email = `c-${sufixo}@teste.com`;
  await s.post('/api/auth/codigo', { email });
  const r = await s.post('/api/auth/verificar', { email, codigo: '000000', nome: 'X', consentimento: true });
  assert.equal(r.s, 400);
  assert.match(r.d.erro, /Restam 4/);
});

test('proteção CSRF: escrita sem cabeçalho é recusada', async () => {
  const r = await fetch(BASE + '/api/auth/codigo', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
  assert.equal(r.status, 403);
});

test('catálogo do cliente mostra só serviços disponíveis e sem preço', async () => {
  const r = await cliA.get('/api/cliente/catalogo');
  assert.equal(r.s, 200);
  assert.ok(!r.d.some(c => c.slug === 'apps'), 'Aplicativos está em aprendizado');
  assert.ok(r.d.every(c => !('preco_lancamento' in c)));
});

test('briefing: criação, perguntas sem dados internos, salvamento e envio', async () => {
  const c = await cliA.post('/api/cliente/briefings', { categorias: ['sites', 'landing', 'apps'] });
  assert.equal(c.s, 201);
  briefingA = c.d.id;
  const g = await cliA.get(`/api/cliente/briefings/${briefingA}`);
  assert.deepEqual(g.d.briefing.categorias, ['sites', 'landing']);
  assert.ok(g.d.perguntas.every(p => !('impacto_complexidade' in p) && !('impacto_horas' in p)));
  assert.ok(g.d.perguntas.every(p => !p.opcoes || p.opcoes.every(o => typeof o === 'string')));
  assert.equal(g.d.respostas['geral.nome'], 'Cliente A');
  const s = await cliA.put(`/api/cliente/briefings/${briefingA}/respostas`, { respostas: { 'site.dominio': 'Opção falsa', 'geral.segmento': 'Cerâmica' }, etapa: 1 });
  assert.ok(s.d.erros['site.dominio']);
  const e1 = await cliA.post(`/api/cliente/briefings/${briefingA}/enviar`, {});
  assert.equal(e1.s, 400);
  assert.ok(e1.d.campos['geral.objetivo']);
  await cliA.put(`/api/cliente/briefings/${briefingA}/respostas`, { respostas: {
    'geral.objetivo': 'Vender peças', 'geral.publico': 'Adultos', 'geral.investimento': 'Prefiro conversar', 'geral.prazo': 'Até 1 mês',
    'site.dominio': 'Preciso contratar', 'landing.acao': 'Deixar contato', 'site.paginas': ['Início', 'Sobre', 'Loja'], 'site.edicao': 'sim', 'site.animacoes': 2
  } });
  const e2 = await cliA.post(`/api/cliente/briefings/${briefingA}/enviar`, {});
  assert.equal(e2.s, 200, JSON.stringify(e2.d));
  assert.equal(e2.d.complexidade, undefined);
  const depois = await cliA.put(`/api/cliente/briefings/${briefingA}/respostas`, { respostas: { 'geral.segmento': 'x' } });
  assert.equal(depois.s, 409);
});

test('isolamento: cliente B não vê o briefing do cliente A nem a administração', async () => {
  assert.equal((await cliB.get(`/api/cliente/briefings/${briefingA}`)).s, 404);
  assert.equal((await cliB.get('/api/admin/resumo')).s, 403);
  assert.equal((await sessao().get('/api/cliente/briefings')).s, 401);
  assert.equal((await adm.get('/api/cliente/briefings')).s, 403);
});

test('anexos: aceita PNG real e recusa arquivo disfarçado', async () => {
  const c = await cliB.post('/api/cliente/briefings', { categorias: ['identidade'] });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const f1 = new FormData(); f1.append('arquivo', new Blob([png]), 'ref.png');
  const ok = await cliB.post(`/api/cliente/briefings/${c.d.id}/anexos`, f1);
  assert.equal(ok.s, 201, JSON.stringify(ok.d));
  const f2 = new FormData(); f2.append('arquivo', new Blob([new TextEncoder().encode('MZ executável')]), 'proposta.pdf');
  assert.equal((await cliB.post(`/api/cliente/briefings/${c.d.id}/anexos`, f2)).s, 400);
  assert.equal((await cliA.get(`/api/arquivos/${ok.d.id}`)).s, 404);
  assert.equal((await adm.get(`/api/arquivos/${ok.d.id}`)).s, 200);
});

test('administração: briefing com complexidade interna e consolidado', async () => {
  const r = await adm.get(`/api/admin/briefings/${briefingA}`);
  assert.equal(r.s, 200);
  assert.ok(['baixa', 'media', 'alta'].includes(r.d.briefing.complexidade));
  assert.ok(r.d.estimativa.horas > 0);
  const m = await adm.get(`/api/admin/briefings/${briefingA}/consolidado`);
  assert.match(m.d.markdown, /Vender peças/);
});

test('calculadora no servidor e validação', async () => {
  const r = await adm.post('/api/admin/calcular', { modo: 'avaliar', horas: 20, meta: 50, diretos: 100, rateio: 0, taxa: 6, imprev: 15, desc: 0, entrada: 50, parcelas: 1, proposto: 990, salvar: true, titulo: 'Exemplo PDF' });
  assert.equal(r.d.resultado.porHora, 41.53);
  assert.ok(r.d.id);
  const e = await adm.post('/api/admin/calcular', { modo: 'cobrar', horas: 0, meta: 50, diretos: 0, rateio: 0, taxa: 100, imprev: 0, desc: 0, entrada: 50, parcelas: 1 });
  assert.equal(e.s, 400);
  assert.ok(e.d.campos.horas && e.d.campos.taxa);
});

test('editor de perguntas: criação, validação, publicação de versão', async () => {
  const dup = await adm.post('/api/admin/perguntas', { chave: 'geral.nome', categorias: ['geral'], tipo: 'texto', rotulo: 'X' });
  assert.equal(dup.s, 400);
  const ruim = await adm.post('/api/admin/perguntas', { chave: `site.t${sufixo}`, categorias: ['sites'], tipo: 'escolha', rotulo: 'X', opcoes: ['só uma'] });
  assert.equal(ruim.s, 400);
  const n = await adm.post('/api/admin/perguntas', { chave: `site.t${sufixo}`, categorias: ['sites'], tipo: 'sim_nao', rotulo: 'Pergunta nova?', condicao: { chave: 'site.edicao', op: 'igual', valor: 'sim' }, impacto_complexidade: 2 });
  assert.equal(n.s, 201, JSON.stringify(n.d));
  assert.equal((await adm.get('/api/admin/perguntas')).d.pendente, true);
  const v = await adm.post('/api/admin/questionario/publicar', { nota: 'teste' });
  assert.equal(v.s, 201);
  const b = await cliA.post('/api/cliente/briefings', { categorias: ['sites'] });
  const g = await cliA.get(`/api/cliente/briefings/${b.d.id}`);
  assert.ok(g.d.perguntas.some(p => p.chave === `site.t${sufixo}`));
});

test('catálogo, configurações, lixeira, auditoria e backup', async () => {
  const cat = await adm.get('/api/admin/catalogo');
  const item = cat.d.itens[0];
  assert.equal((await adm.put(`/api/admin/itens/${item.id}`, { ...item, preco_lancamento: 650 })).s, 200);
  assert.equal((await adm.put('/api/admin/configuracoes', { taxa_tributaria: 100 })).s, 400);
  assert.equal((await adm.put('/api/admin/configuracoes', { meta_hora: 55 })).s, 200);
  await adm.put('/api/admin/configuracoes', { meta_hora: 50 });
  const novo = await adm.post('/api/admin/clientes', { nome: `Cliente manual ${sufixo}`, email: `m-${sufixo}@teste.com` });
  assert.equal(novo.s, 201);
  assert.equal((await adm.del(`/api/admin/clientes/${novo.d.id}`)).s, 200);
  assert.ok((await adm.get('/api/admin/lixeira')).d.some(i => i.id === novo.d.id));
  assert.equal((await adm.post(`/api/admin/lixeira/clientes/${novo.d.id}/restaurar`, {})).s, 200);
  assert.ok((await adm.get('/api/admin/auditoria')).d.length > 5);
  const bk = await adm.get('/api/admin/backup');
  assert.equal(bk.d.formato, 'jl-backup-1');
  assert.ok(!('sessoes' in bk.d.tabelas));
  assert.equal((await adm.post('/api/admin/backup', {})).s, 201);
  assert.ok((await adm.get('/api/admin/backups')).d.length >= 1);
});

test('limite de pedidos de código por e-mail', async () => {
  const s = sessao(), email = `lim-${sufixo}@teste.com`;
  let ultimo;
  for (let i = 0; i < 6; i++) ultimo = await s.post('/api/auth/codigo', { email });
  assert.equal(ultimo.s, 429);
});

test('texto de ajuda da pergunta persiste (V01.1: geral.identidade_existente)', async () => {
  const lista = (await adm.get('/api/admin/perguntas')).d.perguntas;
  const p = lista.find(x => x.chave === 'geral.identidade_existente');
  const ajuda = `Caso tenha apenas uma logomarca, selecione a segunda opção. (${sufixo})`;
  const corpo = { ...p, ajuda, opcoes: p.opcoes, obrigatoria: !!p.obrigatoria, visivel_cliente: !!p.visivel_cliente, ativa: !!p.ativa };
  const r = await adm.put(`/api/admin/perguntas/${p.id}`, corpo);
  assert.equal(r.s, 200, JSON.stringify(r.d));
  assert.equal(r.d.pergunta.ajuda, ajuda);                       // resposta relida do banco
  assert.equal((await adm.get('/api/admin/perguntas')).d.perguntas.find(x => x.id === p.id).ajuda, ajuda);  // reabrir
  const nova = sessao(); await nova.entrar(ADMIN);                // nova sessão
  assert.equal((await nova.get('/api/admin/perguntas')).d.perguntas.find(x => x.id === p.id).ajuda, ajuda);
  const bk = await nova.get('/api/admin/backup');                 // backup
  assert.equal(bk.d.tabelas.perguntas.find(x => x.id === p.id).ajuda, ajuda);
  const inexistente = await adm.put('/api/admin/perguntas/perg_nao_existe', corpo);
  assert.equal(inexistente.s, 404);
});
