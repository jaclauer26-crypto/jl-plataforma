import { $, $$, esc, api, aviso, mostrarErros, confirmar, data, dataHora, fio, logo, animarFios, roteador, telaEntrar, baixarJson, marcarAmbiente } from './ui.js';
marcarAmbiente();
import { montarEtapas, avaliarCondicao, validarResposta, vazio } from './nucleo.js';

const app = $('#app');
let eu = null;

/* ---------- Moldura ---------- */
function topo() {
  $('#topo').innerHTML = `
    <a class="topo-marca" href="#/inicio" aria-label="Início — jacque lauer Estúdio Criativo">${logo('logo-topo')}</a>
    ${eu ? `<nav class="topo-nav" aria-label="Principal">
      <a href="#/inicio">Meus projetos</a><a href="#/novo">Novo briefing</a><a href="#/perfil">Meus dados</a>
      <button type="button" class="lnk-btn" id="sair">Sair</button></nav>` : ''}`;
  $('#sair')?.addEventListener('click', async () => { await api('POST', '/auth/sair', {}); eu = null; location.hash = '#/entrar'; topo(); });
  document.dispatchEvent(new CustomEvent('rota'));
}
document.addEventListener('rota', () => $$('.topo-nav a').forEach(a => a.toggleAttribute('aria-current', location.hash.startsWith(a.getAttribute('href')))));

/* ---------- Entrar ---------- */
function entrar() {
  telaEntrar(app, {
    titulo: 'Conte sua ideia. A gente coloca em <em>movimento</em>.',
    aoEntrar: async r => {
      if (r.papel === 'admin') { location.href = '/admin/'; return; }
      eu = await api('GET', '/eu'); topo(); location.hash = '#/inicio';
    }
  });
  animarFios();
}

/* ---------- Início: meus projetos ---------- */
const ROT_STATUS = { rascunho: 'rascunho', enviado: 'ok', em_analise: 'at', proposta: 'ok', arquivado: 'neutro' };
async function inicio() {
  const [lista, cats] = await Promise.all([api('GET', '/cliente/briefings'), api('GET', '/cliente/catalogo')]);
  const nomeCat = s => cats.find(c => c.slug === s)?.nome || s;
  app.innerHTML = `
    <section class="tela" aria-labelledby="t-ini">
      <header class="cab">
        <p class="sobre">Área do cliente</p>
        <h1 id="t-ini" class="display">Olá${eu.nome ? ', ' + esc(eu.nome.split(' ')[0]) : ''}.</h1>
        <p class="lead">${lista.length ? 'Acompanhe seus briefings ou comece um novo.' : 'Vamos começar? Escolha os serviços e responda só o que importa para o seu projeto.'}</p>
        <div class="acoes"><a class="btn btn-pri" href="#/novo">Novo briefing</a></div>
      </header>
      ${fio('fio-ini')}
      ${lista.length ? `<ul class="lista-proj">${lista.map(b => `
        <li><a href="#/briefing/${esc(b.id)}">
          <span class="proj-nome">${esc(b.categorias.map(nomeCat).join(' + ') || 'Briefing')}</span>
          <span class="proj-meta">${b.enviado_em ? 'Enviado em ' + data(b.enviado_em) : 'Atualizado em ' + dataHora(b.atualizado_em)}</span>
          <span class="pill pill-${ROT_STATUS[b.status]}">${esc(b.status_texto)}</span>
          <span class="proj-acao">${b.status === 'rascunho' ? 'Continuar' : 'Ver'}</span>
        </a></li>`).join('')}</ul>` : `
        <ol class="passos" aria-label="Como funciona">
          <li><span class="passo-n">1</span><h2>Escolha os serviços</h2><p>Marque um ou vários. Perguntas em comum aparecem uma vez só.</p></li>
          <li><span class="passo-n">2</span><h2>Responda o briefing</h2><p>Tudo é salvo automaticamente. Pare e continue quando quiser.</p></li>
          <li><span class="passo-n">3</span><h2>Receba a proposta</h2><p>Cada briefing é analisado pessoalmente antes da proposta.</p></li>
        </ol>`}
    </section>`;
  animarFios();
}

