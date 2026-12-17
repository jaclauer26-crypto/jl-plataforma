// Testes da V01.1 (servidor local, banco isolado do ambiente de testes).
// Rodar:  BASE=http://localhost:8788 ADMIN=... CHAVE=... node --test tests/v011.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:8788';
const ADMIN = process.env.ADMIN || 'admin@exemplo.com.br';
const sufixo = Date.now().toString(36);

function sessao() {
  let cookie = '';
  const req = async (metodo, caminho, corpo) => {
    const h = { 'x-jl': '1', ...(cookie ? { cookie } : {}) };
    let body; if (corpo !== undefined) { body = JSON.stringify(corpo); h['content-type'] = 'application/json'; }
    const r = await fetch(BASE + caminho, { method: metodo, headers: h, body, redirect: 'manual' });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
    return { s: r.status, d };
  };
  return {
    get: c => req('GET', c), post: (c, b = {}) => req('POST', c, b), put: (c, b) => req('PUT', c, b), del: c => req('DELETE', c),
    async pedir(email) { return req('POST', '/api/auth/codigo', { email }); },
    async entrar(email, extra = {}) {
      const a = await req('POST', '/api/auth/codigo', { email });
      assert.equal(a.s, 200, JSON.stringify(a.d));
      const codigo = a.d.chaveAdmin ? (process.env.CHAVE || 'chave-local-de-teste-123') : a.d.codigoTeste;
      return { pedido: a.d, ...(await req('POST', '/api/auth/verificar', { email, codigo, ...extra })) };
    }
  };
}
const adm = sessao();
const token = caminho => caminho.split('/acesso/')[1];

test('login da administração', async () => { assert.equal((await adm.entrar(ADMIN)).d.papel, 'admin'); });

test('cliente cadastrado pelo painel: consentimento pendente até o próprio cliente aceitar', async () => {
  const email = `cad-${sufixo}@teste.com`;
  const c = await adm.post('/api/admin/clientes', { nome: `Cliente Cadastrado ${sufixo}`, email });
  assert.equal(c.s, 201);
  assert.equal((await adm.get(`/api/admin/clientes/${c.d.id}`)).d.cliente.consentimento_em, null);
  assert.ok((await adm.get('/api/admin/clientes?situacao=consentimento')).d.some(x => x.id === c.d.id));
  const s = sessao();
  const semAceite = await s.entrar(email);
  assert.equal(semAceite.pedido.novo, false);
  assert.equal(semAceite.pedido.consentimento, true);
  assert.equal(semAceite.s, 400);
  assert.ok(semAceite.d.campos.consentimento);
  const ok = await s.entrar(email, { consentimento: true });
  assert.equal(ok.d.papel, 'cliente');
  assert.ok((await adm.get(`/api/admin/clientes/${c.d.id}`)).d.cliente.consentimento_em);
  // E-mail repetido em outro cliente é recusado.
  assert.equal((await adm.post('/api/admin/clientes', { nome: 'Outro', email })).s, 400);
});

let brf, cli;
test('novo briefing pela administração, para cliente novo, preenchido em nome dele', async () => {
  const r = await adm.post('/api/admin/briefings', { categorias: ['landing'], novo_cliente: { nome: 'Cliente pelo Painel', email: `pp-${sufixo}@teste.com`, empresa: 'Ateliê Teste' } });
  assert.equal(r.s, 201, JSON.stringify(r.d));
  brf = r.d.id; cli = r.d.cliente_id;
  assert.equal((await adm.post('/api/admin/briefings', { categorias: [] , cliente_id: cli })).s, 400);
  const f = await adm.get(`/api/admin/briefings/${brf}/formulario`);
  assert.equal(f.s, 200);
  assert.equal(f.d.respostas['geral.nome'], 'Cliente pelo Painel');
  const s = await adm.put(`/api/admin/briefings/${brf}/respostas`, { respostas: { 'geral.objetivo': 'Captar contatos', 'geral.publico': 'Adultos', 'geral.investimento': 'Prefiro conversar', 'geral.prazo': 'Até 1 mês', 'landing.acao': 'Deixar contato', 'geral.segmento': 'Cerâmica', 'site.dominio': 'Preciso contratar', 'landing.acao_x': 'ignorada' } });
  assert.equal(s.s, 200);
  const d = await adm.get(`/api/admin/briefings/${brf}`);
  assert.equal(d.d.briefing.origem, 'admin');
  assert.ok(d.d.briefing.versao >= 1);
});

