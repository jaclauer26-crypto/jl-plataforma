// Área do cliente: entrada, acesso por link, projetos, escolha de serviços, briefing em etapas e meus dados.
import { $, $$, esc, api, chavePedido, fimPedido, aviso, mostrarErros, confirmar, dialogo, data, dataHora, roteador, telaEntrar, baixarJson, marcarAmbiente, desenharMarca, acompanharLargura, btn, I, iniciais, reduzMovimento } from './ui.js';
import { montarEtapas, avaliarCondicao, validarResposta } from './nucleo.js';
import { campo, lerCampo, formatar } from './formulario.js';

const app = $('#app');
let eu = null, primeira = true;
const NAV = [['inicio', 'Meus projetos', I.briefings], ['novo', 'Novo briefing', I.novo], ['perfil', 'Meus dados', I.clientes]];

/* ---------- Moldura persistente ---------- */
function casca(rota) {
  if (!$('.cli-app', app)) {
    app.innerHTML = `<div class="cli-app">
      <header class="adm-topo" id="topo">
        <div class="topo-dir"><nav class="cli-nav" aria-label="Principal">${NAV.map(([r, n]) => `<a href="#/${r}" data-rota="${r}">${n}</a>`).join('')}
          <button type="button" data-sair>Sair</button></nav>
          <span class="avatar" title="${esc(eu.email)}">${esc(iniciais(eu.nome || eu.email))}</span></div>
      </header>
      <main class="cli-corpo" id="principal"></main>
      <nav class="barra-abas cli-abas" aria-label="Principal">${NAV.map(([r, n, ic]) => `<a href="#/${r}" data-rota="${r}">${ic}<span>${n.replace('Novo briefing', 'Novo').replace('Meus projetos', 'Projetos')}</span></a>`).join('')}
        <button type="button" data-sair>${I.sair}<span>Sair</span></button></nav>
    </div>`;
    desenharMarca($('#topo', app), 'adm', { revelar: primeira, href: '#/inicio' }); primeira = false;
    app.addEventListener('click', e => { if (e.target.closest('[data-sair]')) sair(); });
  }
  $$('[data-rota]', app).forEach(a => (a.dataset.rota === rota ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const p = $('#principal');
  p.style.animation = 'none'; p.offsetHeight; p.style.animation = '';
  return p;
}
acompanharLargura(() => { const t = $('.cli-app #topo'); if (t) desenharMarca(t, 'adm', { href: '#/inicio', ja: true }); });
const cab = (etiqueta, titulo, lead = '', acoes = '') => `<header class="cab-tela entra"><span class="etiqueta">${etiqueta}</span><h1 class="titulo">${titulo}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${acoes ? `<div class="acoes">${acoes}</div>` : ''}</header>`;

async function sair() {
  try { await api('POST', '/auth/sair', {}); } catch {}
  eu = null; location.hash = '#/entrar';
}

/* ---------- Entrar ---------- */
function entrar() {
  telaEntrar(app, {
    aoEntrar: async r => {
      if (r.papel === 'admin') { location.href = '/admin/'; return; }
      eu = await api('GET', '/eu'); location.hash = '#/inicio';
    }
  });
}

/* ---------- Acesso por link enviado pelo estúdio ---------- */
async function acesso(token) {
  // Tira o token da barra de endereço (não fica no histórico nem em capturas de tela).
  history.replaceState(null, '', location.pathname + '#/acesso');
  const moldura = corpo => {
    app.innerHTML = `<div class="cli"><div class="cli-topo" id="cli-topo"></div>
      <section class="cli-arte"><div class="entra entra-2"><h1>Seu briefing, <em>no seu ritmo.</em></h1>
        <p>O estúdio preparou o seu acesso. Responda quando puder; tudo fica guardado automaticamente.</p></div></section>
      <section class="cli-form" aria-labelledby="t-ac">${corpo}</section>
      <div class="cli-pe"><span>jacque lauer · Estúdio Criativo</span><a href="/privacidade.html">Privacidade</a></div></div>`;
    desenharMarca($('#cli-topo'), 'cli', { revelar: true });
  };
  const falhou = msg => moldura(`<div class="entra"><span class="etiqueta">Acesso</span><h2 id="t-ac">Link indisponível</h2></div>
    <p class="lead">${esc(msg)}</p><div class="acoes">${btn('pri', 'Entrar com meu e-mail', { href: '#/entrar' })}</div>`);
  if (!token) return falhou('Abra o link completo que o estúdio enviou para você.');
  let info;
  try { info = await api('POST', '/auth/link/info', { token }); } catch (er) { return falhou(er.message); }
  moldura(`<div class="entra"><span class="etiqueta">${info.tipo === 'teste' ? 'Acesso de teste' : 'Acesso enviado pelo estúdio'}</span><h2 id="t-ac">Olá${info.nome ? ', ' + esc(info.nome) : ''}.</h2></div>
    <p class="lead entra entra-2">Este link vale uma única vez. Depois, para voltar, entre com o seu e-mail.</p>
    <form class="cartao entra entra-3" id="f-ac" novalidate>
      ${info.consentimento ? `<div data-campo="consentimento"><label class="check"><input type="checkbox" id="ac-lgpd"><span>Concordo que o estúdio use meus dados para responder ao meu pedido, conforme a <a href="/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>. Posso pedir a exclusão quando quiser.</span></label></div>` : ''}
      ${btn('pri', 'Abrir meu briefing', { submit: true, cls: 'btn-largo' })}
    </form>`);
  $('#f-ac').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, b = e.submitter; if (b) b.disabled = true;
    try {
      const r = await api('POST', '/auth/link', { token, consentimento: !!$('#ac-lgpd')?.checked });
      eu = await api('GET', '/eu');
      location.hash = r.briefing_id ? `#/briefing/${r.briefing_id}` : '#/inicio';
    } catch (er) {
      if (er.status === 410 || er.status === 403) return falhou(er.message);
      mostrarErros(f, er.campos); aviso(er.message, 'erro');
    } finally { if (b) b.disabled = false; }
  });
}