/* ---------- Novo briefing: serviços ---------- */
async function novo() {
  const cats = await api('GET', '/cliente/catalogo');
  app.innerHTML = `
    <section class="tela tela-servicos" aria-labelledby="t-serv">
      <header class="cab"><p class="sobre">Novo briefing</p><h1 id="t-serv" class="display">O que vamos criar?</h1>
        <p class="lead">Selecione quantos serviços quiser. O briefing se adapta à combinação escolhida.</p></header>
      <form id="f-serv">
        <fieldset class="lista-serv"><legend class="sr">Serviços</legend>
          ${cats.map((s, i) => `<label class="serv" for="sv-${esc(s.slug)}"><input type="checkbox" id="sv-${esc(s.slug)}" value="${esc(s.slug)}">
            <span class="serv-n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
            <span class="serv-txt"><span class="serv-nome">${esc(s.nome)}</span><span class="serv-desc">${esc(s.descricao || '')}</span></span>
            <span class="serv-check" aria-hidden="true"></span></label>`).join('')}
        </fieldset>
        <div class="rodape-acao"><span id="cont" aria-live="polite">Selecione pelo menos um serviço</span><button class="btn btn-pri" type="submit">Começar briefing</button></div>
      </form>
    </section>`;
  const f = $('#f-serv');
  f.addEventListener('change', () => { const n = $$('input:checked', f).length; $('#cont').textContent = n ? `${n} ${n > 1 ? 'serviços selecionados' : 'serviço selecionado'}` : 'Selecione pelo menos um serviço'; });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const categorias = $$('input:checked', f).map(i => i.value);
    if (!categorias.length) return aviso('Selecione pelo menos um serviço.', 'erro');
    try { const r = await api('POST', '/cliente/briefings', { categorias }); location.hash = `#/briefing/${r.id}`; } catch (er) { aviso(er.message, 'erro'); }
  });
}

/* ---------- Briefing em etapas ---------- */
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const REF_CLASSES = { minimalista: 'minimal', editorial: 'editorial', organico: 'organico', tecnologico: 'tecno', vibrante: 'vibrante', classico: 'classico' };