test('link individual para o cliente preencher: uso único', async () => {
  const l = await adm.post(`/api/admin/briefings/${brf}/link`);
  assert.equal(l.s, 201);
  const t = token(l.d.caminho);
  const s = sessao();
  const info = await s.post('/api/auth/link/info', { token: t });
  assert.equal(info.d.consentimento, true);
  assert.equal((await s.post('/api/auth/link', { token: t })).s, 400);          // sem aceitar a política
  const ok = await s.post('/api/auth/link', { token: t, consentimento: true });
  assert.equal(ok.s, 200, JSON.stringify(ok.d));
  assert.equal(ok.d.briefing_id, brf);
  assert.equal((await s.get(`/api/cliente/briefings/${brf}`)).s, 200);
  assert.equal((await sessao().post('/api/auth/link', { token: t, consentimento: true })).s, 410);  // já usado
  assert.equal((await sessao().post('/api/auth/link', { token: 'x'.repeat(32), consentimento: true })).s, 410);
});

test('concluir, duplicar e arquivar briefing', async () => {
  const c = await adm.post(`/api/admin/briefings/${brf}/concluir`);
  assert.equal(c.s, 200, JSON.stringify(c.d));
  assert.equal((await adm.get(`/api/admin/briefings/${brf}`)).d.briefing.status, 'enviado');
  assert.equal((await adm.put(`/api/admin/briefings/${brf}/respostas`, { respostas: {} })).s, 409);
  const dup = await adm.post(`/api/admin/briefings/${brf}/duplicar`);
  assert.equal(dup.s, 201);
  assert.ok(dup.d.copiadas >= 5);
  assert.equal((await adm.get(`/api/admin/briefings/${dup.d.id}`)).d.briefing.status, 'rascunho');
  assert.equal((await adm.put(`/api/admin/briefings/${brf}/status`, { status: 'arquivado' })).s, 200);
  const lista = await adm.get('/api/admin/briefings?status=arquivado&busca=Painel');
  assert.ok(lista.d.itens.some(b => b.id === brf));
});

test('lixeira: briefing de cliente na lixeira só volta depois do cliente', async () => {
  assert.equal((await adm.del(`/api/admin/briefings/${brf}`)).s, 200);
  assert.equal((await adm.del(`/api/admin/clientes/${cli}`)).s, 200);
  assert.equal((await adm.post(`/api/admin/lixeira/briefings/${brf}/restaurar`)).s, 409);
  assert.equal((await adm.post(`/api/admin/lixeira/clientes/${cli}/restaurar`)).s, 200);
  assert.equal((await adm.post(`/api/admin/lixeira/briefings/${brf}/restaurar`)).s, 200);
});

test('acesso de teste: só cliente fictício, 30 minutos, uso único', async () => {
  const real = await adm.post('/api/admin/clientes', { nome: `Real ${sufixo}`, email: `real-${sufixo}@teste.com` });
  assert.equal((await adm.post(`/api/admin/clientes/${real.d.id}/acesso-teste`)).s, 400);
  const fic = await adm.post('/api/admin/clientes', { nome: `Fictício ${sufixo}`, email: `fic-${sufixo}@exemplo.com`, ficticio: true });
  const l = await adm.post(`/api/admin/clientes/${fic.d.id}/acesso-teste`);
  assert.equal(l.s, 201);
  assert.equal(l.d.minutos, 30);
  const s = sessao();
  assert.equal((await s.post('/api/auth/link', { token: token(l.d.caminho), consentimento: true })).s, 200);
  assert.equal((await s.get('/api/cliente/briefings')).s, 200);
  assert.equal((await s.get('/api/admin/resumo')).s, 403);
});