/* ---------- Início: meus projetos ---------- */
const ROT_STATUS = { rascunho: 'at', enviado: 'ok', em_analise: 'info', proposta: 'ok', arquivado: 'neutro' };
async function inicio() {
  const [lista, cats] = await Promise.all([api('GET', '/cliente/briefings'), api('GET', '/cliente/catalogo')]);
  const p = casca('inicio');
  const nomeCat = s => cats.find(c => c.slug === s)?.nome || s;
  const primeiroNome = esc(String(eu.nome || '').trim().split(/\s+/)[0]);
  p.innerHTML = `${cab('Área do cliente', primeiroNome ? `Olá, <em>${primeiroNome}</em>.` : 'Olá!',
    lista.length ? 'Acompanhe seus briefings ou comece um novo.' : 'Vamos começar? Escolha os serviços e responda só o que importa para o seu projeto.',
    btn('pri', 'Novo briefing', { href: '#/novo', icone: I.novo }))}
    ${lista.length ? `<ul class="lista-proj entra entra-2">${lista.map(b => `
      <li><a href="#/briefing/${esc(b.id)}">
        <span class="proj-nome">${esc(b.categorias.map(nomeCat).join(' + ') || 'Briefing')}</span>
        <span class="proj-meta">${b.enviado_em ? 'Enviado em ' + data(b.enviado_em) : 'Atualizado em ' + dataHora(b.atualizado_em)}</span>
        <span class="pill pill-${ROT_STATUS[b.status] || 'neutro'}">${esc(b.status_texto)}</span>
        <span class="proj-acao">${b.status === 'rascunho' ? 'Continuar' : 'Ver'}</span>
      </a></li>`).join('')}</ul>` : `
      <div class="passos entra entra-2"><span><b>01</b>Escolha os serviços. Perguntas em comum aparecem uma vez só.</span>
        <span><b>02</b>Responda ao briefing. Tudo é salvo automaticamente.</span>
        <span><b>03</b>Receba a proposta, preparada pessoalmente pelo estúdio.</span></div>`}`;
}