function campo(p, v, anexos) {
  const id = 'q-' + slug(p.chave);
  const ajuda = p.ajuda ? `<p class="ajuda" id="${id}-a">${esc(p.ajuda)}</p>` : '';
  const desc = p.ajuda ? `aria-describedby="${id}-a"` : '';
  const req = p.obrigatoria ? ' <span class="obrig" aria-label="obrigatória">*</span>' : '';
  const legenda = `<legend>${esc(p.rotulo)}${req}</legend>`;
  const ops = p.opcoes || [];
  const radio = (val, txt) => `<label class="opc"><input type="radio" name="${id}" value="${esc(val)}" ${v === val ? 'checked' : ''}><span>${esc(txt)}</span></label>`;
  let corpo;
  switch (p.tipo) {
    case 'texto_longo': return `<div class="q" data-campo="${esc(p.chave)}"><label class="q-rot" for="${id}">${esc(p.rotulo)}${req}</label>${ajuda}<textarea id="${id}" rows="4" maxlength="5000" ${desc}>${esc(v ?? '')}</textarea></div>`;
    case 'texto': case 'email': case 'telefone': case 'data': case 'numero': {
      const t = { texto: 'text', email: 'email', telefone: 'tel', data: 'date', numero: 'number' }[p.tipo];
      const extra = p.tipo === 'numero' ? 'inputmode="numeric" min="0"' : p.tipo === 'email' ? 'autocomplete="email"' : p.tipo === 'telefone' ? 'autocomplete="tel" inputmode="tel"' : '';
      return `<div class="q" data-campo="${esc(p.chave)}"><label class="q-rot" for="${id}">${esc(p.rotulo)}${req}</label>${ajuda}<input id="${id}" type="${t}" value="${esc(v ?? '')}" maxlength="500" ${extra} ${desc}></div>`;
    }
    case 'escolha': corpo = `<div class="opcs">${ops.map(o => radio(o, o)).join('')}</div>`; break;
    case 'sim_nao': corpo = `<div class="opcs">${radio('sim', 'Sim')}${radio('nao', 'Não')}</div>`; break;
    case 'multipla': corpo = `<div class="chips">${ops.map(o => `<label class="chip"><input type="checkbox" value="${esc(o)}" ${(v || []).includes(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>`; break;
    case 'referencias': corpo = `<div class="refs">${ops.map(o => `<label class="ref ref-${REF_CLASSES[slug(o)] || 'generico'}"><input type="checkbox" value="${esc(o)}" ${(v || []).includes(o) ? 'checked' : ''}><span class="ref-img" aria-hidden="true"></span><span class="ref-nome">${esc(o)}</span></label>`).join('')}</div>`; break;
    case 'escala': corpo = `<div class="escala"><input type="range" id="${id}" min="0" max="${ops.length - 1}" step="1" value="${v ?? 0}" aria-valuetext="${esc(ops[v ?? 0])}"><div class="escala-rot" aria-hidden="true">${ops.map(o => `<span>${esc(o)}</span>`).join('')}</div></div>`; break;
    case 'anexo': corpo = `<label class="anexo" for="${id}"><input id="${id}" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.docx"><span>Escolher arquivos</span><small>PDF, JPG, PNG, WEBP ou DOCX</small></label>
      <ul class="anexos-lista">${anexos.filter(a => a.chave_pergunta === p.chave).map(a => `<li>${esc(a.nome)} · ${(a.tamanho / 1048576).toFixed(1)} MB <button type="button" class="lnk-btn" data-remover="${esc(a.id)}">Remover</button></li>`).join('')}</ul>`; break;
    default: corpo = '';
  }
  return `<fieldset class="q" data-campo="${esc(p.chave)}">${legenda}${ajuda}${corpo}</fieldset>`;
}

function lerCampo(p, raiz) {
  const box = raiz.querySelector(`[data-campo="${CSS.escape(p.chave)}"]`);
  if (!box) return undefined;
  switch (p.tipo) {
    case 'escolha': case 'sim_nao': return box.querySelector('input:checked')?.value ?? null;
    case 'multipla': case 'referencias': return $$('input:checked', box).map(i => i.value);
    case 'escala': return Number(box.querySelector('input').value);
    case 'numero': { const t = box.querySelector('input').value; return t === '' ? null : Number(t); }
    case 'anexo': return undefined;
    default: return box.querySelector('input, textarea').value.trim() || null;
  }
}

async function briefing(id) {
  const d = await api('GET', `/cliente/briefings/${id}`);
  const resp = d.respostas;
  const etapas = montarEtapas(d.perguntas, d.briefing.categorias, d.categorias);
  const total = etapas.length + 1; // + revisão
  let atual = Math.min(d.briefing.etapa_atual || 0, total - 1);
  const somenteLeitura = d.briefing.status !== 'rascunho';
  if (somenteLeitura) atual = total - 1;
  let pendentes = {}, timer = null, salvando = Promise.resolve();

  const salvar = () => {
    clearTimeout(timer);
    const lote = pendentes; pendentes = {};
    if (!Object.keys(lote).length && atual === d.briefing.etapa_atual) return salvando;
    $('#salvo') && ($('#salvo').textContent = 'Salvando…');
    salvando = api('PUT', `/cliente/briefings/${id}/respostas`, { respostas: lote, etapa: atual })
      .then(r => {
        d.briefing.etapa_atual = atual;
        $('#salvo') && ($('#salvo').textContent = `Salvo às ${new Date(r.salvo_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`);
        if (Object.keys(r.erros).length) mostrarErros(app, r.erros, false);
      })
      .catch(er => { Object.assign(pendentes, lote, pendentes); $('#salvo') && ($('#salvo').textContent = 'Não foi possível salvar. Tentaremos de novo.'); aviso(er.message, 'erro'); timer = setTimeout(salvar, 5000); });
    return salvando;
  };
  addEventListener('beforeunload', e => { if (Object.keys(pendentes).length) { salvar(); e.preventDefault(); } }, { once: true });

  const render = () => {
    const ehRevisao = atual === total - 1;
    const et = etapas[atual];
    app.innerHTML = `
      <section class="tela tela-briefing" aria-labelledby="t-brief">
        <header class="cab cab-brief">
          <p class="sobre">${somenteLeitura ? esc(d.briefing.status_texto) : `Etapa ${atual + 1} de ${total}`}</p>
          <h1 id="t-brief" class="display">${ehRevisao ? (somenteLeitura ? 'Seu briefing' : 'Revise e envie') : esc(et.nome)}</h1>
          <ol class="etapas" aria-label="Etapas do briefing">
            ${[...etapas.map(e => e.nome), 'Revisão'].map((n, i) => `<li class="${i < atual ? 'feita' : i === atual ? 'atual' : ''}" ${i === atual ? 'aria-current="step"' : ''}>${somenteLeitura || i > atual ? `<span>${esc(n)}</span>` : `<button type="button" data-ir="${i}">${esc(n)}</button>`}</li>`).join('')}
          </ol>
          ${somenteLeitura ? '' : `<p class="salvo" id="salvo" aria-live="polite">Salvamento automático ativo</p>`}
        </header>
        <form class="brief" id="f-brief" novalidate>
          ${ehRevisao ? revisao() : grupos(et.perguntas)}
          <div class="rodape-acao">
            ${atual > 0 && !somenteLeitura ? '<button class="btn btn-ter" type="button" id="voltar">Voltar</button>' : '<a class="btn btn-ter" href="#/inicio">Meus projetos</a>'}
            ${somenteLeitura ? '' : ehRevisao ? '<button class="btn btn-pri" type="submit">Enviar briefing</button>' : '<button class="btn btn-pri" type="submit">Próxima etapa</button>'}
          </div>
        </form>
      </section>`;
    ligar();
  };

  const grupos = ps => {
    let secao = null, html = '';
    for (const p of ps) {
      if (p.secao && p.secao !== secao) { secao = p.secao; html += `<h2 class="secao">${esc(secao)}</h2>`; }
      html += `<div class="cond-wrap" data-chave="${esc(p.chave)}" ${avaliarCondicao(p.condicao, resp) ? '' : 'hidden'}>${campo(p, resp[p.chave], d.anexos)}</div>`;
    }
    return html;
  };

  const fmt = (p, v) => {
    if (p.tipo === 'anexo') { const a = d.anexos.filter(x => x.chave_pergunta === p.chave); return a.length ? a.map(x => esc(x.nome)).join(', ') : '—'; }
    if (vazio(v)) return '<span class="vazio">Não respondida</span>';
    if (Array.isArray(v)) return esc(v.join(', '));
    if (p.tipo === 'sim_nao') return v === 'sim' ? 'Sim' : 'Não';
    if (p.tipo === 'escala') return esc(p.opcoes[v]);
    if (p.tipo === 'data') return esc(new Date(v + 'T12:00').toLocaleDateString('pt-BR'));
    return esc(v);
  };
  const revisao = () => etapas.map((e, i) => `
    <section class="rev-bloco"><div class="rev-cab"><h2>${esc(e.nome)}</h2>${somenteLeitura ? '' : `<button type="button" class="lnk-btn" data-ir="${i}">Editar</button>`}</div>
    <dl class="rev-lista">${e.perguntas.filter(p => avaliarCondicao(p.condicao, resp)).map(p => `<div data-campo="${esc(p.chave)}"><dt>${esc(p.rotulo)}</dt><dd>${fmt(p, resp[p.chave])}</dd></div>`).join('')}</dl></section>`).join('');

  const ir = async n => { await salvar(); atual = n; pendentes = {}; render(); scrollTo(0, 0); salvar(); };

  const ligar = () => {
    const f = $('#f-brief');
    $$('[data-ir]', app).forEach(b => b.addEventListener('click', () => ir(Number(b.dataset.ir))));
    $('#voltar')?.addEventListener('click', () => ir(atual - 1));
    const et = etapas[atual];
    if (et && !somenteLeitura) {
      const atualizar = () => {
        for (const p of et.perguntas) {
          if (p.tipo === 'anexo') continue;
          const v = lerCampo(p, f);
          if (v !== undefined && JSON.stringify(v ?? null) !== JSON.stringify(resp[p.chave] ?? null)) { resp[p.chave] = v; pendentes[p.chave] = v; }
          if (p.tipo === 'escala') { const r = f.querySelector(`[data-campo="${CSS.escape(p.chave)}"] input`); r?.setAttribute('aria-valuetext', p.opcoes[r.value]); }
        }
        $$('.cond-wrap', f).forEach(w => { const p = et.perguntas.find(x => x.chave === w.dataset.chave); w.hidden = !avaliarCondicao(p.condicao, resp); });
        clearTimeout(timer); timer = setTimeout(salvar, 800);
        $('#salvo').textContent = 'Alterações não salvas…';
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
      if (atual < total - 1) {
        // Valida a etapa antes de avançar (o servidor valida tudo de novo no envio).
        const erros = {};
        for (const p of et.perguntas) if (p.tipo !== 'anexo' && avaliarCondicao(p.condicao, resp)) { const m = validarResposta(p, resp[p.chave], { exigir: true }); if (m) erros[p.chave] = m; }
        if (Object.keys(erros).length) { mostrarErros(f, erros); return aviso('Revise as respostas destacadas.', 'erro'); }
        return ir(atual + 1);
      }
      if (!(await confirmar('Depois de enviado, o briefing não pode ser alterado. Enviar agora?', 'Enviar'))) return;
      try {
        await salvar();
        await api('POST', `/cliente/briefings/${id}/enviar`, {});
        aviso('Briefing enviado. Você receberá retorno em breve.');
        d.briefing.status = 'enviado'; d.briefing.status_texto = 'Recebido';
        location.hash = '#/inicio';
      } catch (er) {
        aviso(er.message, 'erro');
        if (er.campos) { const k = Object.keys(er.campos)[0]; const i = etapas.findIndex(x => x.perguntas.some(p => p.chave === k)); if (i >= 0) { atual = i; render(); mostrarErros(app, er.campos); } }
      }
    });
  };
  render();
}

/* ---------- Meus dados (LGPD) ---------- */
async function perfil() {
  const p = await api('GET', '/cliente/perfil');
  const c = (k, rot, t = 'text', ac = '') => `<div class="cc" data-campo="${k}"><label for="p-${k}">${rot}</label><input id="p-${k}" type="${t}" value="${esc(p[k] ?? '')}" ${ac}></div>`;
  app.innerHTML = `
    <section class="tela" aria-labelledby="t-perfil">
      <header class="cab"><p class="sobre">Meus dados</p><h1 id="t-perfil" class="display">Seus dados, sob seu controle.</h1>
        <p class="lead">E-mail de acesso: ${esc(p.email)}. Consentimento registrado em ${data(p.consentimento_em)}.</p></header>
      <form id="f-perfil" class="form-grade" novalidate>
        ${c('nome', 'Nome', 'text', 'autocomplete="name"')}${c('empresa', 'Empresa', 'text', 'autocomplete="organization"')}
        ${c('whatsapp', 'WhatsApp', 'tel', 'autocomplete="tel"')}${c('telefone', 'Telefone', 'tel')}
        ${c('segmento', 'Segmento')}${c('cidade', 'Cidade', 'text', 'autocomplete="address-level2"')}
        <div class="acoes"><button class="btn btn-pri" type="submit">Salvar</button></div>
      </form>
      ${fio()}
      <div class="lgpd">
        <h2>Privacidade</h2>
        <p>Você pode baixar uma cópia de tudo o que guardamos sobre você ou pedir a exclusão dos seus dados. <a href="/privacidade.html" target="_blank" rel="noopener">Política de privacidade</a>.</p>
        <div class="acoes"><button class="btn btn-sec" id="baixar">Baixar meus dados</button>
        <button class="btn btn-ter" id="excluir" ${p.exclusao_solicitada_em ? 'disabled' : ''}>${p.exclusao_solicitada_em ? 'Exclusão solicitada em ' + data(p.exclusao_solicitada_em) : 'Pedir exclusão dos dados'}</button></div>
      </div>
    </section>`;
  const f = $('#f-perfil');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const body = Object.fromEntries(['nome', 'empresa', 'whatsapp', 'telefone', 'segmento', 'cidade'].map(k => [k, $('#p-' + k).value]));
    try { await api('PUT', '/cliente/perfil', body); aviso('Dados salvos.'); eu.nome = body.nome; } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
  $('#baixar').addEventListener('click', async () => baixarJson('meus-dados-jacque-lauer.json', await api('GET', '/cliente/meus-dados')));
  $('#excluir').addEventListener('click', async () => {
    if (!(await confirmar('O estúdio vai excluir seus dados em até 15 dias, exceto o que a lei obriga a guardar. Confirmar?', 'Pedir exclusão'))) return;
    await api('POST', '/cliente/solicitar-exclusao', {}); aviso('Pedido registrado.'); perfil();
  });
  animarFios();
}

/* ---------- Inicialização ---------- */
const rotas = { entrar, inicio, novo, briefing, perfil };
const ir = roteador(rotas, 'inicio', async nome => {
  if (nome !== 'entrar' && !eu) { location.hash = '#/entrar'; return false; }
  if (nome === 'entrar' && eu) { location.hash = '#/inicio'; return false; }
  return true;
});
const seguro = fn => async (...a) => { try { await fn(...a); } catch (er) { if (er.status === 401) { eu = null; topo(); location.hash = '#/entrar'; } else { app.innerHTML = `<section class="tela"><h1 class="display">Algo deu errado.</h1><p class="lead">${esc(er.message)}</p><a class="btn btn-pri" href="#/inicio">Voltar ao início</a></section>`; } } };
for (const k of Object.keys(rotas)) rotas[k] = seguro(rotas[k]);

(async () => {
  try { eu = await api('GET', '/eu'); } catch { eu = null; }
  if (eu?.papel === 'admin') { location.href = '/admin/'; return; }
  topo(); ir();
})();