test('perguntas: identificador automático, duplicar, ativar e diferenças', async () => {
  const n = await adm.post('/api/admin/perguntas', { categorias: ['landing'], tipo: 'texto', rotulo: `Qual é a cor preferida ${sufixo}?` });
  assert.equal(n.s, 201, JSON.stringify(n.d));
  assert.match(n.d.pergunta.chave, /^landing\.qual_e_a_cor_preferida/);
  const d = await adm.post(`/api/admin/perguntas/${n.d.id}/duplicar`);
  assert.equal(d.s, 201);
  const lista = (await adm.get('/api/admin/perguntas')).d.perguntas;
  const copia = lista.find(p => p.id === d.d.id);
  assert.equal(copia.ativa, 0);
  assert.notEqual(copia.chave, n.d.pergunta.chave);
  assert.equal((await adm.put(`/api/admin/perguntas/${d.d.id}/ativa`, { ativa: true })).s, 200);
  const dif = await adm.get('/api/admin/questionario/diferencas');
  assert.ok(dif.d.novas.some(p => p.chave === n.d.pergunta.chave));
  assert.ok(dif.d.novas.some(p => p.chave === copia.chave));
  await adm.put(`/api/admin/perguntas/${d.d.id}/ativa`, { ativa: false });
});

test('notificações: novo briefing do cliente e pedido de exclusão', async () => {
  const s = sessao();
  await s.entrar(`not-${sufixo}@teste.com`, { nome: 'Cliente Notifica', consentimento: true });
  const b = await s.post('/api/cliente/briefings', { categorias: ['landing'] });
  await s.put(`/api/cliente/briefings/${b.d.id}/respostas`, { respostas: { 'geral.objetivo': 'X', 'geral.publico': 'Y', 'geral.investimento': 'Prefiro conversar', 'geral.prazo': 'Até 1 mês', 'landing.acao': 'Deixar contato', 'geral.segmento': 'Cerâmica', 'site.dominio': 'Preciso contratar' } });
  assert.equal((await s.post(`/api/cliente/briefings/${b.d.id}/enviar`)).s, 200);
  await s.post('/api/cliente/solicitar-exclusao');
  const n = await adm.get('/api/admin/notificacoes');
  assert.ok(n.d.itens.some(i => i.tipo === 'novo_briefing' && i.link === `#/briefing/${b.d.id}`));
  assert.ok(n.d.itens.some(i => i.tipo === 'exclusao'));
  assert.ok(n.d.nao_lidas >= 2);
  await adm.post('/api/admin/notificacoes/lidas');
  assert.equal((await adm.get('/api/admin/notificacoes')).d.nao_lidas, 0);
});

test('painel com dados reais: séries de 7 dias e lista de atenção', async () => {
  const r = await adm.get('/api/admin/resumo');
  assert.equal(r.s, 200);
  for (const k of ['novos', 'preench', 'analise', 'clientes']) assert.equal(r.d.series[k].length, 7);
  assert.ok(r.d.series.novos[6] >= 1, 'o briefing enviado hoje aparece no gráfico');
  assert.ok(r.d.atencao.some(a => /exclusão/.test(a.titulo)));
  assert.ok(Array.isArray(r.d.recentes));
});

test('conta e segurança: sessões ativas', async () => {
  const outra = sessao(); await outra.entrar(ADMIN);
  const l = await adm.get('/api/admin/sessoes');
  assert.ok(l.d.length >= 2 && l.d.some(x => x.atual));
  const e = await adm.post('/api/admin/sessoes/encerrar-outras');
  assert.ok(e.d.encerradas >= 1);
  assert.equal((await outra.get('/api/admin/resumo')).s, 401);
  assert.equal((await adm.get('/api/admin/resumo')).s, 200);
});

test('configurações: notificações validadas', async () => {
  assert.equal((await adm.put('/api/admin/configuracoes', { notificacoes: { inventado: true } })).s, 400);
  assert.equal((await adm.put('/api/admin/configuracoes', { notificacoes: { novo_briefing: true, exclusao: true, backup: true, seguranca: true } })).s, 200);
});