/* ---------- Novo briefing: serviços ---------- */
async function novo() {
  const cats = await api('GET', '/cliente/catalogo');
  const p = casca('novo');
  p.innerHTML = `${cab('Novo briefing', 'O que vamos <em>criar?</em>', 'Selecione quantos serviços quiser. O briefing se adapta à combinação escolhida.')}
    <form id="f-serv" class="entra entra-2">
      <fieldset class="servicos"><legend class="sr">Serviços</legend>
        ${cats.map((s, i) => `<label class="serv"><input type="checkbox" value="${esc(s.slug)}" aria-describedby="sd-${i}">
          <span class="serv-n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
          <span><span class="serv-nome">${esc(s.nome)}</span><span class="serv-desc" id="sd-${i}">${esc(s.descricao || '')}</span></span>
          <span class="serv-check" aria-hidden="true"></span></label>`).join('')}
      </fieldset>
      <div class="rodape-acao"><span id="cont" aria-live="polite">Selecione pelo menos um serviço</span>${btn('pri', 'Começar briefing', { submit: true })}</div>
    </form>`;
  const f = $('#f-serv');
  f.addEventListener('change', () => { const n = $$('input:checked', f).length; $('#cont').textContent = n ? `${n} ${n > 1 ? 'serviços selecionados' : 'serviço selecionado'}` : 'Selecione pelo menos um serviço'; });
  let criando = false;
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (criando) return; // evita dois pedidos com clique duplo ou Enter repetido
    const categorias = $$('input:checked', f).map(i => i.value);
    if (!categorias.length) return aviso('Selecione pelo menos um serviço.', 'erro');
    criando = true;
    const b = e.submitter; if (b) b.disabled = true;
    try {
      const pedido = { categorias, chave_criacao: chavePedido('novo-briefing', { categorias }) };
      let r;
      try { r = await api('POST', '/cliente/briefings', pedido); }
      catch (er) {
        if (er.status !== 409 || !er.equivalente) throw er;
        const escolha = await dialogo(`<h2>Você já começou este briefing</h2><p>${esc(er.message)} Suas respostas estão guardadas.</p>
          <div class="dialogo-acoes"><button class="btn btn-ter" value="criar">Começar outro</button><button class="btn btn-pri" value="abrir" autofocus><span>Continuar o existente</span></button></div>`);
        if (escolha === 'abrir') { fimPedido('novo-briefing'); location.hash = `#/briefing/${er.equivalente.id}`; return; }
        if (escolha !== 'criar') { criando = false; if (b) b.disabled = false; return; }
        r = await api('POST', '/cliente/briefings', { ...pedido, criar_outro: true });
      }
      fimPedido('novo-briefing'); location.hash = `#/briefing/${r.id}`; } catch (er) { criando = false; aviso(er.message, 'erro'); if (b) b.disabled = false; }
  });
}