test('backup: validação recusa arquivo inválido ou com vínculos quebrados', async () => {
  assert.equal((await adm.post('/api/admin/backup/validar', { formato: 'outro' })).d.valido, false);
  const b = (await adm.get('/api/admin/backup')).d;
  const quebrado = structuredClone(b);
  quebrado.tabelas.briefings.push({ ...quebrado.tabelas.briefings[0], id: 'brf_orfao', cliente_id: 'cli_inexistente' });
  const v = await adm.post('/api/admin/backup/validar', quebrado);
  assert.equal(v.d.valido, false);
  assert.ok(v.d.erros.some(e => /briefings/.test(e)));
  const r = await adm.post('/api/admin/backup/restaurar', { backup: quebrado, confirmacao: 'RESTAURAR' });
  assert.equal(r.s, 400);
  assert.equal((await adm.post('/api/admin/backup/restaurar', { backup: b, confirmacao: 'sim' })).s, 400);
});

test('restauração em banco isolado: volta ao estado do backup, com cópia preventiva', async () => {
  const b = (await adm.get('/api/admin/backup')).d;
  const antesN = Object.fromEntries(Object.entries(b.tabelas).map(([k, v]) => [k, v.length]));
  const extra = await adm.post('/api/admin/clientes', { nome: `Depois do backup ${sufixo}` });
  const v = await adm.post('/api/admin/backup/validar', b);
  assert.equal(v.d.valido, true, JSON.stringify(v.d.erros));
  const r = await adm.post('/api/admin/backup/restaurar', { backup: b, confirmacao: 'RESTAURAR' });
  assert.equal(r.s, 200, JSON.stringify(r.d));
  assert.equal(r.d.confere, true);
  for (const t of ['clientes', 'briefings', 'respostas', 'perguntas', 'questionario_versoes', 'itens_catalogo', 'configuracoes']) assert.equal(r.d.depois[t], antesN[t], t);
  assert.equal((await adm.get(`/api/admin/clientes/${extra.d.id}`)).s, 404);
  const depois = (await adm.get('/api/admin/backup')).d;
  for (const t of ['clientes', 'briefings', 'respostas', 'perguntas']) assert.deepEqual(depois.tabelas[t], b.tabelas[t], `conteúdo de ${t}`);
  const prev = await adm.get(`/api/admin/backup/preventivo/${r.d.preventivo}`);
  assert.ok(prev.d.tabelas.clientes.some(c => c.id === extra.d.id), 'a cópia preventiva guarda o estado anterior');
  const est = await adm.get('/api/admin/backup/estado');
  assert.ok(est.d.registros.some(x => x.tipo === 'restauracao' && x.status === 'ok'));
  assert.ok(est.d.ultimo_ok);
});

test('criação sem duplicar: mesma chave nunca gera dois briefings nem dois clientes', async () => {
  const c = await adm.post('/api/admin/clientes', { nome: `Cliente Idem ${sufixo}`, email: `idem-${sufixo}@teste.com` });
  assert.equal(c.s, 201);
  const contar = async () => (await adm.get(`/api/admin/clientes/${c.d.id}`)).d.briefings.length;
  // 1) 8 pedidos simultâneos com a mesma chave (clique duplo, cliques rápidos): 1 registro só.
  const k1 = `t${sufixo}aaaaaaaaaaaaaaaa`;
  const rs = await Promise.all(Array.from({ length: 8 }, () => adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites'], chave_criacao: k1 })));
  assert.ok(rs.every(r => r.s === 201 || r.s === 200), JSON.stringify(rs.map(r => r.s)));
  assert.equal(new Set(rs.map(r => r.d.id)).size, 1);
  assert.equal(await contar(), 1);
  // 2) Reenvio da mesma requisição depois (conexão lenta / página recarregada): devolve o mesmo briefing.
  const de_novo = await adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites'], chave_criacao: k1 });
  assert.equal(de_novo.s, 200); assert.equal(de_novo.d.id, rs[0].d.id); assert.equal(de_novo.d.repetido, true);
  assert.equal(await contar(), 1);
  // 3) Briefing distinto para o mesmo cliente (chave nova): permitido.
  const outro = await adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites'], chave_criacao: `t${sufixo}bbbbbbbbbbbbbbbb`, criar_outro: true });
  assert.equal(outro.s, 201); assert.notEqual(outro.d.id, rs[0].d.id);
  assert.equal(await contar(), 2);
  // 4) Cliente novo + briefing, 6 pedidos simultâneos com a mesma chave: 1 cliente e 1 briefing.
  const email = `idem-novo-${sufixo}@teste.com`, k2 = `t${sufixo}cccccccccccccccc`;
  const rn = await Promise.all(Array.from({ length: 6 }, () => adm.post('/api/admin/briefings', { novo_cliente: { nome: 'Novo Idem', email }, categorias: ['sites'], chave_criacao: k2 })));
  assert.ok(rn.every(r => r.s === 201 || r.s === 200), JSON.stringify(rn.map(r => [r.s, r.d])));
  assert.equal(new Set(rn.map(r => r.d.id)).size, 1);
  const busca = (await adm.get(`/api/admin/clientes?busca=${encodeURIComponent(email)}`)).d;
  assert.equal((busca.itens || busca).filter(x => x.email === email).length, 1);
  // 5) Área do cliente: pedidos simultâneos com a mesma chave criam 1 briefing.
  const cli = sessao(); await cli.entrar(`idem-cli-${sufixo}@teste.com`, { nome: 'Cli Idem', consentimento: true });
  const k3 = `t${sufixo}dddddddddddddddd`;
  const rc = await Promise.all(Array.from({ length: 5 }, () => cli.post('/api/cliente/briefings', { categorias: ['sites'], chave_criacao: k3 })));
  assert.equal(new Set(rc.map(r => r.d.id)).size, 1, JSON.stringify(rc.map(r => [r.s, r.d])));
  assert.equal((await cli.get('/api/cliente/briefings')).d.length, 1);
  // 6) A chave de um cliente não serve para outro.
  const cli2 = sessao(); await cli2.entrar(`idem-cli2-${sufixo}@teste.com`, { nome: 'Cli Idem 2', consentimento: true });
  assert.equal((await cli2.post('/api/cliente/briefings', { categorias: ['sites'], chave_criacao: k3 })).s, 409);
});

test('cadastro de cliente sem duplicar: mesma chave e nome repetido', async () => {
  const nome = `Teste ${sufixo} 2`, k = `t${sufixo}eeeeeeeeeeeeeeee`;
  const busca = async () => [].concat((await adm.get(`/api/admin/clientes?busca=${encodeURIComponent(sufixo)}`)).d).filter(x => x.nome.replace(/\s/g, '').toLowerCase() === nome.replace(/\s/g, '').toLowerCase()).length;
  // 6 pedidos simultâneos com a mesma chave (clique duplo, cliques rápidos, conexão lenta): 1 cliente.
  const rs = await Promise.all(Array.from({ length: 6 }, () => adm.post('/api/admin/clientes', { nome, chave_criacao: k })));
  assert.equal(new Set(rs.filter(r => r.d.id).map(r => r.d.id)).size, 1, JSON.stringify(rs.map(r => [r.s, r.d])));
  // Reenvio da mesma requisição (página recarregada): mesmo cliente.
  const de_novo = await adm.post('/api/admin/clientes', { nome, chave_criacao: k });
  assert.equal(de_novo.s, 200); assert.equal(de_novo.d.id, rs.find(r => r.d.id).d.id);
  assert.equal(await busca(), 1);
  // Digitado de novo com outro espaçamento/maiúsculas: avisa e não cria.
  const parecido = await adm.post('/api/admin/clientes', { nome: nome.replace(/ /g, '').toUpperCase(), chave_criacao: `t${sufixo}ffffffffffffffff` });
  assert.equal(parecido.s, 409); assert.equal(parecido.d.parecido[0].id, de_novo.d.id);
  assert.equal(await busca(), 1);
  // Confirmado pela administração: cria (homônimo legítimo).
  const conf = await adm.post('/api/admin/clientes', { nome: nome.replace(/ /g, ''), chave_criacao: `t${sufixo}ffffffffffffffff`, confirmar_parecido: true });
  assert.equal(conf.s, 201);
  assert.equal(await busca(), 2);
});

test('rascunho equivalente: avisa e não cria outro briefing do mesmo serviço em preenchimento', async () => {
  const c = await adm.post('/api/admin/clientes', { nome: `Cliente Equivalente ${sufixo}`, email: `eq-${sufixo}@teste.com` });
  assert.equal(c.s, 201);
  const contar = async () => (await adm.get(`/api/admin/clientes/${c.d.id}`)).d.briefings.length;
  const primeiro = await adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites'], chave_criacao: `t${sufixo}g1gggggggggggggg` });
  assert.equal(primeiro.s, 201);
  // "Criar e gerar link" de novo para Sites (outra chave = outro pedido): aviso com o existente, nada criado.
  const seg = await adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites'], chave_criacao: `t${sufixo}g2gggggggggggggg` });
  assert.equal(seg.s, 409); assert.equal(seg.d.equivalente.id, primeiro.d.id); assert.match(seg.d.erro, /Sites/);
  // Serviços parcialmente iguais (Sites + Aplicativos) também avisam.
  assert.equal((await adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites', 'apps'], chave_criacao: `t${sufixo}g3gggggggggggggg` })).s, 409);
  assert.equal(await contar(), 1);
  // Clique duplo / cliques rápidos com chaves diferentes (pedidos distintos ao mesmo tempo, mesmo serviço): nenhum novo.
  const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites'], chave_criacao: `t${sufixo}h${i}hhhhhhhhhhhhhh` })));
  assert.ok(rs.every(r => r.s === 409), JSON.stringify(rs.map(r => r.s)));
  assert.equal(await contar(), 1);
  // Cliente sem rascunho: 6 pedidos simultâneos com chaves diferentes criam só 1 (verificação e gravação atômicas).
  const c2 = await adm.post('/api/admin/clientes', { nome: `Cliente Simultaneo ${sufixo}`, email: `sim-${sufixo}@teste.com` });
  const rs2 = await Promise.all(Array.from({ length: 6 }, (_, i) => adm.post('/api/admin/briefings', { cliente_id: c2.d.id, categorias: ['landing'], chave_criacao: `t${sufixo}i${i}iiiiiiiiiiiiii` })));
  assert.equal(rs2.filter(r => r.s === 201).length, 1, JSON.stringify(rs2.map(r => r.s)));
  assert.equal((await adm.get(`/api/admin/clientes/${c2.d.id}`)).d.briefings.length, 1);
  // Serviço diferente: permitido. Mesmo serviço confirmado ("Criar outro mesmo assim"): permitido.
  assert.equal((await adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['identidade'], chave_criacao: `t${sufixo}j1jjjjjjjjjjjjjj` })).s, 201);
  assert.equal((await adm.post('/api/admin/briefings', { cliente_id: c.d.id, categorias: ['sites'], chave_criacao: `t${sufixo}j2jjjjjjjjjjjjjj`, criar_outro: true })).s, 201);
  assert.equal(await contar(), 3);
  // Arquivado deixa de ser rascunho: um novo de Sites é criado sem aviso.
  const c3 = await adm.post('/api/admin/clientes', { nome: `Cliente Enviado ${sufixo}` });
  const b3 = await adm.post('/api/admin/briefings', { cliente_id: c3.d.id, categorias: ['sites'] });
  await adm.put(`/api/admin/briefings/${b3.d.id}/status`, { status: 'arquivado' });
  assert.equal((await adm.post('/api/admin/briefings', { cliente_id: c3.d.id, categorias: ['sites'] })).s, 201);
  // Área do cliente: mesmo aviso, com opção de continuar o existente.
  const cli = sessao(); await cli.entrar(`eq-cli-${sufixo}@teste.com`, { nome: 'Cli Eq', consentimento: true });
  const p1 = await cli.post('/api/cliente/briefings', { categorias: ['sites'], chave_criacao: `t${sufixo}k1kkkkkkkkkkkkkk` });
  assert.equal(p1.s, 201);
  const p2 = await cli.post('/api/cliente/briefings', { categorias: ['sites'], chave_criacao: `t${sufixo}k2kkkkkkkkkkkkkk` });
  assert.equal(p2.s, 409); assert.equal(p2.d.equivalente.id, p1.d.id); assert.match(p2.d.erro, /Você já tem/);
});