/* ---------- Briefing em etapas ---------- */
async function briefing(id) {
  const d = await api('GET', `/cliente/briefings/${id}`);
  const p = casca('inicio');
  const resp = d.respostas;
  const etapas = montarEtapas(d.perguntas, d.briefing.categorias, d.categorias);
  const total = etapas.length + 1; // + revisão
  const somenteLeitura = d.briefing.status !== 'rascunho';
  let atual = somenteLeitura ? total - 1 : Math.min(d.briefing.etapa_atual || 0, total - 1);
  let pendentes = {}, timer = null, salvando = Promise.resolve();
  const marcaSalvo = t => { const s = $('#salvo'); if (s) s.textContent = t; };

  const salvar = () => {
    clearTimeout(timer);
    const lote = pendentes; pendentes = {};
    if (!Object.keys(lote).length && atual === d.briefing.etapa_atual) return salvando;
    marcaSalvo('Salvando…');
    salvando = api('PUT', `/cliente/briefings/${id}/respostas`, { respostas: lote, etapa: atual })
      .then(r => {
        d.briefing.etapa_atual = atual;
        marcaSalvo(`Salvo às ${new Date(r.salvo_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`);
        if (Object.keys(r.erros || {}).length) mostrarErros(p, r.erros, false);
      })
      .catch(er => {
        pendentes = { ...lote, ...pendentes };
        marcaSalvo('Não foi possível salvar. Tentaremos de novo.');
        if (er.status === 401) return;
        aviso(er.message, 'erro'); timer = setTimeout(salvar, 5000);
      });
    return salvando;
  };
  // Ao sair da página com respostas pendentes, tenta salvar e pede confirmação.
  const antesDeSair = e => { if (Object.keys(pendentes).length) { salvar(); e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', antesDeSair);
  const aoTrocarRota = () => { if (Object.keys(pendentes).length) salvar(); removeEventListener('beforeunload', antesDeSair); removeEventListener('hashchange', aoTrocarRota); };
  addEventListener('hashchange', aoTrocarRota);

  const grupos = ps => {
    let secao = null, html = '';
    for (const q of ps) {
      if (q.secao && q.secao !== secao) { secao = q.secao; html += `<h2 class="secao">${esc(secao)}</h2>`; }
      html += `<div class="cond-wrap" data-chave="${esc(q.chave)}" ${avaliarCondicao(q.condicao, resp) ? '' : 'hidden'}>${campo(q, resp[q.chave], d.anexos)}</div>`;
    }
    return html;
  };
  const revisao = () => etapas.map((e, i) => `
    <section class="rev-bloco bloco"><div class="bloco-cab"><span>${esc(e.nome)}</span>${somenteLeitura ? '' : `<button type="button" class="lnk-btn" data-ir="${i}">${I.editar} Editar</button>`}</div>
    <div class="bloco-corpo"><dl class="rev-lista">${e.perguntas.filter(q => avaliarCondicao(q.condicao, resp)).map(q => `<div data-campo="${esc(q.chave)}"><dt>${esc(q.rotulo)}</dt><dd>${formatar(q, resp[q.chave], d.anexos)}</dd></div>`).join('')}</dl></div></section>`).join('');

  const render = () => {
    const ehRevisao = atual === total - 1, et = etapas[atual];
    p.innerHTML = `<header class="cab-tela entra">
        <nav class="migalhas" aria-label="Você está em"><a class="voltar" href="#/inicio">${I.voltar} Meus projetos</a></nav>
        <span class="etiqueta">${somenteLeitura ? esc(d.briefing.status_texto) : `Etapa ${atual + 1} de ${total}`}</span>
        <h1 class="titulo">${ehRevisao ? (somenteLeitura ? 'Seu briefing' : 'Revise e <em>envie</em>') : esc(et.nome)}</h1>
        <ol class="etapas" aria-label="Etapas do briefing">
          ${[...etapas.map(e => e.nome), 'Revisão'].map((n, i) => `<li class="${i < atual ? 'feita' : i === atual ? 'atual' : ''}" ${i === atual ? 'aria-current="step"' : ''}>${somenteLeitura || i > atual ? `<span>${esc(n)}</span>` : `<button type="button" data-ir="${i}">${esc(n)}</button>`}</li>`).join('')}
        </ol>
        ${somenteLeitura ? '' : '<p class="salvo" id="salvo" aria-live="polite">Salvamento automático ativo</p>'}
      </header>
      <form class="brief entra entra-2" id="f-brief" novalidate>
        ${ehRevisao ? revisao() : grupos(et.perguntas)}
        <div class="rodape-acao">
          ${atual > 0 && !somenteLeitura ? btn('ter', 'Voltar', { attrs: 'id="voltar"', icone: I.voltar }) : btn('ter', 'Meus projetos', { href: '#/inicio' })}
          ${somenteLeitura ? '' : btn('pri', ehRevisao ? 'Enviar briefing' : 'Próxima etapa', { submit: true, icone: ehRevisao ? I.enviar : undefined })}
        </div>
      </form>`;
    ligar();
  };

  const ir = async n => { await salvar(); atual = n; pendentes = {}; render(); scrollTo({ top: 0, behavior: reduzMovimento() ? 'auto' : 'smooth' }); salvar(); };

  const ligar = () => {
    const f = $('#f-brief');
    $$('[data-ir]', p).forEach(b => b.addEventListener('click', () => ir(Number(b.dataset.ir))));
    $('#voltar')?.addEventListener('click', () => ir(atual - 1));
    const et = etapas[atual];
    if (et && !somenteLeitura) {
      const atualizar = () => {
        for (const q of et.perguntas) {
          if (q.tipo === 'anexo') continue;
          const v = lerCampo(q, f);
          if (v !== undefined && JSON.stringify(v ?? null) !== JSON.stringify(resp[q.chave] ?? null)) { resp[q.chave] = v; pendentes[q.chave] = v; }
          if (q.tipo === 'escala') { const r = f.querySelector(`[data-campo="${CSS.escape(q.chave)}"] input`); r?.setAttribute('aria-valuetext', (q.opcoes || [])[r.value] ?? r.value); }
        }
        $$('.cond-wrap', f).forEach(w => { const q = et.perguntas.find(x => x.chave === w.dataset.chave); w.hidden = !avaliarCondicao(q.condicao, resp); });
        if (Object.keys(pendentes).length) { clearTimeout(timer); timer = setTimeout(salvar, 800); marcaSalvo('Alterações não salvas…'); }
      };
      f.addEventListener('input', atualizar);
      f.addEventListener('change', atualizar);
      $$('input[type=file]', f).forEach(inp => inp.addEventListener('change', async () => {
        const chave = inp.closest('[data-campo]').dataset.campo;
        for (const arq of inp.files) {
          const fd = new FormData(); fd.append('arquivo', arq); fd.append('pergunta', chave);
          try { const a = await api('POST', `/cliente/briefings/${id}/anexos`, fd); d.anexos.push({ ...a, chave_pergunta: chave }); aviso(`${a.nome} anexado.`); }
          catch (er) { aviso(`${arq.name}: ${er.message}`, 'erro'); }
        }
        await salvar(); render();
      }));
      $$('[data-remover]', f).forEach(b => b.addEventListener('click', async () => {
        try { await api('DELETE', `/cliente/briefings/${id}/anexos/${b.dataset.remover}`); d.anexos = d.anexos.filter(a => a.id !== b.dataset.remover); render(); } catch (er) { aviso(er.message, 'erro'); }
      }));
    }
    f.addEventListener('submit', async e => {
      e.preventDefault();
      if (somenteLeitura) return;
      if (atual < total - 1) {
        // Confere a etapa antes de avançar (o servidor confere tudo de novo no envio).
        const erros = {};
        for (const q of et.perguntas) if (q.tipo !== 'anexo' && avaliarCondicao(q.condicao, resp)) { const m = validarResposta(q, resp[q.chave], { exigir: true }); if (m) erros[q.chave] = m; }
        if (Object.keys(erros).length) { mostrarErros(f, erros); return aviso('Revise as respostas destacadas.', 'erro'); }
        return ir(atual + 1);
      }
      if (!(await confirmar('Depois de enviado, o briefing não pode mais ser alterado por aqui. Enviar agora?', 'Enviar briefing', { titulo: 'Enviar briefing' }))) return;
      const b = e.submitter; if (b) b.disabled = true;
      try {
        await salvar();
        await api('POST', `/cliente/briefings/${id}/enviar`, {});
        aviso('Briefing enviado. Você receberá retorno em breve.');
        location.hash = '#/inicio';
      } catch (er) {
        aviso(er.message, 'erro'); if (b) b.disabled = false;
        if (er.campos) { const k = Object.keys(er.campos)[0]; const i = etapas.findIndex(x => x.perguntas.some(q => q.chave === k)); if (i >= 0) { atual = i; render(); mostrarErros(p, er.campos); } }
      }
    });
  };
  render();
}

/* ---------- Meus dados (LGPD) ---------- */
async function perfil() {
  const d = await api('GET', '/cliente/perfil');
  const p = casca('perfil');
  const c = (k, rot, t = 'text', ac = '') => `<div class="campo" data-campo="${k}"><label for="p-${k}">${rot}</label><div class="entrada"><input id="p-${k}" type="${t}" value="${esc(d[k] ?? '')}" maxlength="200" ${ac}></div></div>`;
  p.innerHTML = `${cab('Meus dados', 'Seus dados, <em>sob seu controle.</em>', `E-mail de acesso: <b>${esc(d.email)}</b>. ${d.consentimento_em ? 'Consentimento registrado em ' + data(d.consentimento_em) + '.' : ''}`)}
    <form id="f-perfil" class="grupo-f dois entra entra-2" novalidate>
      ${c('nome', 'Nome', 'text', 'autocomplete="name"')}${c('empresa', 'Empresa', 'text', 'autocomplete="organization"')}
      ${c('whatsapp', 'WhatsApp', 'tel', 'autocomplete="tel" inputmode="tel"')}${c('telefone', 'Telefone', 'tel', 'inputmode="tel"')}
      ${c('segmento', 'Segmento')}${c('cidade', 'Cidade', 'text', 'autocomplete="address-level2"')}
      <div class="acoes campo dois">${btn('pri', 'Salvar', { submit: true })}</div>
    </form>
    <section class="lgpd bloco entra entra-3"><div class="bloco-cab"><span>${I.escudo} Privacidade</span></div><div class="bloco-corpo">
      <p>Você pode baixar uma cópia de tudo o que guardamos sobre você ou pedir a exclusão dos seus dados. <a href="/privacidade.html" target="_blank" rel="noopener">Política de privacidade</a>.</p>
      <div class="acoes">${btn('sec', 'Baixar meus dados', { attrs: 'id="baixar"', icone: I.baixar })}
        ${btn('ter', d.exclusao_solicitada_em ? 'Exclusão solicitada em ' + data(d.exclusao_solicitada_em) : 'Pedir exclusão dos dados', { attrs: `id="excluir" ${d.exclusao_solicitada_em ? 'disabled' : ''}` })}</div>
    </div></section>`;
  const f = $('#f-perfil');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const body = Object.fromEntries(['nome', 'empresa', 'whatsapp', 'telefone', 'segmento', 'cidade'].map(k => [k, $('#p-' + k).value]));
    try { await api('PUT', '/cliente/perfil', body); aviso('Dados salvos.'); eu.nome = body.nome; } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
  $('#baixar').addEventListener('click', async () => baixarJson('meus-dados-jacque-lauer.json', await api('GET', '/cliente/meus-dados')));
  $('#excluir').addEventListener('click', async () => {
    if (!(await confirmar('O estúdio vai excluir seus dados em até 15 dias, exceto o que a lei obriga a guardar.', 'Pedir exclusão', { titulo: 'Pedir exclusão dos dados', perigo: true }))) return;
    try { await api('POST', '/cliente/solicitar-exclusao', {}); aviso('Pedido registrado.'); perfil(); } catch (er) { aviso(er.message, 'erro'); }
  });
}

/* ---------- Inicialização ---------- */
const rotas = { entrar, acesso, inicio, novo, briefing, perfil };
const PUBLICAS = ['entrar', 'acesso'];
const ir = roteador(rotas, 'inicio', async nome => {
  if (!PUBLICAS.includes(nome) && !eu) { location.hash = '#/entrar'; return false; }
  if (nome === 'entrar' && eu) { location.hash = '#/inicio'; return false; }
  return true;
});
const seguro = fn => async (...a) => {
  try { await fn(...a); } catch (er) {
    if (er.status === 401) { eu = null; location.hash = '#/entrar'; return; }
    const p = eu ? casca('') : app;
    p.innerHTML = `<section class="pagina-texto"><span class="etiqueta">Ops</span><h1>Algo deu errado.</h1><p class="lead">${esc(er.message)}</p><div class="acoes" style="margin-top:18px">${btn('pri', 'Voltar ao início', { href: '#/inicio' })}</div></section>`;
  }
};
for (const k of Object.keys(rotas)) rotas[k] = seguro(rotas[k]);

(async () => {
  marcarAmbiente();
  try { eu = await api('GET', '/eu'); } catch { eu = null; }
  if (eu?.papel === 'admin' && !location.hash.startsWith('#/acesso')) { location.href = '/admin/'; return; }
  ir();
})();
